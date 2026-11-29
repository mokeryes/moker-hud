#!/usr/bin/env node
// moker-claude-hud —— Claude Code 版极简双轨彩虹进度条 statusline
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

let raw = '';
try { raw = fs.readFileSync(0, 'utf8'); } catch { process.exit(0); }
if (!raw.trim()) process.exit(0);

let d;
try { d = JSON.parse(raw); } catch { process.exit(0); }

const R = '\x1b[0m', BOLD = '\x1b[1m';
const fg = (r, g, b) => `\x1b[38;2;${r};${g};${b}m`;
const bg = (r, g, b) => `\x1b[48;2;${r};${g};${b}m`;

const C_SEP = fg(71, 85, 105), C_DIM = fg(110, 125, 145), C_LBL = fg(148, 163, 184);
const C_MODEL_TEXT = fg(241, 245, 249), C_GIT = fg(56, 189, 248), C_DIRTY = fg(251, 191, 36);

const lerp = (a, b, t) => Math.round(a + (b - a) * t);
const lerpRGB = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];

function sampleGradient(stops, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  return lerpRGB(stops[idx], stops[idx + 1], scaled - idx);
}

// 已用越多，颜色越鲜艳
const USAGE_STOPS = [
  [55, 140, 130],
  [45, 200, 150],
  [163, 230, 53],
  [250, 204, 21],
  [251, 113, 36],
  [255, 45, 105],
];

// 进度条：每格 8 小段，数值每变化 1% 至少前进 1/8 格，100% 正好填满。
// 用量条占满第一行的整行高，带等高的深色背景；重置时间是第二行最上面 1/8 的细线，紧贴在用量条下方。
// 用量条用标准字符画：字符色是用量，格子底色是背景，所以两者天然等高。
// 时间细线的形状标准字符里没有，由项目自带的字体 Moker HUD 提供（U+E110–U+E117，见 font/build_font.py）；
// 没装字体时退回标准字符：线身半高，只有端点那一格是全高的；标签徽章不显示。
//
// 时间线按自然单位分段：5H 分 5 段（每段 1 小时），7D 分 7 段（每段 1 天），数剩下几段就是还剩几小时 / 几天。
// 条宽取分段数的整数倍（5H 每段 3 格，7D 每段 2 格），段的分界正好落在格子边界上：
// 一格只能有一种颜色，这样相邻两段才能各用各的颜色。colors = [主题色, 交替色]，最右一段用主题色。
const BARS = {
  ctx: { w: 13 },
  h5: { w: 15, seg: 3, colors: [[192, 132, 252], [110, 120, 255]] }, // 电光紫 / 靛蓝
  d7: { w: 14, seg: 2, colors: [[251, 191, 36], [249, 115, 22]] },   // 暖珀金 / 橙
};
const TRACK = [36, 46, 62]; // 用量条的背景色
const FONT_DIRS = [['Library', 'Fonts'], ['.local', 'share', 'fonts'], ['.fonts']]; // macOS / Linux
const HAS_FONT = process.env.MOKER_HUD_FONT === '1' || (process.env.MOKER_HUD_FONT !== '0'
  && FONT_DIRS.some((d) => fs.existsSync(path.join(os.homedir(), ...d, 'MokerHud.ttf'))));
const G_TIME = 0xe110; // +0 = 整格线身，+n = 右起 n/8 宽的端点
// 标签徽章：整格高的实心色块，字母竖排镂空，紧贴在条的左端。只有装了字体才显示。
const BADGE = { ctx: ['', [148, 163, 184]], h5: ['', [192, 132, 252]], d7: ['', [251, 191, 36]] };
const badge = (key) => (HAS_FONT ? `${fg(...BADGE[key][1])}${BADGE[key][0]}${R}` : '');
const BADGE_PAD = HAS_FONT ? ' ' : ''; // 第二行时间线前面补一格，和上面的徽章对齐
const LEFT = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉']; // 标准字符：左起 n/8 块（全高）
const clamp8 = (x) => Math.max(0, Math.min(8, x));
const toEighths = (pct, w) => {
  const p = Math.max(0, Math.min(100, pct));
  return p > 0 ? Math.max(1, Math.round((p * w * 8) / 100)) : 0;
};

