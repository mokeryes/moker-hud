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
// 条的宽度随终端变化：each 是每个条能分到的格数。上下文条直接用；时间线的分段必须落在格子的边界上
// （一个格子只能有一种前景色），所以 5H 的宽度取 5 的倍数、7D 取 7 的倍数，都不小于默认宽度
export function stretchBars(each) {
  if (!(each > 0)) return BARS;
  const s5 = Math.max(BARS.h5.seg, Math.floor(each / 5)), s7 = Math.max(BARS.d7.seg, Math.floor(each / 7));
  return {
    ctx: { ...BARS.ctx, w: Math.max(BARS.ctx.w, Math.floor(each)) },
    h5: { ...BARS.h5, w: s5 * 5, seg: s5 },
    d7: { ...BARS.d7, w: s7 * 7, seg: s7 },
  };
}
export const FONT_DIRS = [['Library', 'Fonts'], ['.local', 'share', 'fonts'], ['.fonts']]; // macOS / Linux
export const HAS_FONT = process.env.MOKER_HUD_FONT === '1' || (process.env.MOKER_HUD_FONT !== '0'
  && FONT_DIRS.some((d) => fs.existsSync(path.join(os.homedir(), ...d, 'MokerHud.ttf'))));
export const G_TIME = 0xe110; // +0 = 整格线身，+n = 右起 n/8 宽的端点
// 标签徽章：整格高的实心色块，字母竖排镂空，紧贴在条的左端。只有装了字体才显示。
// “矮”字形（U+E120 起，见 font/build_font.py）：比字符格上下各矮 1/12，相邻两行的色块之间因此有一条缝。
// 装了字体时，色块、条、徽章、图标块都用它来画，文字后面不再有深色底（底色只能是整格高，会让上下两行粘在一起）。
const SHORT = 0xe120;
const short = (i) => String.fromCodePoint(SHORT + i);
const G_SOLID = short(0); // 整格宽的色块；short(n) 是左起 n/8 宽
export const BADGE = { ctx: [short(8), [148, 163, 184]], h5: [short(9), [192, 132, 252]], d7: [short(10), [251, 191, 36]] };
// rgb 给了就用它（5H / 7D 的转速表颜色），否则用徽章自己的主题色
export const badge = (key, rgb) => (HAS_FONT ? `${fg(...(rgb || BADGE[key][1]))}${BADGE[key][0]}${R}` : '');
export const BADGE_PAD = HAS_FONT ? ' ' : ''; // 第二行时间线前面补一格，和上面的徽章对齐

// 内容块：左边一个彩色的图标块，右边是正文。parts 是正文的各段 [样式, 文字]。
//   · 装了字体：图标块是矮字形（色块里镂空出图标），正文直接写在终端背景上；
//   · 没装字体：图标块是整格高的色块，正文在和条身相同的深色底上。每段都要重新带上底色，
//     因为样式结束时的复位会把底色一起清掉。
// icon 是 ICON 里的名称。glyph 给了的话（3 格宽的 logo 字形），图标换成彩色的 logo，宽度不变。
const CHIP_DARK = [15, 23, 42];
export const ICON = {
  cost: ['$', 0], tokens: ['Σ', 1], speed: ['»', 2], dir: ['\uf07b', 3], branch: ['\ue0a0', 4], session: ['\uf02b', 5], worktree: ['⧉', 6],
  both: ['\ue0a0 ⧉', -1], // 分支和 worktree 同名时合成一块，两个图标并排
};
const iconGlyphs = (i) => (i < 0 ? [33, 34, 35, 36, 37] : [12 + i * 3, 13 + i * 3, 14 + i * 3]).map(short).join('');
export function chip(icon, rgb, parts, glyph = '') {
  const [char, index] = ICON[icon] || [icon, null];
  if (HAS_FONT && (glyph || index != null)) {
    const body = parts.filter(([, text]) => text).map(([style, text]) => `${style}${text}${R}`).join('');
    return `${fg(...rgb)}${glyph || iconGlyphs(index)}${R} ${body} `;
  }
  const body = parts.filter(([, text]) => text).map(([style, text]) => `${bg(...TRACK)}${style}${text}${R}`).join('');
  const head = glyph ? `${bg(...TRACK)}${fg(...rgb)}${glyph}${R}` : `${bg(...rgb)}${fg(...CHIP_DARK)} ${char} ${R}`;
  return `${head}${bg(...TRACK)} ${R}${body}${bg(...TRACK)} ${R}`;
}

