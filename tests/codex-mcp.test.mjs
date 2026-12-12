import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const dir = mkdtempSync(join(tmpdir(), 'moker-codex-mcp-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const entry = join(dir, 'moker-codex-hud.mjs');
copyFileSync(new URL('../codex/moker-codex-hud.mjs', import.meta.url), entry);
writeFileSync(join(dir, 'render.mjs'), `
  export async function renderCodex(snapshot) {
    if (snapshot.fail) throw new Error(snapshot.fail);
    return { type: 'Text', text: snapshot.label ?? 'idle' };
  }
`);

const uri = 'ui://moker-hud/footer';
const stateKey = 'com.openai/codex-statusline-state';
const request = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
const success = (id, result) => ({ jsonrpc: '2.0', id, result });

function exchange(...messages) {
  const input = messages.map(m => typeof m === 'string' ? m : JSON.stringify(m)).join('\r\n') + '\r\n';
  const child = spawnSync(process.execPath, [entry], { input, encoding: 'utf8', timeout: 5000 });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr, '');
  assert.ok(!child.stdout.includes('PRIVATE'));
  if (!child.stdout) return [];
  assert.ok(child.stdout.endsWith('\n'));
  return child.stdout.slice(0, -1).split('\n').map(line => JSON.parse(line));
}

test('初始化、通知、心跳和状态栏发现', () => {
  const replies = exchange(
    request(0, 'initialize', { protocolVersion: '2025-06-18' }),
    request(undefined, 'notifications/initialized'),
    request('p', 'ping'), request(2, 'tools/list'),
    request(3, 'resources/list'), request(4, 'resources/templates/list'),
  );
  assert.equal(replies.length, 5);
  const [init, ping, list, resources, templates] = replies;
  assert.equal(init.id, 0);
  assert.equal(init.jsonrpc, '2.0');
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.deepEqual(init.result.capabilities, { tools: {}, resources: {} });
  assert.ok(init.result.serverInfo.name && init.result.serverInfo.version);
  assert.deepEqual(ping, success('p', {}));
  assert.equal(list.id, 2);
  assert.equal(list.result.tools.length, 1);
  const [tool] = list.result.tools;
  assert.equal(tool.name, 'moker_hud');
  assert.equal(tool.title, 'Moker HUD');
  assert.equal(tool.inputSchema.type, 'object');
  assert.deepEqual(tool._meta['openai/ui'].entrypoints, [{ type: 'statusline', resourceUri: uri }]);
  assert.deepEqual(resources, success(3, { resources: [{ uri, name: 'Moker HUD', mimeType: 'application/json' }] }));
  assert.deepEqual(templates, success(4, { resourceTemplates: [] }));
});

test('每次读取只传当前快照，换行和中文保留在单行 JSON 内', () => {
  const label = '上下文\n"42%"';
  const _meta = { [stateKey]: { label, private: 'PRIVATE' }, unrelated: 'PRIVATE' };
  const text = JSON.stringify({ type: 'Text', text: label });
  const contents = value => [{ uri, mimeType: 'application/json', text: value }];
  assert.deepEqual(exchange(
    request('r', 'resources/read', { uri, _meta }),
    request(2, 'resources/read', { uri }),
    request(3, 'tools/call', { name: 'moker_hud', arguments: {}, _meta }),
  ), [
    success('r', { contents: contents(text) }),
    success(2, { contents: contents(JSON.stringify({ type: 'Text', text: 'idle' })) }),
    success(3, { content: [{ type: 'text', text }] }),
  ]);
});

test('坏行、无效参数和渲染异常不泄露输入，后续请求仍可用', () => {
  const replies = exchange(
    '  ', '{"PRIVATE"', null, request(false, 'ping'),
    request(undefined, 'unknown'), request(undefined, 'ping'),
    request(1, 'PRIVATE'), request(2, 'resources/read', { uri: 'PRIVATE' }),
    request(3, 'resources/read', null), request(4, 'tools/call', { name: 'PRIVATE' }),
    request(5, 'tools/call', { name: 'moker_hud', arguments: { extra: 'PRIVATE' } }),
    request(6, 'resources/read', { uri, _meta: { [stateKey]: { fail: 'PRIVATE' } } }),
    request(7, 'ping'),
  );
  assert.deepEqual(replies.pop(), success(7, {}));
  assert.deepEqual(replies.map(reply => {
    assert.equal(reply.jsonrpc, '2.0');
    assert.equal(typeof reply.error.message, 'string');
    assert.ok(!('result' in reply));
    return [reply.id, reply.error.code];
  }), [
    [null, -32700], [null, -32600], [null, -32600],
    [1, -32601], [2, -32002], [3, -32602], [4, -32602], [5, -32602], [6, -32603],
  ]);
});

test('真实 MCP 入口：同一连接切换会话后不残留额度和模型信息', () => {
  const script = fileURLToPath(new URL('../codex/moker-codex-hud.mjs', import.meta.url));
  const snapshot = (id, rate_limits) => request(id, 'resources/read', {
    uri, _meta: { [stateKey]: {
      thread: { id, model: { display_name: id }, usage: { context: { used_percentage: 18 } } },
      account: { rate_limits },
    } },
  });
  const input = [
    request(1, 'initialize', { protocolVersion: '2025-06-18' }),
    request(undefined, 'notifications/initialized'),
    snapshot('Alpha', [{ limit_id: 'codex', primary_limit: { used_percent: 42, window_minutes: 300, resets_at: 1800003600 } }]),
    snapshot('Beta', []),
  ].map(m => JSON.stringify(m)).join('\n') + '\n';
  const child = spawnSync(process.execPath, [script], {
    input, encoding: 'utf8', timeout: 5000,
    env: { ...process.env, HOME: dir, TMPDIR: dir, MOKER_HUD_FONT: '0', MOKER_HUD_CODEX_LAYOUT: 'inline', MOKER_HUD_NOW: '1800000000000' },
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  const replies = child.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(replies.map(r => r.id), [1, 'Alpha', 'Beta']);
  const tree = r => JSON.parse(r.result.contents[0].text);
  const visible = n => typeof n === 'string' ? n : n.children.map(visible).join('');
  const a = visible(tree(replies[1])), b = visible(tree(replies[2]));
  assert.equal(tree(replies[1]).type, 'row');
  assert.match(a, /Alpha.*18%.*42% ↻1h0m/);
  assert.match(b, /Beta.*18%/);
  assert.doesNotMatch(b, /Alpha|42%/);
});
