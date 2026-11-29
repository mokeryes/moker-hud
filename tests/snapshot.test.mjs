// 整行输出快照：用固定的输入和环境跑完整的状态栏脚本，输出变了就会失败。
// 有意改了外观时，用 UPDATE_SNAPSHOTS=1 node --test tests/ 重新生成快照，并检查 git diff。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'claude', 'moker-claude-hud.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moker-hud-snap-'));
const project = path.join(tmp, 'demo-project'); // 不在 git 仓库里：项目名取目录名，没有分支信息
fs.mkdirSync(project);
const NOW = Date.UTC(2026, 0, 1), nowSec = NOW / 1000;

function run(input, { font = true, columns = 100 } = {}) {
  return execFileSync(process.execPath, [script], {
    input: JSON.stringify(input), encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, MOKER_HUD_FONT: font ? '1' : '0', MOKER_HUD_NOW: String(NOW), COLUMNS: String(columns) },
  });
}
const base = (over = {}) => ({
  session_name: 'hud-dev', model: { display_name: 'Fable 5.2' }, effort: { level: 'medium' },
  workspace: { current_dir: project }, context_window: { used_percentage: 37 }, cost: { total_cost_usd: 1.234 },
  prompt_cache: { ttl: '1h', expires_at: nowSec + 1800 },
  rate_limits: {
    five_hour: { used_percentage: 42, resets_at: nowSec + 9000 },
    seven_day: { used_percentage: 30, resets_at: nowSec + 362880 },
  },
  ...over,
});
const cases = {
  normal: [base()],
  'no-font': [base(), { font: false }],
  fresh: [base({ context_window: { used_percentage: 0 }, cost: {}, rate_limits: { five_hour: { used_percentage: 0, resets_at: nowSec + 18000 }, seven_day: { used_percentage: 0, resets_at: nowSec + 604800 } } })],
  full: [base({ prompt_cache: { ttl: '1h', expires_at: nowSec + 120 }, context_window: { used_percentage: 100 }, rate_limits: { five_hour: { used_percentage: 100, resets_at: nowSec + 600 }, seven_day: { used_percentage: 99, resets_at: nowSec + 3600 } } })],
  expired: [base({ prompt_cache: { ttl: '1h', expires_at: nowSec - 5 }, rate_limits: { five_hour: { used_percentage: 80, resets_at: nowSec - 60 }, seven_day: { used_percentage: 30, resets_at: nowSec + 362880 } } })],
  // 5H 过了 40% 用了 70%（超速），7D 过了 60% 用了 85%（超速，但 5H 先用完）
  overspeed: [base({ rate_limits: { five_hour: { used_percentage: 70, resets_at: nowSec + 10800 }, seven_day: { used_percentage: 85, resets_at: nowSec + 241920 } } })],
  'no-limits': [base({ rate_limits: undefined, session_name: undefined, prompt_cache: undefined })],
  'narrow-70': [base(), { columns: 70 }],
  'narrow-50': [base(), { columns: 50 }],
};
const visible = (s) => s.replaceAll('\x1b', '␛'); // 快照里把转义符换成看得见的字符

for (const [name, [input, opts]] of Object.entries(cases)) {
  test(`快照：${name}`, () => {
    const out = visible(run(input, opts));
    const file = path.join(root, 'tests', 'snapshots', `${name}.txt`);
    if (process.env.UPDATE_SNAPSHOTS || !fs.existsSync(file)) fs.writeFileSync(file, out);
    assert.equal(out, fs.readFileSync(file, 'utf8'));
  });
}

const width = (line) => [...line.replace(/\x1b\[[0-9;]*m/g, '')].length;

// 窄终端：一个名称都很长的 git 仓库
const repo = path.join(tmp, 'a-project-with-a-rather-long-name');
fs.mkdirSync(repo);
execFileSync('git', ['init', '-q', '-b', 'feature/a-very-long-branch-name-for-truncation', repo]);
const long = () => base({ session_name: 'a-session-with-a-very-long-descriptive-name', workspace: { current_dir: repo } });
const text = (out) => out.replace(/\x1b\[[0-9;]*m/g, '');

test('窄终端：每一行都不超过终端宽度', () => {
  for (const font of [true, false]) {
    for (let columns = 34; columns <= 170; columns++) {
      const lines = run(long(), { font, columns }).trimEnd().split('\n');
      assert.equal(lines.length, 3);
      for (const l of lines) assert.ok(width(l) <= columns, `font=${font} columns=${columns} 实际 ${width(l)}`);
      assert.equal(width(lines[2]), columns);
    }
  }
});

test('窄终端：先截短名称，再收起 7D、缓存方块、5H，上下文条留到最后', () => {
  const at = (columns) => text(run(long(), { columns }));
  const B = { ctx: '', h5: '', d7: '', tmp: '' };
  const wide = at(170);
  for (const b of Object.values(B)) assert.ok(wide.includes(b));
  assert.ok(wide.includes(`${'a-session-with-a-very-long-descriptive-name'.slice(0, 23)}…`) && wide.includes('feature/a-very-long-bra…')); // 完整排法：名称最多 24 个字
  // 越窄显示的东西越少，而且消失的顺序固定
  const order = ['d7', 'tmp', 'h5'];
  let gone = 0;
  for (let columns = 170; columns >= 34; columns--) {
    const out = at(columns);
    assert.ok(out.includes(B.ctx), `columns=${columns} 上下文条应该一直在`);
    assert.ok(out.includes('Fable 5.2'));
    while (gone < order.length && !out.includes(B[order[gone]])) gone++;
    for (const k of order.slice(gone)) assert.ok(out.includes(B[k]), `columns=${columns} ${k} 不应该先消失`);
    for (const k of order.slice(0, gone)) assert.ok(!out.includes(B[k]), `columns=${columns} ${k} 消失后不应该再出现`);
    if (out.includes(B.d7)) assert.ok(out.includes(B.h5) && out.includes(B.tmp));
  }
  assert.equal(gone, 3);
});

test('不知道终端宽度时不做取舍', () => {
  const out = text(execFileSync(process.execPath, [script], {
    input: JSON.stringify(long()), encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, MOKER_HUD_FONT: '1', MOKER_HUD_NOW: String(NOW) },
  }));
  assert.ok(out.includes('') && out.includes(`${'a-session-with-a-very-long-descriptive-name'.slice(0, 23)}…`));
});
test('上下两行等宽（条对齐），横线等于终端列数', () => {
  for (const font of [true, false]) {
    const [l1, l2, l3] = run(base(), { font, columns: 120 }).split('\n');
    assert.equal(width(l1), width(l2));
    assert.equal(width(l3), 120);
  }
});

test('输入为空或不是 JSON 时什么都不输出', () => {
  for (const input of ['', '   ', 'not json']) {
    assert.equal(execFileSync(process.execPath, [script], { input, encoding: 'utf8' }), '');
  }
});