// 转速表：5H / 7D 的徽章颜色表示“现在烧得多快”，和汽车转速表一样，越快越鲜艳。
// 倍速 = 最近的消耗速度 ÷ 刚好撑到重置的速度：0 是没在用，1 是刚好撑到重置，2 以上是照这样下去只能撑一半时间。
// “最近”：5H 看最近 10 分钟，7D 看最近 2 小时（7D 的额度大，10 分钟里几乎不动）。
// 最近的速度要靠用量的历史来算，历史记在状态文件里；额度是账号级的，所以所有会话共用一份。
// 历史还不够长时，退回用整个窗口到目前为止的平均速度。
const TACH = {
  h5: { lookback: 600, minSpan: 120 },
  d7: { lookback: 7200, minSpan: 1200 },
};
export function burnSpeed(key, usedPct, remTimePct, windowSec) {
  if (!Number.isFinite(usedPct) || remTimePct == null) return 0;
  const t = now() / 1000, { lookback, minSpan } = TACH[key];
  const file = path.join(stateDir(), 'usage-history.json');
  const all = readJSON(file) || {};
  let hist = Array.isArray(all[key]) ? all[key].filter((x) => Array.isArray(x) && t - x[0] <= lookback * 1.5 && x[0] <= t) : [];
  if (hist.length && usedPct < hist[hist.length - 1][1]) hist = []; // 用量变小了：窗口已经重置，旧历史作废
  const last = hist[hist.length - 1];
  if (!last || t - last[0] >= 20 || last[1] !== usedPct) {
    hist.push([t, usedPct]);
    writeJSON(file, { ...all, [key]: hist });
  }

  const remainSec = (windowSec * remTimePct) / 100;
  if (usedPct >= 100) return Infinity;
  if (remainSec <= 0) return 0;
  const sustainable = (100 - usedPct) / remainSec; // 每秒用掉百分之几，正好在重置时用完
  // 起点：时间窗口开始之前最近的一条记录（它的值就是窗口开始时的用量）；没有的话用最早的一条
  const base = hist.filter((x) => t - x[0] >= lookback).pop() ?? hist[0];
  let rate;
  if (base && t - base[0] >= minSpan) rate = (usedPct - base[1]) / (t - base[0]);
  else {
    const elapsedSec = windowSec - remainSec;
    rate = elapsedSec >= windowSec * 0.01 ? usedPct / elapsedSec : 0;
  }
  return Math.max(0, rate / sustainable);
}
// 颜色沿用用量条那一组：暗青 → 绿 → 黄 → 橙 → 红，2 倍速及以上是最红
export const tachColor = (speed) => sampleGradient(USAGE_STOPS, Math.min(1, speed / 2));

// 把几个单位在给定宽度内均匀分布：最左的贴左边，最右的贴右边，中间的空隙相等（至少 minGap 格）。
// 返回这一行，以及每个单位的起始列（下一行要用它来对齐）
export function spread(units, width, minGap = 2) {
  const w = units.map(visualWidth), n = units.length;
  if (n === 1) return { line: units[0], at: [0], width: w[0] };
  const free = Math.max(minGap * (n - 1), (width || 0) - w.reduce((a, b) => a + b, 0));
  const gap = Math.floor(free / (n - 1));
  let extra = free - gap * (n - 1), x = 0, line = '';
  const at = [];
  units.forEach((u, i) => {
    at.push(x);
    line += u;
    x += w[i];
    if (i < n - 1) { const g = gap + (extra-- > 0 ? 1 : 0); line += ' '.repeat(g); x += g; }
  });
  return { line, at, width: x };
}

