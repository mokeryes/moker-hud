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
const B = { ctx: '', h5: '', d7: '', tmp: '' }; // 矮徽章
const SOLID = '';
const ICON = { cost: '', tokens: '', speed: '', dir: '', branch: '', session: '', worktree: '', both: '' };
const isTime = (c) => c >= '' && c <= '';

test('第一行铺满终端宽度：三个条平分模型单位之外的空间；时间线在各自的用量条正下方', () => {
  for (const columns of [80, 100, 137, 200]) {
    const [l1, l2] = text(run(base(), { columns })).split('\n');
    const total = columns - MARGIN;                // 留出左右的留白，否则行尾会被截成省略号
    assert.equal(width(l1), total);
    assert.equal(width(l2), total);
    assert.ok(l1.startsWith(' Fable 5.2·M ━━')); // 装了字体：3 格宽的 Claude logo
    const a = [...l1], b = [...l2];
    const col = { ctx: a.indexOf(B.ctx), h5: a.indexOf(B.h5), d7: a.indexOf(B.d7) };
    // 条的宽度从时间线读出来：时间线的右端和用量条的右端对齐
    const end = (from, to) => { let i = to; while (i > from && !isTime(b[i] ?? ' ')) i--; return i; };
    const w5 = end(col.h5, col.d7 - 1) - col.h5, w7 = end(col.d7, total - 1) - col.d7;
    assert.equal(col.d7 + w7, total - 1);          // 7D 贴着可用宽度的右边
    assert.equal(w5 % 5, 0);                       // 5H 分 5 段，每段是整数格
    assert.equal(w7 % 7, 0);                       // 7D 分 7 段
    assert.ok(w5 >= 15 && w7 >= 14);
    for (const key of ['h5', 'd7']) assert.ok(!isTime(b[col[key]])); // 徽章下面没有时间线
    // 间隔很小：多出来的宽度都给了条
    const gaps = [col.ctx - a.indexOf(B.tmp) - 3, col.d7 - (col.h5 + w5 + 1)];
    for (const g of gaps) assert.ok(g >= 3 && g <= 10, `columns=${columns} 间隔 ${g}`);
    // 数据块都在第一条时间线的左边，至少隔两格
    const firstTime = b.findIndex(isTime);
    assert.equal(b.slice(firstTime - 2, firstTime).join(''), '  ');
  }
  // 窗口越宽条越长
  const wide = [...text(run(base(), { columns: 200 })).split('\n')[0]], narrow = [...text(run(base(), { columns: 100 })).split('\n')[0]];
  assert.ok(wide.indexOf(B.h5) - wide.indexOf(B.ctx) > narrow.indexOf(B.h5) - narrow.indexOf(B.ctx) + 20);
});

test('每一行都以转义码开头：否则 Claude Code 会去掉开头的空格；行尾不会被截出省略号', () => {
  for (const l of run(base()).trimEnd().split('\n')) assert.ok(l.startsWith('\x1b['), JSON.stringify(l.slice(0, 12)));
  assert.equal(run(base(), { columns: 100 }).split('\n')[0].includes('…'), false);
});

test('模型图标：装了字体是橙色的 Claude logo，没装字体是橙色块里的 ✳，都占 3 格', () => {
  const withFont = run(base()).split('\n')[0], noFont = run(base(), { font: false }).split('\n')[0];
  assert.ok(withFont.startsWith('\x1b[38;2;251;146;60m\x1b[0m'));
  assert.ok(noFont.startsWith('\x1b[48;2;251;146;60m\x1b[38;2;15;23;42m ✳ \x1b[0m'));
  assert.equal(text(withFont).indexOf('Fable'), text(noFont).indexOf('Fable'));
});

test('装了字体：文字后面没有底色（底色是整格高的，会让上下两行粘在一起）；没装字体才用底色', () => {
  assert.equal(run(base()).includes('\x1b[48;2;'), false);
  assert.equal(run(base(), { font: false }).includes('\x1b[48;2;36;46;62m'), true);
});

test('留白可以用 MOKER_HUD_MARGIN 调整', () => {
  const out = execFileSync(process.execPath, [script], {
    input: JSON.stringify(base()), encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, MOKER_HUD_FONT: '1', MOKER_HUD_NOW: String(NOW), COLUMNS: '100', MOKER_HUD_MARGIN: '0' },
  });
  assert.equal(width(out.split('\n')[0]), 100);
});

test('一共四行：模型行、数据行、空行、项目行；数据行从模型图标下面的拐角线开始', () => {
  for (const input of [base(), base({ rate_limits: undefined })]) {
    const lines = text(run(input)).trimEnd().split('\n');
    assert.equal(lines.length, 4);
    assert.ok(lines[1].startsWith(` └─${ICON.cost} 1.23 ──${ICON.tokens} — ──${ICON.speed} — ──${ICON.session} hud-dev `));
    assert.equal(lines[2], '⠀');             // 空行里是一个不可见的字符，免得整行被丢掉
    assert.equal(lines[3], `${ICON.dir} demo-project`); // 不是 git 仓库：只有目录名
  }
  // 会话没起名：没有第四个块
  assert.ok(!text(run(base({ session_name: undefined }))).includes(ICON.session));
});

test('数据行：有会话记录时显示 token 总量和速度', () => {
  const file = path.join(tmp, 'row3.jsonl');
  const rec = (id, ts, out) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, usage: { input_tokens: 1000, output_tokens: out } } });
  fs.writeFileSync(file, `${JSON.stringify({ type: 'user', timestamp: '2026-01-01T00:00:00.000Z' })}\n${rec('m1', '2026-01-01T00:00:10.000Z', 600)}\n`);
  const l2 = text(run(base({ transcript_path: file, session_id: 'row3' }))).split('\n')[1];
  assert.ok(l2.includes(`${ICON.tokens} 1.6K `));
  assert.match(l2, /(\d+ t\/s|—) ──/);
});

