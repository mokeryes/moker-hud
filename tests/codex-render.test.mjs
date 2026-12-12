import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';

const now = 1800000000;
process.env.MOKER_HUD_NOW = String(now * 1000);
process.env.MOKER_HUD_FONT = '0';
process.env.MOKER_HUD_CODEX_LAYOUT = 'stacked';
const { renderCodex } = await import('../codex/render.mjs');

const plain = node => typeof node === 'string' ? node : node.children.map(plain).join('');
const limit = (window_minutes, used_percent, resets_at = null) => ({ window_minutes, used_percent, resets_at });
const bucket = (limit_id, primary_limit, secondary_limit) => ({ limit_id, primary_limit, secondary_limit });
const render = (...rate_limits) => renderCodex({ account: { rate_limits } }).children[0].children.slice(1);

function checkTree(tree) {
  let count = 0;
  function visit(node, depth) {
    assert.ok(++count <= 256 && depth <= 16);
    if (typeof node === 'string') {
      assert.doesNotMatch(node, /[\p{Cc}\p{Cs}\p{Bidi_Control}]/u);
      return;
    }
    assert.deepEqual(Object.keys(node).sort(), ['children', 'props', 'type']);
    assert.ok(['row', 'col', 'text'].includes(node.type));
    if (node.type === 'text') {
      const { color, weight, preserveWhitespace, ...extra } = node.props;
      assert.match(color, /^#[a-f\d]{6}$/i);
      assert.ok(weight === undefined || weight === 'bold');
      assert.equal(preserveWhitespace, true);
      assert.deepEqual(extra, {});
    } else if (node.type === 'row' && node.props.wrap) {
      assert.deepEqual(node.props, { gap: 1, wrap: 'wrap', rowGap: 0 });
    } else assert.deepEqual(node.props, { gap: 0 });
    for (const child of node.children) visit(child, depth + 1);
  }
  visit(tree, 1);
  assert.ok(Buffer.byteLength(plain(tree)) <= 16384);
  assert.ok(Buffer.byteLength(JSON.stringify(tree)) <= 65536);
}

test('codex 优先，按窗口排序，超额保留数字，未知重置不画时间', () => {
  const [hours, week] = render(bucket('other', limit(300, 99)),
    bucket('codex', limit(10080, 0), limit(300, 125.5, now + 3600)));
  assert.equal(plain(hours.children[0]), '5H ' + '█'.repeat(15) + ' 125.5%');
  assert.equal(plain(hours.children[1]), ' '.repeat(15) + '▀▀▀');
  assert.equal(hours.children[0].children.at(-2).props.color, '#ff2d69');
  assert.equal(week.children.length, 1);
  assert.equal(plain(week), '7D ' + '█'.repeat(14) + ' 0%');
  assert.equal(week.children[0].children[1].props.color, '#242e3e');
});

test('不跨桶补窗口，无 codex 时只用第一个可用桶', () => {
  const other = bucket('other', limit(300, 20));
  assert.equal(render(other, bucket('codex', limit(60, 77))).length, 0);
  const units = render(null, bucket('invalid', limit(300, NaN)), other, bucket('last', limit(10080, 50)));
  assert.equal(units.length, 1);
  assert.match(plain(units[0]), /20%$/);
  const [week] = render(bucket('codex', null, limit(10080, 12, now + 86400)));
  assert.equal(plain(week.children[1]), ' '.repeat(15) + '▀▀');
});

test('上下文、模型努力、总量不重复加缓存，费用按单位显示', () => {
  const thread = {
    model: { display_name: 'GPT-5.4 Codex', reasoning_level: 'xhigh' },
    usage: {
      context: { context_window_size: 400, used_tokens: 100 },
      total: { total_input_tokens: 1200, cache_read_input_tokens: 900, output_tokens: 300 },
      cost: { total_cost_usd: 0, total_credits: 2.5 },
    },
  };
  const tree = renderCodex({ thread });
  checkTree(tree);
  assert.match(plain(tree.children[0]), /5\.4 Codex·XHCTX ███▎.*25%$/);
  assert.deepEqual(tree.children[1].children.map(plain), ['Σ 1.5K', '$ 0.00', '2.5 credits']);
  thread.usage = { context: { ...thread.usage.context, used_percentage: 35 } };
  assert.match(plain(renderCodex({ thread })), /35%$/);
});

test('异常字段不虚构速度、费用和用量', () => {
  for (const snapshot of [null, {}, { thread: { model: { id: {} }, workspace: { cwd: 42 },
    usage: { context: { used_percentage: Infinity }, total: {}, cost: { total_cost_usd: NaN } } },
    account: { rate_limits: {} } }]) {
    const tree = renderCodex(snapshot);
    checkTree(tree);
    assert.equal(plain(tree), '✦ Codex');
  }
});

test('满条、完整细轨、Git 状态与超长控制字符输入仍符合预算，模块可换行', () => {
  const long = '\x1b[31m项目\n\u009b0m' + '界'.repeat(50000);
  const cwd = process.cwd();
  const original = childProcess.execFileSync;
  let calls = 0;
  try {
    childProcess.execFileSync = (cmd, args) => {
      calls++;
      assert.equal(cmd, 'git');
      if (args[2] === 'rev-parse') return cwd + '/.git/worktrees/dev\n' + cwd + '/.git\n' + cwd + '/dev\n';
      if (args[2] === 'status') return '# branch.head feature/test\n# branch.ab +3 -2\n? changed\n';
      return '';
    };
    syncBuiltinESMExports();
    const tree = renderCodex({
      thread: { workspace: { cwd }, model: { id: long, reasoning_level: long },
        usage: { context: { used_percentage: 100 }, total: { total_input_tokens: 0, output_tokens: 0 },
          cost: { total_cost_usd: 12, total_credits: 3 } } },
      account: { rate_limits: [bucket('codex', limit(300, 100, now + 18000), limit(10080, 100, now + 604800))] },
    });
    checkTree(tree);
    assert.ok(tree.children.every(line => line.props.wrap === 'wrap'));
    assert.match(plain(tree), /项目界+…/);
    assert.match(plain(tree), /feature\/test●1↑3↓2⧉ dev$/);
    assert.equal(tree.children[0].children[3].children[1].children.length, 8);
    const first = calls;
    renderCodex({ thread: { workspace: { cwd } } });
    assert.equal(calls, first);
  } finally {
    childProcess.execFileSync = original;
    syncBuiltinESMExports();
  }
});

test('字体开启时使用徽章和细轨字形', () => {
  const script = `
    import { renderCodex } from './codex/render.mjs';
    console.log(JSON.stringify(renderCodex({ account: { rate_limits: [
      { limit_id: 'codex', primary_limit: { window_minutes: 300, used_percent: 10, resets_at: ${now + 18000} } }
    ] } })));
  `;
  const tree = JSON.parse(childProcess.execFileSync(process.execPath, ['--input-type=module', '-e', script],
    { encoding: 'utf8', env: { ...process.env, MOKER_HUD_FONT: '1' } }));
  checkTree(tree);
  assert.match(plain(tree), /\ue119.*10% \ue110\ue110\ue110\ue117/);
});