// 提示缓存的热度：一个 2 格宽、常满的方块（装了字体时前面带 TMP 徽章），只用颜色表示状态。
// 徽章固定是白灰色，和其他徽章一样不变色；变色的只有方块。
// 缓存有效时，下一条消息按一成的价格读上下文；失效后要按全价重写一遍，所以值得盯着。
//   刚回复完是鲜艳的暖橙，随时间逐渐变淡；最后几分钟跳成亮黄，提醒“再不发消息就凉了”；失效后变灰。
//   和进度条一样精确到 1%：缓存寿命每过去 1%，颜色就变一档，100 档各不相同。
// pc 是 Claude Code 传来的 prompt_cache：expires_at 是到期的 Unix 秒，ttl 形如 "1h" / "5m"。没有数据时返回空串。
const CACHE_HOT = [255, 110, 30], CACHE_FADED = [140, 96, 80], CACHE_WARN = [250, 204, 21], CACHE_COLD = [92, 102, 118];
const G_TMP = short(11), C_TMP = [226, 232, 240];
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
  return st ? `${HAS_FONT ? `${fg(...C_TMP)}${G_TMP}` : ''}${fg(...st.rgb)}${HAS_FONT ? G_SOLID + G_SOLID : '██'}${R}` : '';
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
    // 装了字体：条身和背景都是矮色块；末端那一格里没填满的部分露出终端的底色
    if (HAS_FONT) out += f === 0 ? `${fg(...TRACK)}${G_SOLID}` : `${fg(...rgb)}${f === 8 ? G_SOLID : short(f)}`;
    else out += `${bg(...TRACK)}${f === 0 ? ' ' : `${fg(...rgb)}${f === 8 ? '█' : LEFT[f]}`}${R}`;
  }
  return HAS_FONT ? out + R : out;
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

  let logoChar = '✦', logoRGB = [129, 140, 248];
  if (isClaude) { logoChar = '✳'; logoRGB = [251, 146, 60]; } else if (isOpenAI) { logoChar = '❂'; logoRGB = [52, 211, 153]; }
  const logo = `${fg(...logoRGB)}${logoChar}${R}`;
  // 真正的 Claude logo：字体里切成 3 片的字形（U+E11C–E11E），只有装了字体才用；其他厂商还是用符号
  const logoGlyph = isClaude && HAS_FONT ? '\ue11c\ue11d\ue11e' : '';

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
  return { logo, logoChar, logoRGB, logoGlyph, shortName, effortShort, effortStyle };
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
    branch: '', dirty: 0, ahead: 0, behind: 0, // dirty：有改动还没提交的文件数
    chain: [], // 分支链：从最上层的长期分支到当前分支，每一层都是从前一层分出来的
    children: [], // 从当前分支派出去的 worktree：{ branch, worktree, dirty, ahead, behind, at }，at 是最近一次提交的时间（秒）
  };

  let hasUpstream = false;
  try {
    let oid = '';
    for (const line of run(['status', '--porcelain=v2', '--branch', '--untracked-files=normal']).split('\n')) {
      if (!line) continue;
      if (line.startsWith('# branch.head ')) info.branch = line.slice(14).trim();
      else if (line.startsWith('# branch.oid ')) oid = line.slice(13).trim();
      else if (line.startsWith('# branch.upstream ')) hasUpstream = true;
      else if (line.startsWith('# branch.ab ')) {
        const m = line.match(/\+(\d+) -(\d+)/);
        if (m) { info.ahead = +m[1]; info.behind = +m[2]; }
      } else if (!line.startsWith('#')) info.dirty++;
    }
    if (info.branch === '(detached)') info.branch = /^[0-9a-f]{7,}$/.test(oid) ? oid.slice(0, 7) : 'detached';
  } catch {}
  info.chain = info.branch ? [info.branch] : [];
  try { branchChain(run, top, info, hasUpstream); } catch {}
  return info;
}