test('数据行放不下时：先截短会话名，再去掉会话名，然后从后往前去掉数据块；始终不碰到时间线', () => {
  const long = base({ session_name: 'x'.repeat(300) });
  const l2 = [...text(run(long, { columns: 120 })).split('\n')[1]];
  assert.equal(l2.length, 120 - MARGIN);
  const firstTime = l2.findIndex(isTime);
  assert.ok(l2.slice(0, firstTime).join('').trimEnd().endsWith('…'));
  assert.equal(l2.slice(firstTime - 2, firstTime).join(''), '  ');
  let hadSession = true, hadSpeed = true;
  for (let columns = 120; columns >= 60; columns--) {
    const [top, row] = text(run(base(), { columns })).split('\n');
    if (!top.includes(B.d7)) break;              // 7D 收起之后 5H 右移，数据行能用的宽度反而变大，不在这里比较
    assert.ok(width(row) <= columns - MARGIN);
    const session = row.includes(ICON.session), speed = row.includes(ICON.speed);
    assert.ok(!session || hadSession);           // 去掉之后不会再出现
    assert.ok(!speed || hadSpeed);
    assert.ok(speed || !session, `columns=${columns} 会话名应该先于速度去掉`);
    assert.ok(row.includes(ICON.cost));
    hadSession = session; hadSpeed = speed;
  }
});

test('项目区块：链、同名合并、派出去的 worktree 一行一个', () => {
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, GIT_COMMITTER_DATE: new Date(NOW - 180e3).toISOString(), GIT_AUTHOR_DATE: new Date(NOW - 180e3).toISOString() },
  });
  const repo = path.join(tmp, 'chain-repo');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'init');
  const login = path.join(repo, '.claude', 'worktrees', 'login'), odd = path.join(repo, '.claude', 'worktrees', 'prod-fix');
  git(repo, 'worktree', 'add', '-q', '-b', 'feat/login', login);
  git(login, 'commit', '-q', '--allow-empty', '-m', 'one');
  git(login, 'commit', '-q', '--allow-empty', '-m', 'two');
  fs.writeFileSync(path.join(login, 'a.txt'), 'x');
  git(repo, 'worktree', 'add', '-q', '-b', 'hotfix/timeout', odd);
  git(repo, 'branch', 'backup-old', 'feat/login'); // 没有被检出的分支不会被当成上一层
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'main moves on');
  fs.writeFileSync(path.join(repo, '.gitignore'), '.claude\n');
  git(repo, 'add', '.gitignore');
  git(repo, 'commit', '-q', '-m', 'ignore');

  const rows = (dir, columns = 120) => text(run(base({ workspace: { current_dir: dir } }), { columns })).trimEnd().split('\n').slice(3).map((l) => l.trimEnd());
  // 从会话：main → feat/login，分支和 worktree 同名，合成一块、两个图标；↑2 ↓2 是相对 main 算的
  assert.deepEqual(rows(login), [`${ICON.dir} chain-repo ━━${ICON.branch} main ━━${ICON.both} feat/login ●1 ↑2 ↓2`]);
  // 不同名：worktree 单独一块
  assert.deepEqual(rows(odd), [`${ICON.dir} chain-repo ━━${ICON.branch} main ━━${ICON.branch} hotfix/timeout ↓2 ━━${ICON.worktree} prod-fix`]);
  // 主会话：下面挂着两个派出去的 worktree，树形线在 main 那一块的下面
  const main = rows(repo);
  assert.equal(main[0], `${ICON.dir} chain-repo ━━${ICON.branch} main`);
  const pad = ' '.repeat([...main[0]].indexOf(ICON.branch[0]) + 1);
  assert.equal(main[1], `${pad}├─${ICON.both} feat/login ●1 ↑2 ↓2  3 分钟前`);
  assert.equal(main[2], `${pad}└─${ICON.branch} hotfix/timeout ↓2 ━━${ICON.worktree} prod-fix  3 分钟前`);
  assert.equal(main.length, 3);
  // 窄终端：每一行都不超过宽度
  for (const columns of [70, 50, 40]) {
    for (const dir of [repo, login, odd]) for (const l of rows(dir, columns)) assert.ok(width(l) <= columns - MARGIN, `columns=${columns} ${l}`);
  }
  // 派出去超过 4 个：显示 3 个，最后一行写还有几个
  for (const n of ['a', 'b', 'c']) git(repo, 'worktree', 'add', '-q', '-b', `feat/${n}`, path.join(repo, '.claude', 'worktrees', n));
  for (const f of fs.readdirSync(path.join(tmp, 'moker-hud'))) if (f.startsWith('git-')) fs.rmSync(path.join(tmp, 'moker-hud', f)); // git 结果有 5 秒缓存
  const many = rows(repo);
  assert.equal(many.length, 5);
  assert.equal(many[4], `${pad}└─ … 还有 2 个`);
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
  assert.ok(out.includes(`${B.tmp}${SOLID}${SOLID}  ${B.ctx}`) && out.includes(B.d7));
});

test('输入为空或不是 JSON 时什么都不输出', () => {
  for (const input of ['', '   ', 'not json']) {
    assert.equal(execFileSync(process.execPath, [script], { input, encoding: 'utf8' }), '');
  }
});
