// moker-hud 共用模块：颜色、进度条、模型名、git、宽度计算、会话记录统计。
// Claude Code 版（claude/moker-claude-hud.mjs）从这里引用；状态栏脚本是指向仓库的链接，
// Node 按真实路径解析 import，所以链接过去之后仍然能找到这个文件。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// 当前时间（毫秒）。测试时用 MOKER_HUD_NOW 固定，让输出可以重复
export const now = () => (process.env.MOKER_HUD_NOW ? Number(process.env.MOKER_HUD_NOW) : Date.now());

export const R = '\x1b[0m', BOLD = '\x1b[1m';
export const fg = (r, g, b) => `\x1b[38;2;${r};${g};${b}m`;
export const bg = (r, g, b) => `\x1b[48;2;${r};${g};${b}m`;

export const C_SEP = fg(71, 85, 105), C_DIM = fg(110, 125, 145), C_LBL = fg(148, 163, 184);
export const C_MODEL_TEXT = fg(241, 245, 249), C_GIT = fg(56, 189, 248), C_DIRTY = fg(251, 191, 36);
export const C_PROJ = fg(203, 213, 225), C_WT = fg(167, 139, 250), C_AHEAD = fg(74, 222, 128), C_BEHIND = fg(251, 146, 60);
export const C_SESSION = fg(244, 114, 182);

export const lerp = (a, b, t) => Math.round(a + (b - a) * t);
export const lerpRGB = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];

export function sampleGradient(stops, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  return lerpRGB(stops[idx], stops[idx + 1], scaled - idx);
}