// 推断分支之间的上下层关系。git 不记录“这个分支是从谁分出来的”，所以只能推断，而且只在“正在用的分支”
// （在某个 worktree 里被检出、目录还在的分支）里找，备份分支之类的不会被误认成上一层：
//   1. worktree 的目录在另一个 worktree 的目录里面（比如 项目/.claude/worktrees/x）：外面那个的分支就是上一层；
//   2. 否则，主目录的分支和有远端的分支是长期分支，没有上一层；
//   3. 再否则，在长期分支里取最接近的那个：分叉之后新增提交最少的，一样多时优先主目录的分支。
// 由此得到两样东西：当前分支往上的一条链；从当前分支派出去的 worktree（上一层是当前分支的那些）。
// 没有远端的分支，ahead / behind 是相对上一层算的：多了几个提交、上一层在分叉之后又前进了几个提交。
function branchChain(run, top, info, hasUpstream) {
  const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const trees = [];
  let cur = null;
  for (const line of run(['worktree', 'list', '--porcelain']).split('\n')) {
    if (line.startsWith('worktree ')) { cur = { path: real(line.slice(9)), branch: '', dead: false }; trees.push(cur); }
    else if (cur && line.startsWith('branch refs/heads/')) cur.branch = line.slice(18).trim();
    else if (cur && line.startsWith('prunable')) cur.dead = true;
  }
  const live = trees.filter((t) => !t.dead && t.branch && fs.existsSync(t.path));
  const here = live.find((t) => t.path === real(top));
  if (!here) return;
  const upstream = (t) => (t.up ??= t === here ? hasUpstream
    : (() => { try { return !!run(['rev-parse', '--abbrev-ref', `${t.branch}@{upstream}`]).trim(); } catch { return false; } })());
  const count = (a, b) => { try { return Number(run(['rev-list', '--count', `${a}..${b}`]).trim()); } catch { return NaN; } };
  const inside = (child, parent) => child.path.startsWith(parent.path + path.sep);
  const isRoot = (t) => t === trees[0] || upstream(t);
  const parentOf = (t) => {
    if (t.parent !== undefined) return t.parent;
    let parent = live.filter((x) => x !== t && inside(t, x)).sort((a, b) => b.path.length - a.path.length)[0];
    if (!parent && !isRoot(t)) {
      parent = live.filter((x) => x !== t && isRoot(x))
        .map((x) => ({ x, n: count(x.branch, t.branch) }))
        .filter((c) => Number.isFinite(c.n))
        .sort((a, b) => a.n - b.n || (b.x === trees[0]) - (a.x === trees[0]))[0]?.x;
    }
    return (t.parent = parent || null);
  };

  const up = parentOf(here);
  if (up && !hasUpstream) {
    const a = count(up.branch, here.branch), b = count(here.branch, up.branch);
    if (Number.isFinite(a) && Number.isFinite(b)) { info.ahead = a; info.behind = b; }
  }
  const seen = new Set([here]);
  for (let node = up; node && !seen.has(node) && info.chain.length < 5; node = parentOf(node)) {
    info.chain.unshift(node.branch);
    seen.add(node);
  }

  for (const t of live) {
    if (t === here || parentOf(t) !== here) continue;
    const child = { branch: t.branch, worktree: path.basename(t.path), dirty: 0, ahead: 0, behind: 0, at: 0 };
    try {
      const git = (args) => execFileSync('git', ['-C', t.path, ...args], {
        encoding: 'utf8', timeout: 800, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      });
      child.dirty = git(['status', '--porcelain', '--untracked-files=normal']).split('\n').filter(Boolean).length;
      const [behind, ahead] = git(['rev-list', '--left-right', '--count', `${here.branch}...${t.branch}`]).trim().split(/\s+/).map(Number);
      child.ahead = ahead || 0;
      child.behind = behind || 0;
      child.at = Number(git(['log', '-1', '--format=%ct']).trim()) || 0;
    } catch {}
    info.children.push(child);
  }
  info.children.sort((a, b) => a.branch.localeCompare(b.branch));
}

// 多久以前：刚刚 / N 分钟前 / N 小时前 / N 天前
export function fmtAgo(sec) {
  if (!(sec >= 0)) return '';
  if (sec < 60) return '刚刚';
  if (sec < 3600) return `${Math.floor(sec / 60)} 分钟前`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} 小时前`;
  return `${Math.floor(sec / 86400)} 天前`;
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
