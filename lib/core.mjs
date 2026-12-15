// moker-hud 共用模块：颜色、进度条、模型名、git、宽度计算、会话记录统计。
// Claude Code 版（claude/moker-claude-hud.mjs）从这里引用；状态栏脚本是指向仓库的链接，
// Node 按真实路径解析 import，所以链接过去之后仍然能找到这个文件。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readConfig, useFont } from './terminal.mjs';

// 当前时间（毫秒）。测试时用 MOKER_HUD_NOW 固定，让输出可以重复
export const now = () => (process.env.MOKER_HUD_NOW ? Number(process.env.MOKER_HUD_NOW) : Date.now());

export const R = '\x1b[0m', BOLD = '\x1b[1m';
export const fg = (r, g, b) => `\x1b[38;2;${r};${g};${b}m`;
export const bg = (r, g, b) => `\x1b[48;2;${r};${g};${b}m`;

export const C_SEP = fg(71, 85, 105), C_DIM = fg(110, 125, 145);
export const C_MODEL_TEXT = fg(241, 245, 249), C_DIRTY = fg(251, 191, 36), C_AHEAD = fg(74, 222, 128), C_BEHIND = fg(251, 146, 60);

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
// 条长分两档，放得下哪一档就用哪一档。条长 ÷ 条高取黄金比例的整数次幂，这样条不会显得又细又长：
//   小档 13 / 15 / 14 格，约 φ⁴ 比 1；中档 20 / 20 / 21 格，约 φ⁵ 比 1。
// 时间线的分段必须落在格子的边界上，所以 5H 的宽度是 5 的倍数、7D 是 7 的倍数。
// gap 是单位之间的间隔，取条长的 0.382 倍。终端再宽也不会用比中档更长的条，多出来的宽度留在右边。
export const BAR_TIERS = [
  { gap: 8, bars: { ctx: { ...BARS.ctx, w: 20 }, h5: { ...BARS.h5, w: 20, seg: 4 }, d7: { ...BARS.d7, w: 21, seg: 3 } } },
  { gap: 5, bars: BARS },
];