// 用量条（上下文 / 5H / 7D）：左起增长，逐格取彩虹色，未用部分是背景色
function usageBar(usedPct, { w }) {
  const used = toEighths(usedPct, w);
  let out = '';
  for (let i = 0; i < w; i++) {
    const f = clamp8(used - 8 * i); // 本格已用的小段数
    const rgb = sampleGradient(USAGE_STOPS, i / (w - 1));
    out += `${bg(...TRACK)}${f === 0 ? ' ' : `${fg(...rgb)}${f === 8 ? '█' : LEFT[f]}`}${R}`;
  }
  return out;
}

// 时间条（第二行）：右侧是剩余时间，左侧已流逝的部分留空。
// 细线出现在用量条的正下方 = 超速；细线左端与用量条右端之间有空隙 = 还有余量。
function timeBar(remPct, { w, seg, colors }) {
  const start = w * 8 - toEighths(remPct, w);
  let out = '';
  for (let i = 0; i < w; i++) {
    let n = 8 - clamp8(start - 8 * i); // 本格剩余时间的小段数（靠右）
    if (n === 0) { out += ' '; continue; }
    const rgb = colors[Math.floor((w - 1 - i) / seg) % 2]; // 从右往左数，两色交替
    // 每段的第一格最左边留 1/8 格的缺口当刻度；线的左端已经退进这一格时，缺口自然消失
    if (HAS_FONT && n === 8 && i > 0 && i % seg === 0) n = 7;
    if (HAS_FONT) out += `${fg(...rgb)}${String.fromCodePoint(G_TIME + (n === 8 ? 0 : n))}${R}`;
    else out += `${n === 8 ? `${fg(...rgb)}▀` : `\x1b[7m${fg(...rgb)}${LEFT[8 - n]}`}${R}`; // 端点格用反显
  }
  return out;
}

// Claude Code 的 resets_at 是 Unix 秒级时间戳；同时兼容毫秒与 ISO 字符串
function getRemainingTimePct(resetsAt, windowSec) {
  let ms = NaN;
  if (typeof resetsAt === 'number' && Number.isFinite(resetsAt)) {
    ms = (resetsAt > 1e12 ? resetsAt : resetsAt * 1000) - Date.now();
  } else if (typeof resetsAt === 'string' && resetsAt) {
    ms = Date.parse(resetsAt) - Date.now();
  }
  if (!Number.isFinite(ms) || ms <= 0 || windowSec <= 0) return null;
  return (Math.min(windowSec, ms / 1000) / windowSec) * 100;
}

function parseModelAndVendor(d) {
  const rawModel = d.model?.display_name || d.model?.id || (typeof d.model === 'string' ? d.model : 'Model');
  const e = d.effort ?? d.model?.effort ?? '';
  const rawEffort = typeof e === 'string' ? e : (e?.level || '');
  let effortKey = String(rawEffort).toLowerCase();
  const parenMatch = rawModel.match(/\((low|medium|high|xhigh|max)\)/i);
  if (!effortKey && parenMatch) effortKey = parenMatch[1].toLowerCase();

  let effortShort = '', effortStyle = '';
  if (effortKey.includes('max')) { effortShort = 'MAX'; effortStyle = `${fg(255, 40, 95)}${BOLD}`; }
  else if (effortKey.includes('xhigh') || effortKey === 'xh') { effortShort = 'XH'; effortStyle = `${fg(255, 45, 115)}${BOLD}`; }
  else if (effortKey.startsWith('h')) { effortShort = 'H'; effortStyle = `${fg(255, 55, 145)}${BOLD}`; }
  else if (effortKey.startsWith('m')) { effortShort = 'M'; effortStyle = `${fg(56, 189, 248)}${BOLD}`; }
  else if (effortKey.startsWith('l')) { effortShort = 'L'; effortStyle = `${fg(100, 130, 145)}`; }

  const lower = `${rawModel} ${d.model?.id || ''}`.toLowerCase();
  const isClaude = /claude|opus|sonnet|haiku|fable|mythos/.test(lower);
  const isOpenAI = !isClaude && /gpt|\bo1\b|\bo3\b|\bo4\b/.test(lower);

  let logo = `${fg(129, 140, 248)}✦${R}`;
  if (isClaude) logo = `${fg(251, 146, 60)}✳${R}`;
  else if (isOpenAI) logo = `${fg(52, 211, 153)}❂${R}`;

  // 名称 = 系列名 + 版本号（如 "Fable 5.2"、"3 Pro"），去掉厂商名和括号里的附注；两者的先后顺序跟原文一致
  const tokens = rawModel
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\b(google|anthropic|openai|gemini|claude|gpt)\b/gi, '')
    .replace(/[-_]+/g, ' ')
    .trim().split(/\s+/).filter(Boolean);
  const wordIdx = tokens.findIndex((t) => /^[a-z]/i.test(t));
  const isNum = (t) => /^\d{1,3}(\.\d+)*$/.test(t); // 位数多的是日期后缀，不算版本号
  const numIdx = tokens.findIndex(isNum);
  let version = '';
  if (numIdx >= 0) {
    version = tokens[numIdx];
    // 模型 id 里的版本号是用连字符分开的（fable-5-2）：把紧跟着的一位数字接上
    if (!version.includes('.') && isNum(tokens[numIdx + 1] || '') && !tokens[numIdx + 1].includes('.')) version += `.${tokens[numIdx + 1]}`;
  }
  let word = wordIdx >= 0 ? tokens[wordIdx] : '';
  if (!word) {
    const m = rawModel.match(/(Fable|Mythos|Opus|Sonnet|Haiku|Flash|Pro|Ultra|Nano)/i);
    word = m ? m[1] : (version ? '' : 'Model');
  }
  word = word && word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  const shortName = (numIdx >= 0 && wordIdx >= 0 && numIdx < wordIdx ? [version, word] : [word, version]).filter(Boolean).join(' ');
  return { logo, shortName, effortShort, effortStyle };
}

