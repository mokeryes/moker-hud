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

const MARGIN = 4; // 状态栏左右的留白：脚本能用的宽度是 COLUMNS - 4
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
const text = (out) => out.replace(/\x1b\[[0-9;]*m/g, '');
const B = { ctx: '', h5: '', d7: '', tmp: '' };

test('第一行铺满终端宽度：三个条平分模型单位之外的空间；时间线在各自的用量条正下方', () => {
  for (const columns of [80, 100, 137, 200]) {
    const [l1, l2] = text(run(base(), { columns })).split('\n');
    const total = columns - MARGIN;                // 留出左右的留白，否则行尾会被截成省略号
    assert.equal(width(l1), total);
    assert.equal(width(l2), total);
    assert.ok(l1.startsWith('\ue11c\ue11d\ue11e Fable 5.2·M ━━')); // 装了字体：3 格宽的 Claude logo
    const a = [...l1], b = [...l2];
    const col = { ctx: a.indexOf(B.ctx), h5: a.indexOf(B.h5), d7: a.indexOf(B.d7) };
    // 条的宽度从时间线读出来：时间线的右端和用量条的右端对齐
    const end = (from, to) => { let i = to; while (i > from && (b[i] ?? ' ') === ' ') i--; return i; };
    const w5 = end(col.h5, col.d7 - 1) - col.h5, w7 = end(col.d7, total - 1) - col.d7;
    assert.equal(col.d7 + w7, total - 1);          // 7D 贴着可用宽度的右边
    assert.equal(w5 % 5, 0);                       // 5H 分 5 段，每段是整数格
    assert.equal(w7 % 7, 0);                       // 7D 分 7 段
    assert.ok(w5 >= 15 && w7 >= 14);
    for (const key of ['h5', 'd7']) assert.equal(b[col[key]], ' '); // 徽章下面是空的
    // 间隔很小：多出来的宽度都给了条
    const gaps = [col.ctx - a.indexOf(B.tmp) - 3, col.d7 - (col.h5 + w5 + 1)];
    for (const g of gaps) assert.ok(g >= 3 && g <= 10, `columns=${columns} 间隔 ${g}`);
    assert.equal(b.slice(0, col.h5 + 1).join('').trim(), '│'); // 时间线左边只有连着模型图标的竖线
    assert.equal(b[1], '│');
  }
  // 窗口越宽条越长
  const wide = [...text(run(base(), { columns: 200 })).split('\n')[0]], narrow = [...text(run(base(), { columns: 100 })).split('\n')[0]];
  assert.ok(wide.indexOf(B.h5) - wide.indexOf(B.ctx) > narrow.indexOf(B.h5) - narrow.indexOf(B.ctx) + 20);
});

test('第二行以复位码开头：否则 Claude Code 会去掉开头的空格，时间线就漂到左边去了', () => {
  const l2 = run(base()).split('\n')[1];
  assert.ok(l2.startsWith('\x1b[0m '));
  assert.equal(run(base(), { columns: 100 }).split('\n')[0].includes('…'), false);
});

test('模型图标：装了字体是深色底上的橙色 Claude logo，没装字体是橙色块里的 ✳，都占 3 格', () => {
  const withFont = run(base()).split('\n')[0], noFont = run(base(), { font: false }).split('\n')[0];
  assert.ok(withFont.startsWith('\x1b[48;2;36;46;62m\x1b[38;2;251;146;60m\ue11c\ue11d\ue11e\x1b[0m'));
  assert.ok(noFont.startsWith('\x1b[48;2;251;146;60m\x1b[38;2;15;23;42m ✳ \x1b[0m'));
  assert.equal(text(withFont).indexOf('Fable'), text(noFont).indexOf('Fable'));
});

test('留白可以用 MOKER_HUD_MARGIN 调整', () => {
  const out = execFileSync(process.execPath, [script], {
    input: JSON.stringify(base()), encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, MOKER_HUD_FONT: '1', MOKER_HUD_NOW: String(NOW), COLUMNS: '100', MOKER_HUD_MARGIN: '0' },
  });
  assert.equal(width(out.split('\n')[0]), 100);
});

test('一共三行；第三行是从模型图标垂下来的线，会话数据的块嵌在线上', () => {
  assert.equal(run(base({ rate_limits: undefined })).trimEnd().split('\n').length, 5); // 没有额度数据行数也不变
  for (const columns of [80, 100, 137, 200]) {
    const lines = text(run(base(), { columns })).trimEnd().split('\n');
    assert.equal(lines.length, 5);                            // 模型区块 3 行、空行、项目行
    const a = [...lines[0]], c = [...lines[2]];
    assert.equal(c.length, columns - MARGIN);                 // 线一直画到右边缘
    assert.ok(lines[2].startsWith(' └─ $  1.23 ─'));          // 拐角在模型图标正下方，花费块紧跟其后
    assert.equal(c.indexOf('Σ') - 1, a.indexOf(B.ctx));       // token 总量在上下文条正下方
    assert.equal(c.indexOf('»') - 1, a.indexOf(B.h5));        // 速度在 5H 正下方
    assert.equal(c.indexOf('\uf02b') - 1, a.indexOf(B.d7));   // 会话名短：在 7D 正下方
    assert.equal(c.at(-1), '─');
  }
  // 没有会话记录时 token 总量和速度显示 —，块还在
  assert.match(text(run(base())).split('\n')[2], /Σ  — ─+ »  — ─/);
  // 会话没起名：没有第四个块，线照旧画到右边缘
  const bare = text(run(base({ session_name: undefined }))).split('\n')[2];
  assert.ok(!bare.includes('\uf02b') && bare.endsWith('─') && width(bare) === 100 - MARGIN);
  assert.ok(run(base()).split('\n')[2].startsWith('\x1b[0m '));
});