// 用不用自带字体里的字符，按这一次所在的终端决定（见 lib/terminal.mjs）：安装时配置过的终端才用，其余用标准字符
export { FONT_DIRS } from './terminal.mjs';
export const HAS_FONT = useFont();
export const G_TIME = 0xe110; // +0 = 整格线身，+n = 右起 n/8 宽的端点
// 标签徽章：整格高的实心色块，字母竖排镂空，紧贴在条的左端。只有装了字体才显示。
// “矮”字形（U+E120 起，见 font/build_font.py）：比字符格上下各矮 1/12，相邻两行的色块之间因此有一条缝。
// 装了字体时，内容块的图标块用它来画，文字后面不再有深色底（底色只能是整格高，会让上下两行粘在一起）。
const SHORT = 0xe120;
const short = (i) => String.fromCodePoint(SHORT + i);
// 第一行的条、徽章、缓存方块都是整格高（U+E118 起的徽章字形）：用量条末端那一格要同时显示已用的颜色和背景色，
// 只有“字符色 + 整格高的底色”能做到，矮色块做不到（会露出一条终端底色的黑缝），所以整行统一用整格高。
export const BADGE = { ctx: ['\ue118', [148, 163, 184]], h5: ['\ue119', [192, 132, 252]], d7: ['\ue11a', [251, 191, 36]] };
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
// 最近的速度要靠用量的历史来算，历史记在状态文件里；额度是账号级的，所以同一份额度的所有会话共用一份历史。
// 不同的额度（Claude 的、ChatGPT 的、Grok 的……）各记各的：scope 说明这是哪一份额度，每个 scope 一个文件。
// resetAt 是这个窗口的重置时刻（毫秒）：时刻变了就是换了一个窗口，旧历史作废；宿主不给绝对时刻时，靠“用量变小了”来判断。
// 历史还不够长时，退回用整个窗口到目前为止的平均速度。
const TACH = {
  h5: { lookback: 600, minSpan: 120 },
  d7: { lookback: 7200, minSpan: 1200 },
};
const RESET_SLACK_MS = 10 * 60e3; // 同一个窗口的重置时刻，两次报告之间可能差几秒；差到这么多就是另一个窗口了
export const usageHistoryFile = (scope = 'default') => path.join(stateDir(), `usage-${String(scope).replace(/[^\w.-]/g, '_').slice(0, 120)}.json`);
// 重置时刻换算成毫秒：宿主给的可能是秒、毫秒或 ISO 字符串。没有绝对时刻时返回 null
export function resetAtMs(resetsAt) {
  if (typeof resetsAt === 'number' && Number.isFinite(resetsAt) && resetsAt > 0) return resetsAt > 1e12 ? resetsAt : resetsAt * 1000;
  if (typeof resetsAt === 'string' && resetsAt) { const ms = Date.parse(resetsAt); return Number.isFinite(ms) ? ms : null; }
  return null;
}
export function burnSpeed(key, usedPct, remTimePct, windowSec, { scope = 'default', resetAt = null } = {}) {
  if (!Number.isFinite(usedPct) || remTimePct == null) return 0;
  const t = now() / 1000, { lookback, minSpan } = TACH[key];
  const file = usageHistoryFile(scope);
  const all = readJSON(file) || {}, rec = all[key] && typeof all[key] === 'object' && !Array.isArray(all[key]) ? all[key] : {};
  let hist = Array.isArray(rec.hist) ? rec.hist.filter((x) => Array.isArray(x) && t - x[0] <= lookback * 1.5 && x[0] <= t) : [];
  const moved = resetAt != null && rec.reset != null && Math.abs(rec.reset - resetAt) > RESET_SLACK_MS;
  if (moved || (hist.length && usedPct < hist[hist.length - 1][1])) hist = []; // 重置时刻变了，或者用量变小了：已经是另一个窗口，旧历史作废
  const last = hist[hist.length - 1];
  if (!last || t - last[0] >= 20 || last[1] !== usedPct || moved) {
    hist.push([t, usedPct]);
    writeJSON(file, { ...all, [key]: { reset: resetAt ?? rec.reset ?? null, hist } });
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

// 重置剩余时间：优先 reset_in_seconds（agy），其次 Unix 时间戳（秒/毫秒）或 ISO 字符串
export function getRemainingTimePct(resetsAt, windowSec, sec) {
  if (typeof sec === 'number' && Number.isFinite(sec)) {
    if (sec <= 0 || windowSec <= 0) return null;
    return (Math.min(windowSec, sec) / windowSec) * 100;
  }
  let ms = NaN;
  if (typeof resetsAt === 'number' && Number.isFinite(resetsAt)) {
    ms = (resetsAt > 1e12 ? resetsAt : resetsAt * 1000) - now();
  } else if (typeof resetsAt === 'string' && resetsAt) {
    ms = Date.parse(resetsAt) - now();
  }
  if (!Number.isFinite(ms) || ms <= 0 || windowSec <= 0) return null;
  return (Math.min(windowSec, ms / 1000) / windowSec) * 100;
}

// 彩蛋：可以换上的另一套图标，按厂商列出。默认不用；用 `node tools/setup.mjs logo gemini nailong` 打开，记在本机的配置里。
// 只在用自带字体画的时候生效（图标是字体里的字形）。MOKER_HUD_LOGOS（形如 "gemini=nailong"，空串表示都不换）优先于配置，测试用它
export const ALT_LOGOS = {
  gemini: { nailong: { glyph: '\ue14f\ue150\ue151', rgb: [245, 200, 80] } },
};
let savedLogos;
function altLogo(vendor) {
  const env = process.env.MOKER_HUD_LOGOS;
  const chosen = env != null
    ? Object.fromEntries(env.split(',').map((x) => x.trim().split('=')).filter((x) => x.length === 2))
    : (savedLogos ??= readConfig()?.logos ?? {});
  return ALT_LOGOS[vendor]?.[chosen?.[vendor]] ?? null;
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
  const isGrok = !isClaude && !isOpenAI && /grok/.test(lower);
  // DeepSeek / MiniMax 是具体品牌，必须排在 Gemini 的通用词（pro / flash / ultra / nano 等）之前：
  // "deepseek-v4-pro" 里的 "pro"、"-flash" 里的 "flash" 会被通用词误认成 Gemini。
  const isDeepSeek = !isClaude && !isOpenAI && !isGrok && /deepseek|deep-seek/.test(lower);
  const isMiniMax = !isClaude && !isOpenAI && !isGrok && !isDeepSeek && /minimax/.test(lower);
  const isGemini = !isClaude && !isOpenAI && !isGrok && !isDeepSeek && !isMiniMax && /gemini|\b(?:argon|carbon|neon|hydrogen)\b|flash|\bpro\b|\bultra\b|\bnano\b/.test(lower);
  // 国产模型按人民币计费：deepseek / minimax 已经判过，其余按品牌词识别
  const isDomestic = isDeepSeek || isMiniMax || /moonshot|kimi|qwen|tongyi|glm|zhipu|doubao|baidu|ernie|wenxin|hunyuan|xiaomi|spark/.test(lower);

  let logoChar = '✦', logoRGB = [129, 140, 248];
  if (isClaude) { logoChar = '✳'; logoRGB = [251, 146, 60]; } else if (isOpenAI) { logoChar = '❂'; logoRGB = [52, 211, 153]; }
  else if (isGrok) { logoChar = '◐'; logoRGB = [226, 232, 240]; } // Grok 的 logo 是黑白的，深色终端上用白
  else if (isGemini) logoRGB = [66, 133, 244]; // Gemini 的品牌蓝
  // MiniMax 的 logo 是从粉到橙的横向渐变，画不成渐变，取它的平均色 #F4415C；没装字体时用 ≈（Menlo、SF Mono、Courier New 都有）
  else if (isMiniMax) { logoChar = '≈'; logoRGB = [244, 65, 92]; }
  // DeepSeek 是鲸鱼，没有贴切的单宽符号，和 Gemini 一样只改颜色（官方品牌蓝 #4D6BFE）
  else if (isDeepSeek) logoRGB = [77, 107, 254];
  // 真正的 Claude / Gemini / OpenAI / Grok / MiniMax logo：字体里切成 3 片的字形
  // （Claude U+E11C–E11E，Gemini U+E146–E148，OpenAI U+E149–E14B，Grok U+E14C–E14E，MiniMax U+E152–E154），
  // 只有装了字体才用；其他厂商还是用符号
  let logoGlyph = HAS_FONT ? (isClaude ? '\ue11c\ue11d\ue11e' : isGemini ? '\ue146\ue147\ue148' : isOpenAI ? '\ue149\ue14a\ue14b' : isGrok ? '\ue14c\ue14d\ue14e' : isMiniMax ? '\ue152\ue153\ue154' : isDeepSeek ? '\ue155\ue156\ue157' : '') : '';
  // 彩蛋：用户给这一家换了图标
  const alt = HAS_FONT ? altLogo(isClaude ? 'claude' : isGemini ? 'gemini' : isOpenAI ? 'openai' : isGrok ? 'grok' : '') : null;
  if (alt) { logoGlyph = alt.glyph; logoRGB = alt.rgb; }

  // 名称 = 系列名 + 版本号（如 "Fable 5.2"、"3 Pro"），去掉厂商名和括号里的附注；两者的先后顺序跟原文一致
  const tokens = rawModel
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\b(google|anthropic|openai|xai|gemini|claude|gpt|grok|minimax|deepseek)\b/gi, '')
    .replace(/[-_]+/g, ' ')
    .trim().split(/\s+/).filter(Boolean);
  // 版本号：纯数字（≤3 位，排除日期后缀），或带 V 前缀的代际号（V4 / V4.1，DeepSeek 等厂商的写法）
  const isNum = (t) => /^\d{1,3}(\.\d+)*$/.test(t);
  const isVer = (t) => isNum(t) || /^v\d{1,3}(\.\d+)*$/i.test(t);
  const numIdx = tokens.findIndex(isVer);
  const wordIdx = tokens.findIndex((t) => /^[a-z]/i.test(t) && !isVer(t));
  let version = '';
  if (numIdx >= 0) {
    version = tokens[numIdx].replace(/^v/i, 'V'); // v4 → V4
    // 模型 id 里的版本号是用连字符分开的（fable-5-2）：把紧跟着的一位数字接上
    if (!version.includes('.') && isNum(tokens[numIdx + 1] || '') && !tokens[numIdx + 1].includes('.')) version += `.${tokens[numIdx + 1]}`;
  }
  let word = wordIdx >= 0 ? tokens[wordIdx] : '';
  if (!word) {
    const m = rawModel.match(/(Argon|Carbon|Neon|Hydrogen|Fable|Mythos|Opus|Sonnet|Haiku|Flash|Pro|Ultra|Nano)/i);
    word = m ? m[1] : (version ? '' : 'Model');
  }
  word = word && word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  const shortName = (numIdx >= 0 && wordIdx >= 0 && numIdx < wordIdx ? [version, word] : [word, version]).filter(Boolean).join(' ');
  return { logoChar, logoRGB, logoGlyph, shortName, effortShort, effortStyle, isGemini, isDomestic };
}

// Claude Code 不在 stdin 里提供 git 信息，自己查（两次调用，带超时，失败则静默）。
// Claude 工作时状态栏刷新很频繁，所以结果缓存 5 秒：分支和改动标记最多晚 5 秒更新。
const GIT_TTL_MS = 5000;
// 一次查询最多花这么久。宿主会给状态栏命令限时（agy 是 5 秒，超时直接杀掉，来不及写缓存），所以这里自己先停：
// 时间用完之后的 git 调用一律跳过，已经查到的照常返回并写进缓存，没查到的部分下次再补。
const GIT_BUDGET_MS = 1500;
// 查询本身很慢的仓库（很大，或者 worktree 很多），缓存留得久一些：查一次花了多久，就至少留它的 10 倍，最多一分钟
const gitTtl = (ms) => Math.min(60000, Math.max(GIT_TTL_MS, (ms || 0) * 10));
export function getGit(dir) {
  if (!dir) return null;
  const cacheFile = path.join(stateDir(), `git-${Buffer.from(String(dir)).toString('hex').slice(-120)}.json`);
  const hit = readJSON(cacheFile);
  if (hit && hit.dir === dir && Math.abs(Date.now() - hit.at) < gitTtl(hit.ms)) return hit.info;
  const started = Date.now();
  const info = queryGit(dir, started + GIT_BUDGET_MS);
  writeJSON(cacheFile, { dir, at: Date.now(), ms: Date.now() - started, info });
  return info;
}
// 在 dir 里运行 git。deadline（毫秒时刻）过了就不再运行，直接抛出；没过的话，这一条最多跑到 deadline 为止
const gitRunner = (dir, deadline) => (args) => {
  const left = deadline - Date.now();
  if (left <= 0) throw new Error('git budget used up');
  return execFileSync('git', ['-C', dir, ...args], {
    encoding: 'utf8', timeout: Math.min(800, left), stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  });
};
export function queryGit(dir, deadline = Date.now() + GIT_BUDGET_MS) {
  const run = gitRunner(dir, deadline);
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
    // 从当前分支派出去的 worktree：{ branch, worktree, dirty, ahead, behind, at }，at 是最近一次提交的时间（秒）。
    // 只有会显示出来的前几个查了 dirty / ahead / behind，其余的只用来数个数
    children: [],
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
  try { branchChain(run, top, info, hasUpstream, deadline); } catch {}
  return info;
}

// 推断分支之间的上下层关系。git 不记录“这个分支是从谁分出来的”，所以只能推断，而且只在“正在用的分支”
// （在某个 worktree 里被检出、目录还在的分支）里找，备份分支之类的不会被误认成上一层：
//   1. worktree 的目录在另一个 worktree 的目录里面（比如 项目/.claude/worktrees/x）：外面那个的分支就是上一层；
//   2. 否则，主目录的分支和有远端的分支是长期分支，没有上一层；
//   3. 再否则，在长期分支里取最接近的那个：分叉之后新增提交最少的，一样多时优先主目录的分支。
// 由此得到两样东西：当前分支往上的一条链；从当前分支派出去的 worktree（上一层是当前分支的那些）。
// 没有远端的分支，ahead / behind 是相对上一层算的：多了几个提交、上一层在分叉之后又前进了几个提交。
function branchChain(run, top, info, hasUpstream, deadline) {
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
  // 所有本地分支有没有远端、最近一次提交的时间，一条命令问完（worktree 多的时候，一个个问要跑几十上百次 git）
  const meta = new Map();
  try {
    for (const line of run(['for-each-ref', '--format=%(refname:short)%09%(upstream:short)%09%(committerdate:unix)', 'refs/heads']).split('\n')) {
      const [name, up, at] = line.split('\t');
      if (name) meta.set(name, { up: !!up, at: Number(at) || 0 });
    }
  } catch {}
  const upstream = (t) => (t === here ? hasUpstream : !!meta.get(t.branch)?.up);
  const count = (a, b) => { try { return Number(run(['rev-list', '--count', `${a}..${b}`]).trim()); } catch { return NaN; } };
  const inside = (child, parent) => child.path.startsWith(parent.path + path.sep);
  const isRoot = (t) => t === trees[0] || upstream(t);
  const roots = live.filter(isRoot);
  const parentOf = (t) => {
    if (t.parent !== undefined) return t.parent;
    let parent = live.filter((x) => x !== t && inside(t, x)).sort((a, b) => b.path.length - a.path.length)[0];
    if (!parent && !isRoot(t)) {
      const candidates = roots.filter((x) => x !== t);
      // 只有一个长期分支：上一层只能是它，不用再去数提交
      parent = candidates.length === 1 ? candidates[0] : candidates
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

  // 从当前分支派出去的 worktree。上一层要么是包着它的那个 worktree，要么是某个长期分支，
  // 所以当前分支不是长期分支时，只有目录在当前目录里面的才可能是它派出去的，其余的不用算
  const hereIsRoot = isRoot(here);
  const kids = live.filter((t) => t !== here && (hereIsRoot || inside(t, here)) && parentOf(t) === here)
    .sort((a, b) => a.branch.localeCompare(b.branch));
  // 状态栏最多显示 MAX_CHILDREN 行（更多时最后一行是“还有 N 个”）：只给会显示出来的那几个查改动和提交数
  const shown = kids.length > MAX_CHILDREN ? MAX_CHILDREN - 1 : MAX_CHILDREN;
  kids.forEach((t, i) => {
    const child = { branch: t.branch, worktree: path.basename(t.path), dirty: 0, ahead: 0, behind: 0, at: meta.get(t.branch)?.at || 0 };
    if (i < shown) {
      const git = gitRunner(t.path, deadline);
      try { child.dirty = git(['status', '--porcelain', '--untracked-files=normal']).split('\n').filter(Boolean).length; } catch {}
      try {
        const [behind, ahead] = git(['rev-list', '--left-right', '--count', `${here.branch}...${t.branch}`]).trim().split(/\s+/).map(Number);
        child.ahead = ahead || 0;
        child.behind = behind || 0;
      } catch {}
    }
    info.children.push(child);
  });
}

// 界面语言：状态栏里只有“多久以前”和“还有 N 个”这两处是文字，按系统语言显示中文或英文。
//   1. MOKER_HUD_LANG=zh / en 直接指定；
//   2. 否则看 LC_ALL、LC_MESSAGES、LANG，以 zh 开头就是中文；
//   3. macOS 上终端的 LANG 经常是 en_US，哪怕系统界面是中文，所以再看一眼系统的首选语言（结果缓存一天）；
//   4. 都不是就用英文。
let zhCache;
export function isZh() {
  if (zhCache !== undefined) return zhCache;
  const forced = (process.env.MOKER_HUD_LANG || '').toLowerCase();
  if (forced) return (zhCache = forced.startsWith('zh'));
  const posix = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '';
  if (/^zh/i.test(posix)) return (zhCache = true);
  if (process.platform !== 'darwin') return (zhCache = false);
  const file = path.join(stateDir(), 'lang.json');
  const hit = readJSON(file);
  if (hit && typeof hit.zh === 'boolean' && Math.abs(Date.now() - hit.at) < 86400e3) return (zhCache = hit.zh);
  let zh = false;
  try {
    const out = execFileSync('defaults', ['read', '-g', 'AppleLanguages'], { encoding: 'utf8', timeout: 800, stdio: ['ignore', 'pipe', 'ignore'] });
    zh = /^zh/i.test(out.match(/"?([A-Za-z-]+)"?/)?.[1] ?? ''); // 列表里的第一项是首选语言
  } catch {}
  writeJSON(file, { zh, at: Date.now() });
  return (zhCache = zh);
}

// 多久以前：刚刚 / N 分钟前 / N 小时前 / N 天前；英文是 just now / Nm ago / Nh ago / Nd ago
export function fmtAgo(sec) {
  if (!(sec >= 0)) return '';
  const zh = isZh();
  if (sec < 60) return zh ? '刚刚' : 'just now';
  if (sec < 3600) return zh ? `${Math.floor(sec / 60)} 分钟前` : `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return zh ? `${Math.floor(sec / 3600)} 小时前` : `${Math.floor(sec / 3600)}h ago`;
  return zh ? `${Math.floor(sec / 86400)} 天前` : `${Math.floor(sec / 86400)}d ago`;
}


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
const freshFile = () => ({ offset: 0, done: 0, cost: 0, unpriced: 0, cur: null, startTs: null, prevTs: null, speed: null });

// 官方标价（美元 / 百万 token）：[输入, 输出（含思考）, 缓存读取]。agy 不直接给出花费，按会话记录里每条回复的模型和 token 数自己算。
// 按模型 id 的前缀匹配，思考强度的后缀（-medium / -high / -xhigh）不影响单价。
// 来源：https://aistudio.google.com/docs/pricing 和 https://platform.claude.com/docs/en/about-claude/pricing ，2026-11-30 查。
//   · Argon 和 Carbon 用的是 2026-12-01 起的新价（之前是一半）；
//   · 3.8 Flash 用的是现价，2027-01-01 起翻倍，到时候要改；
//   · gemini-4-hydrogen-tiered 在定价页上没有单独的条目，按 Hydrogen 算。
// 不含缓存的存储费和联网搜索的费用（记录里没有这些数据）。表里没有的模型不计价，花费后面会带一个 + 号。
const PRICES = [
  ['gemini-4-argon', 4, 20, 0.2],
  ['gemini-4-carbon', 4, 20, 0.2],
  ['gemini-4-neon', 3, 15, 0.15],
  ['gemini-4-hydrogen', 1.5, 7.5, 0.075],
  ['gemini-3.8-flash', 0.75, 3.75, 0.075],
  ['claude-opus-5-5', 4, 20, 0.2],
];
// 一条 agy 回复的花费（美元）；模型不在价格表里时返回 null
export function agyCost(o) {
  const price = PRICES.find(([id]) => String(o.model ?? '').toLowerCase().startsWith(id));
  if (!price) return null;
  const [, input, output, cached] = price;
  return ((o.input_tokens || 0) * input + (o.output_tokens || 0) * output + (o.cache_read_tokens || 0) * cached) / 1e6;
}

// 读一个记录文件新增的部分，更新它的进度 st。返回 true 表示有变化
function scanTranscript(file, st, sidechain) {
  let size, mtimeMs;
  try { ({ size, mtimeMs } = fs.statSync(file)); } catch { return false; }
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
    const ts = Date.parse(line.match(/"(?:timestamp|created_at)":"([^"]+)"/)?.[1] ?? '');
    // agy 的 created_at 是当前步骤开始的时间：紧跟着的下一步（工具调用，source 仍为 MODEL）开始时，上一步才真正生成完
    if (st.cur?.pendingOut >= 50 && line.includes('"source":"MODEL"') && Number.isFinite(ts) && ts > st.cur.ts) {
      const sec = (ts - st.cur.ts) / 1000;
      if (sec >= 1) st.speed = st.cur.pendingOut / sec;
      st.cur.pendingOut = 0;
    } else if (st.cur?.pendingOut && !line.includes('"source":"MODEL"')) {
      st.cur.pendingOut = 0;
    }
    let msg = null;
    if (line.includes('"type":"assistant"') && line.includes('"usage"')) {
      try {
        const o = JSON.parse(line);
        if (o.type === 'assistant' && !!o.isSidechain === sidechain && o.message?.usage && o.message.id) msg = o.message;
      } catch {}
    } else if (line.includes('"source":"MODEL"') && (line.includes('"input_tokens"') || line.includes('"output_tokens"'))) {
      try {
        const o = JSON.parse(line);
        if (o.source === 'MODEL' && (typeof o.input_tokens === 'number' || typeof o.output_tokens === 'number')) {
          msg = { id: `agy-${o.step_index ?? st.offset}`, usage: o, isAgy: true };
        }
      } catch {}
    }
    if (!msg) { if (Number.isFinite(ts)) st.prevTs = ts; continue; }
    if (!st.cur || st.cur.id !== msg.id) { // 新的一条回复：上一条计入总数
      if (st.cur) { st.done += st.cur.tokens; st.cost += st.cur.cost || 0; st.unpriced += st.cur.unpriced || 0; }
      st.cur = { id: msg.id, tokens: 0 };
      st.startTs = st.prevTs; // 这条回复之前最后一行的时间 ≈ 请求发出的时间
    }
    st.cur.tokens = countTokens(msg.usage);
    const out = msg.usage.output_tokens || 0;
    if (msg.isAgy) {
      const usd = agyCost(msg.usage);
      st.cur.cost = usd ?? 0;
      st.cur.unpriced = usd == null ? 1 : 0;
      st.cur.ts = ts;
      st.cur.pendingOut = out;
      st.prevTs = ts;
    } else {
      const sec = (ts - st.startTs) / 1000;
      // 太短的回复算出来的速度没有意义，保留上一次的值
      if (out >= 50 && sec >= 1) st.speed = out / sec;
    }
  }
  // agy 最后一行就是模型回复时（没有后续工具调用），文件写盘的 mtime 就是回复完成的时间
  if (st.cur?.pendingOut >= 50 && Number.isFinite(mtimeMs) && mtimeMs > st.cur.ts) {
    const sec = (mtimeMs - st.cur.ts) / 1000;
    if (sec >= 1 && sec <= 600) st.speed = st.cur.pendingOut / sec;
  }
  st.offset += end + 1;
  return true;
}

// 返回 { total, speed, cost, partial }，读不到记录文件时返回 null。
// cost 是按价格表算出来的花费（只有 agy 的记录才有，其他情况是 null）；partial 表示有回复没能计价，实际不止这些
export function readTranscriptStats(file, sessionId) {
  if (!file || !sessionId) return null;
  try { fs.statSync(file); } catch { return null; }
  const stateFile = path.join(stateDir(), `${String(sessionId).replace(/[^\w.-]/g, '_')}.json`);
  let st = readJSON(stateFile);
  if (!st || st.v !== 3 || st.file !== file) st = { v: 3, file, main: freshFile(), subs: {} };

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
  const isAgy = String(st.main.cur?.id ?? '').startsWith('agy-');
  const unpriced = st.main.unpriced + (st.main.cur?.unpriced || 0);
  return {
    total: sum(st.main) + Object.values(st.subs).reduce((a, f) => a + sum(f), 0), speed: st.main.speed,
    cost: isAgy ? st.main.cost + (st.main.cur?.cost || 0) : null, partial: unpriced > 0,
  };
}

export const fmtTokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : `${n}`);
export const fmtUSD = (x) => `$${x >= 100 ? x.toFixed(0) : x.toFixed(2)}`;
// 国产模型的花费按人民币显示：omp 的花费是美元（cost_usd），按汇率换算。
// 汇率写死默认值，可用 MOKER_HUD_USD_CNY 覆盖。
export const CNY_PER_USD = Number(process.env.MOKER_HUD_USD_CNY) > 0 ? Number(process.env.MOKER_HUD_USD_CNY) : 6.7;
export const fmtCNY = (x) => `¥${x >= 100 ? x.toFixed(0) : x.toFixed(2)}`;

const cut = (text, max) => { const ch = [...text]; return ch.length > max ? `${ch.slice(0, Math.max(1, max - 1)).join('')}…` : text; };
const CHIP_EXTRA = 5; // 一个块除了文字之外占的格数：图标 3 格 + 文字两边各 1 格
const dash = (n) => (n > 0 ? `${C_SEP}${'─'.repeat(n)}${R}` : '');
const RULE_RGB = [71, 85, 105], RULE_END = [22, 28, 40];
const PROJ_RGB = [56, 189, 248];
const MAX_CHILDREN = 4;
const sameName = (branch, wt) => !!wt && (branch === wt || branch.endsWith(`/${wt}`));
const gitState = (g) => [[C_DIRTY, g.dirty ? ` ●${g.dirty}` : ''], [C_AHEAD, g.ahead ? ` ↑${g.ahead}` : ''], [C_BEHIND, g.behind ? ` ↓${g.behind}` : '']];
const stateWidth = (parts) => visualWidth(parts.map((x) => x[1]).join(''));

// 把状态栏的完整内容（模型区块三行 + 空行 + 项目区块）排好返回；Claude Code 版和 agy 版共用
export function renderHud(d) {
  // 能用的宽度：Claude Code 通过 COLUMNS、agy 通过 terminal_width 给出终端列数，状态栏左右各有 2 列留白，
  // 写满列数的话行尾会被截成省略号。留白的列数可以用 MOKER_HUD_MARGIN 调整（默认 4）
  const margin = /^\d+$/.test(process.env.MOKER_HUD_MARGIN ?? '') ? Number(process.env.MOKER_HUD_MARGIN) : 4;
  const rawCols = parseInt(process.env.COLUMNS, 10) || (typeof d.terminal_width === 'number' ? d.terminal_width : NaN);
  // 宿主直接给出能用的宽度（usable_width，omp 版）时就用它，不再减留白
  const cols = typeof d.usable_width === 'number' ? d.usable_width : rawCols - margin;

  // 模型块：图标（装了字体时是真正的 Claude / Gemini / OpenAI / Grok logo）+ 深色底上的名称和思考强度
  const mInfo = parseModelAndVendor(d);
  const modelUnit = chip(mInfo.logoChar, mInfo.logoRGB, [
    [`${C_MODEL_TEXT}${BOLD}`, mInfo.shortName],
    [C_DIM, mInfo.effortShort ? '·' : ''],
    [mInfo.effortStyle, mInfo.effortShort],
  ], mInfo.logoGlyph);

  // 提示缓存的热度方块。它和模型是绑在一起的（换模型缓存就失效），用一根固定长度的短横线连成一个整体
  const cacheSeg = cacheSquare(d.prompt_cache);
  const LINK = `${C_SEP}━━${R}`;

  // 上下文
  const cw = d.context_window || {};
  const size = cw.context_window_size ?? 0;
  let ctxUsedPct = cw.used_percentage ?? (cw.remaining_percentage != null ? 100 - cw.remaining_percentage : null);
  const cu = cw.current_usage || {};
  const usedTokens = cu.input_tokens != null
    ? (cu.input_tokens || 0) + (cu.cache_creation_input_tokens || 0) + (cu.cache_read_input_tokens || 0)
    : cw.total_input_tokens != null ? (cw.total_input_tokens || 0) + (cw.total_output_tokens || 0) : null;
  if (ctxUsedPct == null && usedTokens != null && size > 0) ctxUsedPct = (usedTokens / size) * 100;
  const ctxPct = Number.isFinite(ctxUsedPct) ? ctxUsedPct : 0;

  // 额度条：上面是用量，下面是剩余时间。徽章是转速表：颜色表示现在烧得多快
  const bars = {}; // key -> { used, rem, speed }
  const rl = d.rate_limits;
  if (rl && typeof rl === 'object') {
    for (const [key, v, windowSec] of [['h5', rl.five_hour, 5 * 3600], ['d7', rl.seven_day, 7 * 86400]]) {
      if (!v || typeof v !== 'object') continue;
      const usedPct = v.used_percentage;
      if (typeof usedPct !== 'number' || !Number.isFinite(usedPct)) continue;
      const remTimePct = getRemainingTimePct(v.resets_at, windowSec, v.reset_in_seconds);
      // 重置时间已过：窗口还没重新开始，传入的用量是上个窗口的旧值，按 0 处理；时间条画满
      const expired = remTimePct == null && (v.resets_at != null || v.reset_in_seconds != null);
      // 这是哪一份额度：宿主在这一档上标了就用它的，否则用整条状态栏的，都没有就归到 default
      const speed = expired ? 0 : burnSpeed(key, usedPct, remTimePct, windowSec, { scope: v.scope ?? d.usage_scope ?? 'default', resetAt: resetAtMs(v.resets_at) });
      bars[key] = { used: expired ? 0 : usedPct, rem: remTimePct ?? 100, speed };
    }
  }

  // 会话数据：花费、token 总消耗（含子代理）、输出速度。块的结构和模型块一样，图标用模型图标的颜色压暗一级；
  // 没有数据时显示 —
  // 宿主自己统计好了（session_stats: { total, speed }，omp 版）就直接用，否则从会话记录文件里读
  const ts = d.session_stats ?? readTranscriptStats(d.transcript_path, d.session_id || d.conversation_id);
  // 花费：工具直接给了就用它的（Claude Code）；没给就用按价格表从会话记录里算出来的（agy）
  const given = d.cost?.total_cost_usd ?? d.cost?.total_usd;
  const cost = typeof given === 'number' && Number.isFinite(given) ? given : ts?.cost;
  const costMark = cost !== given && ts?.partial ? '+' : '';
  const statRGB = mInfo.logoRGB.map((v) => Math.round(v * 0.72));
  const C_STAT = fg(226, 232, 240);
  // 国产模型的花费按人民币显示：美元换算成人民币，图标用 ¥（其余模型照旧用 $）
  const costText = typeof cost === 'number' && Number.isFinite(cost)
    ? (mInfo.isDomestic ? fmtCNY(cost * CNY_PER_USD) : fmtUSD(cost)).slice(1) + costMark : '—';
  const stats = [
    [mInfo.isDomestic ? '¥' : 'cost', costText],
    ['tokens', ts ? fmtTokens(ts.total) : '—'],
    ['speed', ts?.speed ? `${Math.round(ts.speed)} t/s` : '—'],
  ].map(([icon, text]) => chip(icon, statRGB, [[C_STAT, text]]));
  cleanupState();

  // 第三行：从模型图标垂下来的拐角线向右延伸成一条贯穿全宽的细线，数据块嵌在线上，和第一行上下对应：
  // 花费在模型下面，token 总量在上下文条下面，速度在 5H 下面。最后一段线逐渐变暗，消失在右边缘。
  // 对应的单位收起来了（窄终端）就接在前一块后面；放不下时从后往前去掉数据块。
  // 会话名不显示：工具自己会把它显示在界面上。
  function statsRow(at, width) {
    const need = (list) => 3 + list.reduce((a, b) => a + visualWidth(b), 0) + 2 * (list.length - 1);
    let shown = stats;
    while (shown.length && width > 0 && need(shown) > width) shown = shown.slice(0, -1);
    let row = `${R} ${C_SEP}└─${R}`, x = 3;
    shown.forEach((st, i) => {
      const start = Math.max(i > 0 ? at[i] ?? 0 : 0, x + (i === 0 ? 0 : 2));
      row += dash(start - x) + st;
      x = start + visualWidth(st);
    });
    // 对齐之后超出了宽度（只在很窄时发生）：改成紧挨着排
    if (width > 0 && x > width) { row = `${R} ${C_SEP}└─${R}${shown.join(dash(2))}`; x = need(shown); }
    const tail = Math.max(0, width - x);
    for (let i = 0; i < tail; i++) row += `${fg(...lerpRGB(RULE_RGB, RULE_END, tail > 1 ? i / (tail - 1) : 1))}─`;
    return row + R;
  }

  // 项目区块。第一行是按逻辑从大到小的一条链 项目 ━━ 分支 ━━ 分支 … ━━ worktree（在额外的 worktree 里才有），整行一种颜色。
  //   · 最后一个分支是当前分支：加粗，带 ●N（N 个文件有改动还没提交）、↑N、↓N。
  //   · worktree 名和分支名相同（或者等于分支名最后一段，如 feat/login 和 login）时合成一块，文字只写一遍，
  //     图标块里并排放分支和 worktree 两个图标。
  //   · 不是 git 仓库时只有目录名。放不下时把最长的名称逐个截短，还放不下就从最上层开始省略中间的分支。
  // 后面每行一个从当前分支派出去的 worktree，用树形线挂在当前分支块的下面，最多 4 行；行尾是它最近一次提交距今多久。
  const dir = d.workspace?.current_dir || d.workspace?.project_dir || d.cwd || '';
  function projectRows(width) {
    if (!dir) return [];
    const git = getGit(dir);
    const items = [['dir', git?.project || path.basename(dir) || dir, C_STAT, []]]; // [图标, 文字, 样式, 状态]
    let current = 0; // 当前分支是第几项
    if (git) {
      const chain = git.chain?.length ? git.chain : (git.branch ? [git.branch] : []);
      const merged = sameName(chain.at(-1) || '', git.worktree);
      chain.forEach((name, i) => {
        const last = i === chain.length - 1;
        if (last) current = items.length;
        items.push([last && merged ? 'both' : 'branch', name, last ? `${C_STAT}${BOLD}` : C_STAT, last ? gitState(git) : []]);
      });
      if (git.worktree && !merged) items.push(['worktree', git.worktree, C_STAT, []]);
    }
    const extra = (icon) => (icon === 'both' ? CHIP_EXTRA + 2 : CHIP_EXTRA);
    const len = items.map((x) => [...x[1]].length);
    const total = () => items.reduce((a, x, i) => a + extra(x[0]) + len[i] + stateWidth(x[3]), 0) + 2 * (items.length - 1);
    while (width > 0 && total() > width && Math.max(...len) > 3) len[len.indexOf(Math.max(...len))]--;
    // 名称都截到最短还放不下：从最上层开始省略中间的分支，项目和当前分支始终保留
    while (width > 0 && total() > width && current > 1) { items.splice(1, 1); len.splice(1, 1); current--; }
    const chips = items.map(([icon, text, style, state], i) => chip(icon, PROJ_RGB, [[style, cut(text, len[i])], ...state]));
    const rows = [chips.join(LINK)];

    const kids = git?.children || [];
    if (!kids.length) return rows;
    // 树形线从当前分支块的图标下面垂下来；终端太窄时改成从最左边垂下来
    let anchor = visualWidth(chips.slice(0, current).join(LINK)) + (current ? 2 : 0) + 1;
    if (width > 0 && anchor + 2 + 24 > width) anchor = 1;
    const pad = `${R}${' '.repeat(anchor)}`;
    const shown = kids.slice(0, kids.length > MAX_CHILDREN ? MAX_CHILDREN - 1 : MAX_CHILDREN);
    const more = kids.length - shown.length;
    const nowSec = now() / 1000;
    shown.forEach((k, i) => {
      const tee = `${C_SEP}${i === shown.length - 1 && !more ? '└─' : '├─'}${R}`;
      const merged = sameName(k.branch, k.worktree), state = gitState(k);
      const ago = k.at ? fmtAgo(nowSec - k.at) : '';
      const room = width > 0 ? width - anchor - 2 : Infinity;
      const build = (branchLen, withWt, withAgo) => chip(merged ? 'both' : 'branch', PROJ_RGB, [[C_STAT, cut(k.branch, branchLen)], ...state])
        + (withWt ? LINK + chip('worktree', PROJ_RGB, [[C_STAT, k.worktree]]) : '')
        + (withAgo && ago ? ` ${C_DIM}${ago}${R}` : '');
      // 放不下时依次去掉：多久以前、单独的 worktree 块，最后截短分支名
      let text = build(Infinity, !merged, true);
      if (visualWidth(text) > room) text = build(Infinity, !merged, false);
      if (visualWidth(text) > room) text = build(Infinity, false, false);
      if (visualWidth(text) > room) text = build(Math.max(3, [...k.branch].length - (visualWidth(text) - room)), false, false);
      rows.push(`${pad}${tee}${text}`);
    });
    if (more) rows.push(`${pad}${C_SEP}└─${R} ${C_DIM}${isZh() ? `… 还有 ${more} 个` : `… ${more} more`}${R}`);
    return rows;
  }

  // 第一行：模型━━缓存、上下文、5H、7D 四个单位，从左边排起。
  // 条长分两档（BAR_TIERS），放得下中档就用中档，否则用小档，单位之间的间隔按档固定；
  // 终端比中档需要的更宽时，多出来的宽度留在右边，条不会再变长。
  // 连小档加固定间隔都放不下：间隔缩到最少 2 格，再不行就依次收起 7D、缓存方块、5H。
  // 第二行：左边是连着模型图标的竖线，右边是 5H / 7D 的时间线，各自在自己的用量条正下方。
  // 第三行是数据块（见 statsRow）。
  function compose(o) {
    const head = o.cache && cacheSeg ? `${modelUnit}${LINK}${cacheSeg}` : modelUnit;
    const shown = o.bars.filter((k) => bars[k]);
    const build = (B) => [head, badge('ctx') + usageBar(ctxPct, B.ctx),
      ...shown.map((k) => badge(k, tachColor(bars[k].speed)) + usageBar(bars[k].used, B[k]))];
    let B, units, target;
    for (const tier of BAR_TIERS) {
      B = tier.bars; units = build(B);
      target = units.reduce((a, u) => a + visualWidth(u), 0) + tier.gap * (units.length - 1);
      if (!(cols > 0) || target <= cols) break;
      target = cols; // 这一档放不下。最后一档（小档）也放不下时，在终端宽度内把间隔缩小
    }
    const { line, at, width } = spread(units, target);
    const times = shown.map((k, i) => ({ at: at[2 + i], text: BADGE_PAD + timeBar(bars[k].rem, B[k]) }));
    return { line, width, times, at };
  }
  let layout;
  for (const o of [{ cache: true, bars: ['h5', 'd7'] }, { cache: true, bars: ['h5'] }, { cache: false, bars: ['h5'] }, { cache: false, bars: [] }]) {
    layout = compose(o);
    if (!(cols > 0) || layout.width <= cols) break;
  }

  const full = cols > 0 ? Math.min(layout.width, cols) : layout.width; // 数据行的线画到第一行的右端为止
  // 行首先放一个复位码：Claude Code 会去掉每行开头的空格，那样时间线就会整体左移
  let line2 = `${R} ${C_SEP}│${R}`, x = 2;
  for (const t of layout.times) {
    line2 += ' '.repeat(Math.max(0, t.at - x)) + t.text;
    x = t.at + visualWidth(t.text);
  }
  const line3 = statsRow(layout.at, full);
  const proj = projectRows(cols > 0 ? cols : 0);
  // 模型区块和项目区块之间空一行。空行里放一个不可见的字符（盲文空格），免得整行被当成空行丢掉
  return `${[layout.line, line2, line3, ...(proj.length ? [`${R}\u2800`, ...proj] : [])].join('\n')}\n`;
}