// Claude Code 不在 stdin 里提供 git 信息，自己查（两次调用，带超时，失败则静默）
function getGit(dir) {
  if (!dir) return null;
  const run = (args) => execFileSync('git', ['-C', dir, ...args], {
    encoding: 'utf8', timeout: 800, stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  });
  let gitDir, commonDir, top;
  try {
    [gitDir, commonDir, top] = run(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir', '--show-toplevel'])
      .split('\n').map((x) => x.trim());
  } catch { return null; }
  if (!top) return null;

  // 链接 worktree：git-dir 与 common-dir 不同；项目名取主仓库目录名
  const isWorktree = path.resolve(gitDir) !== path.resolve(commonDir);
  const mainRoot = path.basename(commonDir) === '.git' ? path.dirname(commonDir) : top;
  const info = {
    project: path.basename(isWorktree ? mainRoot : top),
    worktree: isWorktree ? path.basename(top) : '',
    branch: '', dirty: false, ahead: 0, behind: 0,
  };

  try {
    let oid = '';
    for (const line of run(['status', '--porcelain=v2', '--branch', '--untracked-files=normal']).split('\n')) {
      if (!line) continue;
      if (line.startsWith('# branch.head ')) info.branch = line.slice(14).trim();
      else if (line.startsWith('# branch.oid ')) oid = line.slice(13).trim();
      else if (line.startsWith('# branch.ab ')) {
        const m = line.match(/\+(\d+) -(\d+)/);
        if (m) { info.ahead = +m[1]; info.behind = +m[2]; }
      } else if (!line.startsWith('#')) info.dirty = true;
    }
    if (info.branch === '(detached)') info.branch = /^[0-9a-f]{7,}$/.test(oid) ? oid.slice(0, 7) : 'detached';
  } catch {}
  return info;
}

const truncate = (str, max = 24) => {
  const chars = [...str];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : str;
};

const SEP = ` ${C_SEP}│${R} `;
const row1 = [], row2 = [];   // 左侧文字段
const bars1 = [], bars2 = []; // 右侧额度条：第一行用量，第二行剩余时间

// 终端显示宽度（去掉颜色码；中日韩文字和表情算 2 列），用于让上下两行的额度条对齐
function visualWidth(str) {
  let w = 0;
  for (const ch of str.replace(/\x1b\[[0-9;]*m/g, '')) {
    const c = ch.codePointAt(0);
    if ((c >= 0x300 && c <= 0x36f) || c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f)) continue;
    const wide = (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3)
      || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60)
      || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x20000 && c <= 0x3fffd);
    w += wide ? 2 : 1;
  }
  return w;
}

