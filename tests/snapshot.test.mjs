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
function run(input, { font = true, columns = 100, lang = 'zh' } = {}) {
  return execFileSync(process.execPath, [script], {
    input: JSON.stringify(input), encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, MOKER_HUD_FONT: font ? '1' : '0', MOKER_HUD_NOW: String(NOW), COLUMNS: String(columns), MOKER_HUD_LANG: lang },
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
const B = { ctx: '\ue118', h5: '\ue119', d7: '\ue11a', tmp: '\ue11b' }; // 整格高的徽章
const SOLID = '█';
const ICON = { cost: '', tokens: '', speed: '', dir: '', branch: '', session: '', worktree: '', both: '' };
const isTime = (c) => c >= '' && c <= '';

test('条长分两档，不随窗口无限变长；间隔固定，整体靠左；时间线在各自的用量条正下方', () => {
  // [终端列数, 5H 条长, 7D 条长, 间隔, 整行宽度]。中档要 109 列，小档要 81 列；再窄就在终端宽度内把间隔缩小
  for (const [columns, e5, e7, gap, total] of [[300, 20, 21, 8, 109], [137, 20, 21, 8, 109], [113, 20, 21, 8, 109], [112, 15, 14, 5, 81], [85, 15, 14, 5, 81], [80, 15, 14, null, 76]]) {
    const [l1, l2] = text(run(base(), { columns })).split('\n');
    assert.equal(width(l1), total, `columns=${columns}`);
    assert.equal(width(l2), total);
    assert.ok(l1.startsWith(' Fable 5.2·M ━━')); // 装了字体：3 格宽的 Claude logo
    const a = [...l1], b = [...l2];
    const col = { ctx: a.indexOf(B.ctx), h5: a.indexOf(B.h5), d7: a.indexOf(B.d7) };
    // 条的宽度从时间线读出来：时间线的右端和用量条的右端对齐
    const end = (from, to) => { let i = to; while (i > from && !isTime(b[i] ?? ' ')) i--; return i; };
    const w5 = end(col.h5, col.d7 - 1) - col.h5, w7 = end(col.d7, total - 1) - col.d7;
    assert.deepEqual([w5, w7], [e5, e7], `columns=${columns}`);
    assert.equal(col.d7 + w7, total - 1);          // 7D 是这一行的最后一个单位
    for (const key of ['h5', 'd7']) assert.ok(!isTime(b[col[key]])); // 徽章下面没有时间线
    if (gap != null) assert.deepEqual([col.ctx - a.indexOf(B.tmp) - 3, col.d7 - (col.h5 + w5 + 1)], [gap, gap]);
    // 时间线左边只有连着模型图标的竖线
    assert.equal(b.slice(0, col.h5 + 1).join('').trim(), '│');
    assert.equal(b[1], '│');
  }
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
  // 例外是用量条：末端那一格要同时显示已用的颜色和背景色，只能用“字符色 + 底色”，所以整条都带底色。
  // 带底色的格子里只能是空格或左起的块字符
  const out = run(base());
  const cells = out.match(/\x1b\[48;2;36;46;62m(?: |\x1b\[38;2;[0-9;]*m[█▏▎▍▌▋▊▉])\x1b\[0m/gu) || [];
  assert.ok(cells.length > 0);
  assert.equal(out.split('\x1b[48;2;').length - 1, cells.length);
  assert.equal(run(base(), { font: false }).includes('\x1b[48;2;36;46;62m'), true);
});

test('留白可以用 MOKER_HUD_MARGIN 调整', () => {
  // 110 列：默认留白 4 列，只剩 106 列，放不下中档（要 109 列）；留白设成 0 就放得下
  const at = (margin) => width(text(execFileSync(process.execPath, [script], {
    input: JSON.stringify(base()), encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, MOKER_HUD_FONT: '1', MOKER_HUD_NOW: String(NOW), COLUMNS: '110', ...(margin == null ? {} : { MOKER_HUD_MARGIN: margin }) },
  })).split('\n')[0]);
  assert.equal(at(null), 81);
  assert.equal(at('0'), 109);
});

test('一共五行：模型行、时间线行、数据行、空行、项目行', () => {
  for (const input of [base(), base({ rate_limits: undefined })]) {
    const lines = text(run(input)).trimEnd().split('\n');
    assert.equal(lines.length, 5);
    assert.ok(lines[1].startsWith(' │'));
    assert.ok(lines[2].startsWith(` └─${ICON.cost} 1.23 ─`));
    assert.equal(lines[3], '⠀');             // 空行里是一个不可见的字符，免得整行被丢掉
    assert.equal(lines[4], `${ICON.dir} demo-project`); // 不是 git 仓库：只有目录名
  }
});

test('数据行和第一行上下对应：token 总量在上下文条下面，速度在 5H 下面；线画到第一行的右端', () => {
  for (const columns of [80, 100, 137, 200]) {
    const lines = text(run(base(), { columns })).split('\n');
    const a = [...lines[0]], c = [...lines[2]];
    assert.equal(c.length, a.length);
    assert.equal(c.indexOf(ICON.tokens[0]), a.indexOf(B.ctx));
    assert.equal(c.indexOf(ICON.speed[0]), a.indexOf(B.h5));
    assert.equal(c.at(-1), '─');
  }
  // 没有会话记录时 token 总量和速度显示 —，块还在
  assert.ok(text(run(base())).split('\n')[2].includes(`${ICON.tokens} — ─`));
});

test('会话名不显示（Claude Code 自己会显示在输入框上）', () => {
  const out = text(run(base({ session_name: 'a-session-name' })));
  assert.ok(!out.includes('a-session-name') && !out.includes(ICON.session));
});

test('数据行：有会话记录时显示 token 总量和速度', () => {
  const file = path.join(tmp, 'row3.jsonl');
  const rec = (id, ts, out) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, usage: { input_tokens: 1000, output_tokens: out } } });
  fs.writeFileSync(file, `${JSON.stringify({ type: 'user', timestamp: '2026-01-01T00:00:00.000Z' })}\n${rec('m1', '2026-01-01T00:00:10.000Z', 600)}\n`);
  const l3 = text(run(base({ transcript_path: file, session_id: 'row3' }))).split('\n')[2];
  assert.ok(l3.includes(`${ICON.tokens} 1.6K `));
  assert.match(l3, /(\d+ t\/s|—) ─/);
});

test('窄终端的数据行：5H 收起后速度接在前一块后面；再窄就从后往前去掉数据块', () => {
  let hadSpeed = true, hadTokens = true;
  for (let columns = 120; columns >= 20; columns--) {
    const [top, , row] = text(run(base(), { columns })).split('\n');
    assert.ok(width(row) <= Math.max(columns - MARGIN, 0) || columns - MARGIN < 12, `columns=${columns} 实际 ${width(row)}`);
    const speed = row.includes(ICON.speed), tokens = row.includes(ICON.tokens);
    assert.ok(!speed || hadSpeed);               // 去掉之后不会再出现
    assert.ok(!tokens || hadTokens);
    assert.ok(tokens || !speed, `columns=${columns} 速度应该先于 token 总量去掉`);
    if (top.includes(B.h5) && speed) assert.equal([...row].indexOf(ICON.speed[0]), [...top].indexOf(B.h5));
    hadSpeed = speed; hadTokens = tokens;
  }
  assert.equal(hadSpeed, false);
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

  const rows = (dir, columns = 120, lang = 'zh') => text(run(base({ workspace: { current_dir: dir } }), { columns, lang })).trimEnd().split('\n').slice(4).map((l) => l.trimEnd());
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
  // 英文界面：多久以前换成 3m ago
  assert.equal(rows(repo, 120, 'en')[1], `${pad}├─${ICON.both} feat/login ●1 ↑2 ↓2  3m ago`);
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
  assert.equal(rows(repo, 120, 'en')[4], `${pad}└─ … 2 more`);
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

test('不知道终端宽度时：用中档，不做取舍', () => {
  const out = text(execFileSync(process.execPath, [script], {
    input: JSON.stringify(base()), encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, MOKER_HUD_FONT: '1', MOKER_HUD_NOW: String(NOW) },
  }));
  assert.ok(out.includes(`${B.tmp}${SOLID}${SOLID}${' '.repeat(8)}${B.ctx}`) && out.includes(B.d7));
  assert.equal(width(out.split('\n')[0]), 109);
});

test('输入为空或不是 JSON 时什么都不输出', () => {
  for (const input of ['', '   ', 'not json']) {
    assert.equal(execFileSync(process.execPath, [script], { input, encoding: 'utf8' }), '');
  }
});

const agyScript = path.join(root, 'agy', 'moker-agy-hud.mjs');
function runAgy(input, { font = true, columns } = {}) {
  return execFileSync(process.execPath, [agyScript], {
    input: JSON.stringify(input), encoding: 'utf8',
    env: {
      PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp,
      MOKER_HUD_FONT: font ? '1' : '0', MOKER_HUD_NOW: String(NOW),
      ...(columns == null ? {} : { COLUMNS: String(columns) }),
    },
  });
}

test('agy 版：Gemini 图标、quota 分桶与 reset_in_seconds、total_usd、terminal_width 及 agy 会话记录', () => {
  const agyTranscript = path.join(tmp, 'agy-transcript.jsonl');
  fs.writeFileSync(agyTranscript, [
    JSON.stringify({ step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', created_at: '2026-01-01T00:00:00Z' }),
    JSON.stringify({ step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', created_at: '2026-01-01T00:00:00Z', input_tokens: 1000, cache_read_tokens: 50000, output_tokens: 600 }),
    JSON.stringify({ step_index: 2, source: 'MODEL', type: 'GENERIC', created_at: '2026-01-01T00:00:10Z' }),
  ].join('\n') + '\n');

  const agyInput = {
    conversation_id: 'agy-conv-1',
    transcript_path: agyTranscript,
    model: { id: 'gemini-3-pro-high', display_name: 'Gemini 3 Pro (High)', effort: 'high' },
    workspace: { current_dir: project },
    context_window: { used_percentage: 37 },
    cost: { total_usd: 1.234, estimated: true },
    terminal_width: 100,
    quota: {
      gemini_5h: { remaining_fraction: 0.58, reset_in_seconds: 9000 },
      gemini_weekly: { remaining_fraction: 0.70, reset_time: new Date((nowSec + 362880) * 1000).toISOString() },
      '3p_5h': { remaining_fraction: 0.05, reset_in_seconds: 300 }, // 非当前模型家族：不混入
    },
  };

  const withFont = runAgy(agyInput);
  const noFont = runAgy(agyInput, { font: false });
  // 模型图标：装了字体是 3 格宽的 Gemini logo（U+E146–E148），没装字体是色块里的 ✦
  assert.ok(withFont.startsWith('\x1b[38;2;66;133;244m\ue146\ue147\ue148\x1b[0m'));
  assert.ok(noFont.startsWith('\x1b[48;2;66;133;244m\x1b[38;2;15;23;42m ✦ \x1b[0m'));

  const lines = text(withFont).trimEnd().split('\n');
  assert.equal(lines.length, 5);
  assert.ok(lines[0].startsWith('\ue146\ue147\ue148 3 Pro·H '));
  assert.ok(!lines[0].includes(B.tmp)); // agy 没有 prompt_cache：不显示 TMP 方块
  // 数据行对齐：花费在模型下，token 总量（1.6K，不含 cache_read_tokens）在 CTX 下，速度（60 t/s）在 5H 下
  const a = [...lines[0]], c = [...lines[2]];
  assert.equal(c.length, a.length);
  assert.equal(c.indexOf(ICON.tokens[0]), a.indexOf(B.ctx));
  assert.equal(c.indexOf(ICON.speed[0]), a.indexOf(B.h5));
  assert.ok(lines[2].includes(`${ICON.cost} 1.23 `) && lines[2].includes(`${ICON.tokens} 1.6K `) && lines[2].includes(`${ICON.speed} 60 t/s `));
  assert.equal(lines[4], `${ICON.dir} demo-project`);
});

test('agy 版的花费：工具没给金额时，按价格表从会话记录里逐条算；有回复没能计价时带 + 号', () => {
  const file = path.join(tmp, 'agy-cost.jsonl');
  const step = (i, model, input, output, cached) => JSON.stringify({ step_index: i, source: 'MODEL', type: 'PLANNER_RESPONSE', created_at: '2026-01-01T00:00:00Z', model, input_tokens: input, output_tokens: output, cache_read_tokens: cached });
  // Argon：(1M × 4 + 0.1M × 20 + 2M × 0.2) = 6.40；Neon：(0.5M × 3 + 0.1M × 15 + 1M × 0.15) = 3.15。思考强度的后缀不影响单价
  fs.writeFileSync(file, [step(1, 'gemini-4-argon-high', 1e6, 1e5, 2e6), step(2, 'gemini-4-neon-xhigh', 5e5, 1e5, 1e6)].join('\n') + '\n');
  const input = (id) => ({ conversation_id: id, transcript_path: file, model: { display_name: 'Gemini 4 Argon (High)' }, workspace: { current_dir: project }, terminal_width: 100 });
  assert.ok(text(runAgy(input('agy-cost-1'))).split('\n')[2].includes(`${ICON.cost} 9.55 `));
  // 工具给了金额：用它的，不自己算
  assert.ok(text(runAgy({ ...input('agy-cost-2'), cost: { total_usd: 1.5 } })).split('\n')[2].includes(`${ICON.cost} 1.50 `));
  // 价格表里没有的模型：不计价，金额后面带 + 号
  fs.appendFileSync(file, step(3, 'some-new-model', 1e6, 1e6, 0) + '\n');
  assert.ok(text(runAgy(input('agy-cost-3'))).split('\n')[2].includes(`${ICON.cost} 9.55+ `));
  // Claude Code 的记录不自己算：没给金额就显示 —
  assert.ok(text(run({ ...base(), cost: undefined })).split('\n')[2].includes(`${ICON.cost} — `));
});

test('agy 版 --install：在临时 HOME 下创建软链接并写入 settings.json', () => {
  const fakeHome = fs.mkdtempSync(path.join(tmp, 'agy-home-'));
  execFileSync(process.execPath, [agyScript, '--install'], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: fakeHome, TMPDIR: tmp },
  });
  const linked = path.join(fakeHome, '.gemini', 'antigravity-cli', 'moker-agy-hud.mjs');
  const settings = path.join(fakeHome, '.gemini', 'antigravity-cli', 'settings.json');
  assert.equal(fs.lstatSync(linked).isSymbolicLink(), true);
  assert.equal(fs.realpathSync(linked), fs.realpathSync(agyScript));
  const cfg = JSON.parse(fs.readFileSync(settings, 'utf8'));
  assert.equal(cfg.statusLine.type, 'command');
  assert.equal(cfg.statusLine.padding, 0);
});