test('第三行：有会话记录时显示 token 总量和速度；窄终端从后往前去掉数据块', () => {
  const file = path.join(tmp, 'row3.jsonl');
  const rec = (id, ts, out) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, usage: { input_tokens: 1000, output_tokens: out } } });
  fs.writeFileSync(file, `${JSON.stringify({ type: 'user', timestamp: '2026-01-01T00:00:00.000Z' })}\n${rec('m1', '2026-01-01T00:00:10.000Z', 600)}\n`);
  const input = base({ transcript_path: file, session_id: 'row3' });
  const l3 = text(run(input)).split('\n')[2];
  assert.match(l3, /Σ  1\.6K ─/);
  assert.match(l3, /»  (\d+ t\/s|—) ─/);
  const narrow = text(run(input, { columns: 38 })).split('\n')[2];
  assert.ok(narrow.includes('$') && !narrow.includes('»'));
});

test('会话名长：四个块之间的线一样长，会话块贴着右边缘；再长就截短', () => {
  const gaps = (l) => l.match(/─+/g).map((x) => x.length);
  const long = text(run(base({ session_name: 'oauth-callback-and-token-refresh' }), { columns: 120 })).split('\n')[2];
  assert.equal(width(long), 120 - MARGIN);
  assert.ok(long.endsWith('oauth-callback-and-token-refresh '));
  const g = gaps(long).slice(1); // 第一段是拐角线
  assert.equal(g.length, 3);
  assert.ok(Math.max(...g) - Math.min(...g) <= 1);
  const huge = text(run(base({ session_name: 'x'.repeat(300) }), { columns: 120 })).split('\n')[2];
  assert.equal(width(huge), 120 - MARGIN);
  assert.ok(huge.endsWith('… '));
  assert.deepEqual(gaps(huge).slice(1), [2, 2, 2]);
});

test('项目行：和模型区块之间空一行；不是 git 仓库时只有目录名', () => {
  const lines = text(run(base())).trimEnd().split('\n');
  assert.equal(lines[3], '\u2800');
  assert.equal(lines[4], ' \uf07b  demo-project');
});

test('项目行：项目 ━━ 分支 ━━ 分支 ━━ worktree，放不下时把最长的名称截短', () => {
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const repo = path.join(tmp, 'chain-repo');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'init');
  const wt = path.join(repo, '.claude', 'worktrees', 'login');
  git(repo, 'worktree', 'add', '-q', '-b', 'feat/login', wt);
  git(wt, 'commit', '-q', '--allow-empty', '-m', 'one');
  git(wt, 'commit', '-q', '--allow-empty', '-m', 'two');
  git(repo, 'branch', 'backup-old', 'feat/login'); // 没有被检出的分支不会被当成上一层

  const at = (dir, columns = 120) => text(run(base({ workspace: { current_dir: dir } }), { columns })).trimEnd().split('\n')[4];
  assert.equal(at(wt), ' \uf07b  chain-repo ━━ \ue0a0  main ━━ \ue0a0  feat/login ↑2 ━━ ⧉  login');
  assert.match(at(repo), /^ \uf07b  chain-repo ━━ \ue0a0  main( ●)?$/);
  const narrow = at(wt, 50);
  assert.ok(width(narrow) <= 50 - MARGIN && narrow.includes('…') && narrow.includes('⧉'));
});

test('窄终端：每一行都不超过终端宽度；依次收起 7D、缓存方块、5H', () => {
  const order = ['d7', 'tmp', 'h5'];
  for (const font of [true, false]) {
    let gone = 0;
    for (let columns = 170; columns >= 38; columns--) {
      const out = text(run(base(), { font, columns }));
      for (const l of out.trimEnd().split('\n')) assert.ok(width(l) <= columns - MARGIN, `font=${font} columns=${columns} 实际 ${width(l)}`);
      assert.ok(out.includes('Fable 5.2'));
      if (!font) continue; // 没装字体时没有徽章，不检查顺序
      assert.ok(out.includes(B.ctx), `columns=${columns} 上下文条应该一直在`);
      while (gone < order.length && !out.includes(B[order[gone]])) gone++;
      for (const k of order.slice(gone)) assert.ok(out.includes(B[k]), `columns=${columns} ${k} 不应该先消失`);
      for (const k of order.slice(0, gone)) assert.ok(!out.includes(B[k]), `columns=${columns} ${k} 消失后不应该再出现`);
    }
    if (font) assert.equal(gone, 3);
  }
});

test('不知道终端宽度时：单位之间隔两格，不做取舍', () => {
  const out = text(execFileSync(process.execPath, [script], {
    input: JSON.stringify(base()), encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, MOKER_HUD_FONT: '1', MOKER_HUD_NOW: String(NOW) },
  }));
  assert.ok(out.includes(`${B.tmp}██  ${B.ctx}`) && out.includes(B.d7));
});

test('输入为空或不是 JSON 时什么都不输出', () => {
  for (const input of ['', '   ', 'not json']) {
    assert.equal(execFileSync(process.execPath, [script], { input, encoding: 'utf8' }), '');
  }
});