// 额度：第一行用量，第二行剩余时间，上下对齐
const rl = d.rate_limits;
if (rl && typeof rl === 'object') {
  const windows = [
    ['h5', rl.five_hour, 5 * 3600],
    ['d7', rl.seven_day, 7 * 86400],
  ];
  for (const [key, v, windowSec] of windows) {
    if (!v || typeof v !== 'object') continue;
    const usedPct = v.used_percentage;
    if (typeof usedPct !== 'number' || !Number.isFinite(usedPct)) continue;
    const remTimePct = getRemainingTimePct(v.resets_at, windowSec);
    // 重置时间已过：窗口还没重新开始，传入的用量是上个窗口的旧值，按 0 处理；时间条画满
    const expired = remTimePct == null && v.resets_at != null;
    bars1.push(badge(key) + usageBar(expired ? 0 : usedPct, BARS[key]));
    bars2.push(BADGE_PAD + timeBar(remTimePct ?? 100, BARS[key]));
  }
}

const mInfo = parseModelAndVendor(d);
const effortPart = mInfo.effortShort ? `${C_DIM}·${R}${mInfo.effortStyle}${mInfo.effortShort}${R}` : '';
row1.push(`${mInfo.logo} ${C_MODEL_TEXT}${BOLD}${mInfo.shortName}${R}${effortPart}`);

// 会话名（/rename 或 --name 设置）：有名字才显示
const C_SESSION = fg(244, 114, 182);
const sessionName = typeof d.session_name === 'string' ? d.session_name.trim() : '';
if (sessionName) row1.push(`${C_SESSION} ${truncate(sessionName)}${R}`); // nf-fa-tag

// 上下文
const cw = d.context_window || {};
const size = cw.context_window_size ?? 0;
let ctxUsedPct = cw.used_percentage ?? (cw.remaining_percentage != null ? 100 - cw.remaining_percentage : null);
const cu = cw.current_usage || {};
const usedTokens = cu.input_tokens != null
  ? (cu.input_tokens || 0) + (cu.cache_creation_input_tokens || 0) + (cu.cache_read_input_tokens || 0)
  : null;
if (ctxUsedPct == null && usedTokens != null && size > 0) ctxUsedPct = (usedTokens / size) * 100;
row1.push(badge('ctx') + usageBar(Number.isFinite(ctxUsedPct) ? ctxUsedPct : 0, BARS.ctx));

const dir = d.workspace?.current_dir || d.cwd;
const git = getGit(dir);
const C_PROJ = fg(203, 213, 225), C_WT = fg(167, 139, 250), C_AHEAD = fg(74, 222, 128), C_BEHIND = fg(251, 146, 60);

// 项目名：仓库内取仓库（主仓库）目录名，否则取启动目录名
const projectDir = d.workspace?.project_dir || dir;
const project = git?.project || (projectDir ? path.basename(projectDir) : '');
if (project) row2.push(`${C_PROJ} ${project}${R}`); // nf-fa-folder

const worktree = git?.worktree || d.worktree?.name || '';
if (worktree) row2.push(`${C_WT}⧉ ${truncate(worktree)}${R}`);

if (git?.branch) {
  let seg = `${C_GIT}⎇ ${truncate(git.branch)}${R}`;
  if (git.dirty) seg += `${C_DIRTY}●${R}`;
  const ab = `${git.ahead ? `${C_AHEAD}↑${git.ahead}${R}` : ''}${git.behind ? `${C_BEHIND}↓${git.behind}${R}` : ''}`;
  if (ab) seg += ` ${ab}`;
  row2.push(seg);
}

