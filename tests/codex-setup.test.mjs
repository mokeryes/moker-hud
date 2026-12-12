import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const setup = fileURLToPath(new URL('../tools/setup.mjs', import.meta.url));
test('Codex 独立安装：重复注册、保留原生选项、同名冲突保护', t => {
  const dir = mkdtempSync(join(tmpdir(), 'moker codex '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const options = { cwd: dir, encoding: 'utf8', env: {
    PATH: process.env.PATH, HOME: dir, CODEX_HOME: dir, USERPROFILE: dir,
  } };
  const features = spawnSync('codex', ['features', 'list'], options);
  if (!features.stdout?.includes('tui_extensions_statusline')) return t.skip('需要支持自定义状态栏的 Codex CLI');
  const run = () => spawnSync(process.execPath, [setup, 'codex'], options);
  const file = join(dir, 'config.toml');
  const read = () => readFileSync(file, 'utf8');
  writeFileSync(file, '[tui]\nstatus_line = ["model"]\n');
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const first = read();
  assert.match(first, /moker-codex-hud\.mjs/);
  assert.match(first, /tui_extensions_statusline = true/);
  assert.match(first, /status_line = \["model"\]/);
  assert.equal(run().status, 0);
  assert.equal(read(), first);
  const conflict = '[mcp_servers.moker-hud]\ncommand = "another"\n';
  writeFileSync(file, conflict);
  assert.equal(run().status, 1);
  assert.equal(read(), conflict);
});