// 已用越多，颜色越鲜艳
export const USAGE_STOPS = [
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
export const BARS = {
  ctx: { w: 13 },
  h5: { w: 15, seg: 3, colors: [[192, 132, 252], [110, 120, 255]] }, // 电光紫 / 靛蓝
  d7: { w: 14, seg: 2, colors: [[251, 191, 36], [249, 115, 22]] },   // 暖珀金 / 橙
};
export const TRACK = [36, 46, 62]; // 用量条的背景色
export const FONT_DIRS = [['Library', 'Fonts'], ['.local', 'share', 'fonts'], ['.fonts']]; // macOS / Linux
export const HAS_FONT = process.env.MOKER_HUD_FONT === '1' || (process.env.MOKER_HUD_FONT !== '0'
  && FONT_DIRS.some((d) => fs.existsSync(path.join(os.homedir(), ...d, 'MokerHud.ttf'))));
export const G_TIME = 0xe110; // +0 = 整格线身，+n = 右起 n/8 宽的端点
// 标签徽章：整格高的实心色块，字母竖排镂空，紧贴在条的左端。只有装了字体才显示。
export const BADGE = { ctx: ['', [148, 163, 184]], h5: ['', [192, 132, 252]], d7: ['', [251, 191, 36]] };
export const ALERT = [255, 70, 90]; // 超速时的警示红
// alert = 这个窗口超速了：徽章从主题色变成警示红
export const badge = (key, alert = false) => (HAS_FONT ? `${fg(...(alert ? ALERT : BADGE[key][1]))}${BADGE[key][0]}${R}` : '');
export const BADGE_PAD = HAS_FONT ? ' ' : ''; // 第二行时间线前面补一格，和上面的徽章对齐

// 提示缓存的热度：一个 2 格宽、常满的方块（装了字体时前面带 TMP 徽章），只用颜色表示状态。
// 徽章固定是白灰色，和其他徽章一样不变色；变色的只有方块。
// 缓存有效时，下一条消息按一成的价格读上下文；失效后要按全价重写一遍，所以值得盯着。
//   刚回复完是鲜艳的暖橙，随时间逐渐变淡；最后几分钟跳成亮黄，提醒“再不发消息就凉了”；失效后变灰。
//   和进度条一样精确到 1%：缓存寿命每过去 1%，颜色就变一档，100 档各不相同。
// pc 是 Claude Code 传来的 prompt_cache：expires_at 是到期的 Unix 秒，ttl 形如 "1h" / "5m"。没有数据时返回空串。
const CACHE_HOT = [255, 110, 30], CACHE_FADED = [140, 96, 80], CACHE_WARN = [250, 204, 21], CACHE_COLD = [92, 102, 118];
const G_TMP = '\ue11b', C_TMP = [226, 232, 240];
export function cacheState(pc) {
  if (!pc || typeof pc !== 'object' || typeof pc.expires_at !== 'number' || !Number.isFinite(pc.expires_at)) return null;
  const m = /^(\d+(?:\.\d+)?)\s*([hms])$/i.exec(String(pc.ttl ?? ''));
  const ttl = m ? Number(m[1]) * { h: 3600, m: 60, s: 1 }[m[2].toLowerCase()] : 3600;
  const remaining = (pc.expires_at > 1e12 ? pc.expires_at : pc.expires_at * 1000) / 1000 - now() / 1000;
  const warn = Math.min(300, ttl * 0.2); // 提醒时段：最后 5 分钟；缓存只有 5 分钟时是最后 1 分钟
  if (remaining <= 0) return { level: 'cold', rgb: CACHE_COLD };
  if (remaining <= warn) return { level: 'warn', rgb: CACHE_WARN };
  const pct = Math.max(1, Math.min(100, Math.ceil((remaining / ttl) * 100))); // 还剩百分之几的寿命
  return { level: 'hot', pct, rgb: lerpRGB(CACHE_FADED, CACHE_HOT, (pct - 1) / 99) };
}
export function cacheSquare(pc) {
  const st = cacheState(pc);
  return st ? `${HAS_FONT ? `${fg(...C_TMP)}${G_TMP}` : ''}${fg(...st.rgb)}██${R}` : '';
}
export const LEFT = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉']; // 标准字符：左起 n/8 块（全高）
export const clamp8 = (x) => Math.max(0, Math.min(8, x));
export const toEighths = (pct, w) => {
  const p = Math.max(0, Math.min(100, pct));
  return p > 0 ? Math.max(1, Math.round((p * w * 8) / 100)) : 0;
};

// 用量条（上下文 / 5H / 7D）：左起增长，逐格取彩虹色，未用部分是背景色
export function usageBar(usedPct, { w }) {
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
export function timeBar(remPct, { w, seg, colors }) {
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

// 超速判定：已用比例超过了已过时间的比例，也就是按目前的平均速度，额度会在重置之前用完。
// 这和“用量条的右端伸到了时间线的上方”是同一个条件，所以颜色和图形永远一致。
// 窗口刚开始的 5% 时间里不判定，避免用一点点就误报。
// 返回 null（没超速），或 { etaSec }：按目前的平均速度，还要多少秒用完（已经用完时是 0）。
export function paceOf(usedPct, remTimePct, windowSec) {
  if (remTimePct == null || !Number.isFinite(usedPct)) return null;
  const elapsed = 100 - remTimePct;
  if (elapsed < 5 || !(usedPct > elapsed)) return null;
  if (usedPct >= 100) return { etaSec: 0 };
  return { etaSec: ((100 - usedPct) * ((windowSec * elapsed) / 100)) / usedPct };
}

// 时长：45m / 2h10m / 3d4h
export function fmtDuration(sec) {
  const m = Math.max(1, Math.round(sec / 60));
  if (m < 60) return `${m}m`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}h${m % 60 ? `${m % 60}m` : ''}`;
  const h = Math.round(m / 60);
  return `${Math.floor(h / 24)}d${h % 24 ? `${h % 24}h` : ''}`;
}

// Claude Code 的 resets_at 是 Unix 秒级时间戳；同时兼容毫秒与 ISO 字符串
export function getRemainingTimePct(resetsAt, windowSec) {
  let ms = NaN;
  if (typeof resetsAt === 'number' && Number.isFinite(resetsAt)) {
    ms = (resetsAt > 1e12 ? resetsAt : resetsAt * 1000) - now();
  } else if (typeof resetsAt === 'string' && resetsAt) {
    ms = Date.parse(resetsAt) - now();
  }
  if (!Number.isFinite(ms) || ms <= 0 || windowSec <= 0) return null;
  return (Math.min(windowSec, ms / 1000) / windowSec) * 100;
}

export function parseModelAndVendor(d) {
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

// Claude Code 不在 stdin 里提供 git 信息，自己查（两次调用，带超时，失败则静默）。
// Claude 工作时状态栏刷新很频繁，所以结果缓存 5 秒：分支和改动标记最多晚 5 秒更新。
const GIT_TTL_MS = 5000;
export function getGit(dir) {
  if (!dir) return null;
  const cacheFile = path.join(stateDir(), `git-${Buffer.from(String(dir)).toString('hex').slice(-120)}.json`);
  const hit = readJSON(cacheFile);
  if (hit && hit.dir === dir && Math.abs(Date.now() - hit.at) < GIT_TTL_MS) return hit.info;
  const info = queryGit(dir);
  writeJSON(cacheFile, { dir, at: Date.now(), info });
  return info;
}
function queryGit(dir) {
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

export const truncate = (str, max = 24) => {
  const chars = [...str];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : str;
};


// 终端显示宽度（去掉颜色码；中日韩文字和表情算 2 列），用于让上下两行的额度条对齐
export function visualWidth(str) {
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

// 状态文件目录：记录文件的读取进度、git 结果的缓存都放在这里，丢了只是重新算一遍
const stateDir = () => path.join(os.tmpdir(), 'moker-hud');
function readJSON(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }
function writeJSON(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(value));
    fs.renameSync(`${file}.tmp`, file);
  } catch {}
}

// 超过 7 天没更新的状态文件自动删除；每天最多检查一次
export function cleanupState(maxAgeMs = 7 * 86400e3) {
  const dir = stateDir(), marker = path.join(dir, '.cleanup');
  try {
    if (Date.now() - fs.statSync(marker).mtimeMs < 86400e3) return;
  } catch {}
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(marker, '');
    for (const name of fs.readdirSync(dir)) {
      if (name === '.cleanup') continue;
      const file = path.join(dir, name);
      try { if (Date.now() - fs.statSync(file).mtimeMs > maxAgeMs) fs.unlinkSync(file); } catch {}
    }
  } catch {}
}

// 会话的 token 总消耗和最近一次回复的输出速度：Claude Code 不直接提供，从会话记录文件里算。
// 记录文件里每条回复都带用量（同一条回复按内容块拆成多行，用量相同，按回复 id 去重）。
// 只读上次之后新增的部分，进度存在临时目录的状态文件里；状态文件丢了就从头读一遍。
// 总消耗 = 输入 + 输出 + 缓存写入，不算缓存读取（量大但单价只有输入的一成，算进去会误导）。
// 子代理的记录在会话记录旁边的 subagents 文件夹里，格式相同，用量一并计入总数（这样和花费的统计范围一致）；
// 速度只看主会话最近的一条回复。
// 记录文件的格式官方没有承诺，读不懂时这两项不显示。
const TAIL = 64 * 1024 * 1024; // 一次最多读这么多，防止异常的大文件拖慢状态栏
const countTokens = (u) => (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0);
const freshFile = () => ({ offset: 0, done: 0, cur: null, startTs: null, prevTs: null, speed: null });

// 读一个记录文件新增的部分，更新它的进度 st。返回 true 表示有变化
function scanTranscript(file, st, sidechain) {
  let size;
  try { size = fs.statSync(file).size; } catch { return false; }
  if (!(st.offset <= size)) Object.assign(st, freshFile()); // 文件变短了：从头来
  if (st.offset === size) return false;
  const len = Math.min(size - st.offset, TAIL);
  const buf = Buffer.alloc(len);
  let fd;
  try { fd = fs.openSync(file, 'r'); fs.readSync(fd, buf, 0, len, st.offset); } catch { return false; } finally { if (fd != null) fs.closeSync(fd); }
  const end = buf.lastIndexOf(0x0a); // 只处理完整的行
  if (end < 0) return false;

  for (const line of buf.subarray(0, end).toString('utf8').split('\n')) {
    if (!line) continue;
    const ts = Date.parse(line.match(/"timestamp":"([^"]+)"/)?.[1] ?? '');
    let msg = null;
    if (line.includes('"type":"assistant"') && line.includes('"usage"')) {
      try {
        const o = JSON.parse(line);
        if (o.type === 'assistant' && !!o.isSidechain === sidechain && o.message?.usage && o.message.id) msg = o.message;
      } catch {}
    }
    if (!msg) { if (Number.isFinite(ts)) st.prevTs = ts; continue; }
    if (!st.cur || st.cur.id !== msg.id) { // 新的一条回复：上一条计入总数
      if (st.cur) st.done += st.cur.tokens;
      st.cur = { id: msg.id, tokens: 0 };
      st.startTs = st.prevTs; // 这条回复之前最后一行的时间 ≈ 请求发出的时间
    }
    st.cur.tokens = countTokens(msg.usage);
    const out = msg.usage.output_tokens || 0, sec = (ts - st.startTs) / 1000;
    // 太短的回复算出来的速度没有意义，保留上一次的值
    if (out >= 50 && sec >= 1) st.speed = out / sec;
  }
  st.offset += end + 1;
  return true;
}

// 返回 { total, speed }，读不到记录文件时返回 null
export function readTranscriptStats(file, sessionId) {
  if (!file || !sessionId) return null;
  try { fs.statSync(file); } catch { return null; }
  const stateFile = path.join(stateDir(), `${String(sessionId).replace(/[^\w.-]/g, '_')}.json`);
  let st = readJSON(stateFile);
  if (!st || st.v !== 2 || st.file !== file) st = { v: 2, file, main: freshFile(), subs: {} };

  let changed = scanTranscript(file, st.main, false);
  let names = [];
  const subDir = path.join(file.replace(/\.jsonl$/, ''), 'subagents');
  try { names = fs.readdirSync(subDir).filter((n) => n.endsWith('.jsonl')); } catch {}
  for (const name of names) {
    st.subs[name] ??= freshFile();
    if (scanTranscript(path.join(subDir, name), st.subs[name], true)) changed = true;
  }
  if (changed) writeJSON(stateFile, st);

  const sum = (f) => f.done + (f.cur?.tokens || 0);
  return { total: sum(st.main) + Object.values(st.subs).reduce((a, f) => a + sum(f), 0), speed: st.main.speed };
}

export const fmtTokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : `${n}`);
export const fmtUSD = (x) => `$${x >= 100 ? x.toFixed(0) : x.toFixed(2)}`;

// 下横线：占满终端宽度（Claude Code 通过 COLUMNS 给出），沿用用量条的彩虹渐变；三项数据嵌在线里靠左的位置，
// 超速时的“预计多久用完”嵌在靠右的位置
export function rule(width, labels, right = '') {
  const lead = 2;
  const cell = (i, ch) => `${fg(...sampleGradient(USAGE_STOPS, i / Math.max(1, width - 1)))}${ch}${R}`;
  const block = (text) => ({ text: ` ${text} `, w: visualWidth(text) + 4 }); // ▪ 文字 ▪
  // 左边是会话数据，右边是提醒文字（已带颜色）。放不下时提醒文字先让位，然后会话数据逐项减少，最后只画线
  const blocks = [];
  let leftEnd = 0;
  // 会话数据放不下时从后往前去掉（先去速度，再去 token 总消耗，最后去花费）
  for (let n = labels.length; n > 0; n--) {
    const b = block(labels.slice(0, n).map((x) => `${C_PROJ}${x}${R}`).join(` ${C_DIM}·${R} `));
    if (lead + b.w + lead <= width) { blocks.push({ at: lead, ...b }); leftEnd = lead + b.w; break; }
  }
  if (right) {
    const b = block(right);
    if (leftEnd + lead + b.w + lead <= width) blocks.push({ at: width - lead - b.w, ...b });
  }
  let out = '';
  for (let i = 0; i < width; i++) {
    const b = blocks.find((x) => x.at === i);
    if (!b) { out += cell(i, '━'); continue; }
    out += cell(i, '▪') + b.text;
    i += b.w - 1;
    out += cell(i, '▪');
  }
  return out;
}