// 会话的 token 总消耗和最近一次回复的输出速度：Claude Code 不直接提供，从会话记录文件里算。
// 记录文件里每条回复都带用量（同一条回复按内容块拆成多行，用量相同，按回复 id 去重）。
// 只读上次之后新增的部分，进度存在临时目录的状态文件里；状态文件丢了就从头读一遍。
// 总消耗 = 输入 + 输出 + 缓存写入，不算缓存读取（量大但单价只有输入的一成，算进去会误导）。
// 记录文件的格式官方没有承诺，读不懂时这两项不显示。
function readTranscriptStats(file, sessionId) {
  if (!file || !sessionId) return null;
  let size;
  try { size = fs.statSync(file).size; } catch { return null; }
  const stateFile = path.join(os.tmpdir(), 'moker-hud', `${String(sessionId).replace(/[^\w.-]/g, '_')}.json`);
  let st = null;
  try { st = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
  if (!st || st.file !== file || !(st.offset <= size)) {
    st = { file, offset: 0, done: 0, cur: null, startTs: null, prevTs: null, speed: null };
  }
  if (st.offset === size) return st;

  const TAIL = 64 * 1024 * 1024; // 一次最多读这么多，防止异常的大文件拖慢状态栏
  const len = Math.min(size - st.offset, TAIL);
  const buf = Buffer.alloc(len);
  let fd;
  try { fd = fs.openSync(file, 'r'); fs.readSync(fd, buf, 0, len, st.offset); } catch { return st; } finally { if (fd != null) fs.closeSync(fd); }
  const end = buf.lastIndexOf(0x0a); // 只处理完整的行
  if (end < 0) return st;
  const count = (u) => (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0);

  for (const line of buf.subarray(0, end).toString('utf8').split('\n')) {
    if (!line) continue;
    const ts = Date.parse(line.match(/"timestamp":"([^"]+)"/)?.[1] ?? '');
    let msg = null;
    if (line.includes('"type":"assistant"') && line.includes('"usage"')) {
      try {
        const o = JSON.parse(line);
        if (o.type === 'assistant' && !o.isSidechain && o.message?.usage && o.message.id) msg = o.message;
      } catch {}
    }
    if (!msg) { if (Number.isFinite(ts)) st.prevTs = ts; continue; }
    if (!st.cur || st.cur.id !== msg.id) { // 新的一条回复：上一条计入总数
      if (st.cur) st.done += st.cur.tokens;
      st.cur = { id: msg.id, tokens: 0 };
      st.startTs = st.prevTs; // 这条回复之前最后一行的时间 ≈ 请求发出的时间
    }
    st.cur.tokens = count(msg.usage);
    const out = msg.usage.output_tokens || 0, sec = (ts - st.startTs) / 1000;
    // 太短的回复算出来的速度没有意义，保留上一次的值
    if (out >= 50 && sec >= 1) st.speed = out / sec;
  }
  st.offset += end + 1;
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(`${stateFile}.tmp`, JSON.stringify(st));
    fs.renameSync(`${stateFile}.tmp`, stateFile);
  } catch {}
  return st;
}

const fmtTokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : `${n}`);
const fmtUSD = (x) => `$${x >= 100 ? x.toFixed(0) : x.toFixed(2)}`;

// 三项会话数据：等额 API 花费（按标价估算）· token 总消耗 · 最近一次回复的输出速度。没有数据的项不显示
const stats = [];
const cost = d.cost?.total_cost_usd;
if (typeof cost === 'number' && Number.isFinite(cost) && cost > 0) stats.push(fmtUSD(cost));
const ts = readTranscriptStats(d.transcript_path, d.session_id);
if (ts) {
  const total = ts.done + (ts.cur?.tokens || 0);
  if (total > 0) stats.push(`${fmtTokens(total)} tok`);
  if (ts.speed) stats.push(`${Math.round(ts.speed)} t/s`);
}

// 下横线：占满终端宽度（Claude Code 通过 COLUMNS 给出），沿用用量条的彩虹渐变；三项数据嵌在线里靠左的位置
function rule(width, labels) {
  const label = labels.length ? ` ${labels.map((x) => `${C_PROJ}${x}${R}`).join(` ${C_DIM}·${R} `)} ` : '';
  const labelW = visualWidth(label), lead = 2;
  const cell = (i, ch) => `${fg(...sampleGradient(USAGE_STOPS, i / Math.max(1, width - 1)))}${ch}${R}`;
  if (!label || width < lead + labelW + 4) return Array.from({ length: width }, (_, i) => cell(i, '━')).join('');
  let out = '';
  for (let i = 0; i < width; i++) {
    if (i === lead) { out += cell(i, '▪') + label; i += labelW + 1; out += cell(i, '▪'); } else out += cell(i, '━');
  }
  return out;
}

// 第一行：模型 │ 会话 │ 上下文 │ 5H 用量 │ 7D 用量
// 第二行：项目 │ worktree │ 分支  │ 5H 时间 │ 7D 时间（左侧补空格，让时间条正好在用量条正下方）
// 第三行：横线，里面嵌着花费 · token 总消耗 · 输出速度
let line1 = row1.join(SEP), line2 = row2.join(SEP);
if (bars1.length) {
  const w = Math.max(visualWidth(line1), visualWidth(line2));
  line1 += ' '.repeat(w - visualWidth(line1)) + SEP + bars1.join(SEP);
  line2 += ' '.repeat(w - visualWidth(line2)) + SEP + bars2.join(SEP);
}
const cols = parseInt(process.env.COLUMNS, 10);
const ruleW = cols > 0 ? cols : Math.max(visualWidth(line1), visualWidth(line2));
process.stdout.write(`${line1}\n${line2}\n${rule(ruleW, stats)}\n`);
