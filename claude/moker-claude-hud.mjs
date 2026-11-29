#!/usr/bin/env node
// moker-claude-hud —— Claude Code 版极简双轨彩虹进度条 statusline
import fs from 'node:fs';
import path from 'node:path';
import {
  BADGE_PAD, BOLD, C_AHEAD, C_BEHIND, C_DIM, C_DIRTY, C_MODEL_TEXT, C_SEP, R,
  badge, burnSpeed, cacheSquare, chip, cleanupState, fg, fmtTokens, fmtUSD, getGit, getRemainingTimePct, lerpRGB,
  parseModelAndVendor, readTranscriptStats, spread, stretchBars, tachColor, timeBar, usageBar, visualWidth,
} from '../lib/core.mjs';

let raw = '';
try { raw = fs.readFileSync(0, 'utf8'); } catch { process.exit(0); }
if (!raw.trim()) process.exit(0);

let d;
try { d = JSON.parse(raw); } catch { process.exit(0); }

// 能用的宽度：Claude Code 每次刷新都会通过 COLUMNS 给出终端列数，但状态栏左右各有 2 列留白，
// 写满 COLUMNS 的话行尾会被截成省略号。留白的列数可以用 MOKER_HUD_MARGIN 调整（默认 4）
const margin = /^\d+$/.test(process.env.MOKER_HUD_MARGIN ?? '') ? Number(process.env.MOKER_HUD_MARGIN) : 4;
const cols = parseInt(process.env.COLUMNS, 10) - margin;

// 模型块：图标（装了字体时是真正的 Claude logo）+ 深色底上的名称和思考强度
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
  : null;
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
    const remTimePct = getRemainingTimePct(v.resets_at, windowSec);
    // 重置时间已过：窗口还没重新开始，传入的用量是上个窗口的旧值，按 0 处理；时间条画满
    const expired = remTimePct == null && v.resets_at != null;
    const speed = expired ? 0 : burnSpeed(key, usedPct, remTimePct, windowSec);
    bars[key] = { used: expired ? 0 : usedPct, rem: remTimePct ?? 100, speed };
  }
}

// 会话数据：花费、token 总消耗（含子代理）、输出速度。块的结构和模型块一样，图标用模型图标的颜色压暗一级；
// 没有数据时显示 —，块的位置不变
const cost = d.cost?.total_cost_usd;
const ts = readTranscriptStats(d.transcript_path, d.session_id);
const statRGB = mInfo.logoRGB.map((v) => Math.round(v * 0.72));
const C_STAT = fg(226, 232, 240);
const stats = [
  ['$', typeof cost === 'number' && Number.isFinite(cost) ? fmtUSD(cost).slice(1) : '—'],
  ['Σ', ts ? fmtTokens(ts.total) : '—'],
  ['»', ts?.speed ? `${Math.round(ts.speed)} t/s` : '—'],
].map(([icon, text]) => chip(icon, statRGB, [[C_STAT, text]]));
cleanupState();

// 会话名：接在速度后面，是第三行的第四个块
const sessionName = typeof d.session_name === 'string' ? d.session_name.trim() : '';
const sessionChip = (text) => chip('\uf02b', statRGB, [[C_STAT, text]]);
const cut = (text, max) => { const ch = [...text]; return ch.length > max ? `${ch.slice(0, Math.max(1, max - 1)).join('')}…` : text; };
const CHIP_EXTRA = 5; // 一个块除了文字之外占的格数：图标 3 格 + 文字两边各 1 格

// 第三行：从模型图标垂下来的拐角线向右延伸成一条贯穿全宽的细线，数据块嵌在线上。
//   · 会话名短（或没有）：各个块分别落在第一行各个单位的正下方，最后一段线逐渐变暗，消失在右边缘；
//   · 会话名长，放不进 7D 下面那一格：四个块之间的线一样长，会话块贴着右边缘，放不下就把会话名截短；
//   · 终端太窄：先去掉会话名，再从后往前去掉数据块。
const RULE_RGB = [71, 85, 105], RULE_END = [22, 28, 40];
const dash = (n) => (n > 0 ? `${C_SEP}${'─'.repeat(n)}${R}` : '');
function statsRow(at, width) {
  const head = `${R} ${C_SEP}└─${R}`;
  const fixed = 3 + stats.reduce((a, b) => a + visualWidth(b), 0);
  let session = sessionName ? sessionChip(sessionName) : '';
  if (session && width > 0 && !(at.length >= 4 && at[3] + visualWidth(session) <= width)) {
    const room = width - fixed - 2 * 3 - CHIP_EXTRA; // 会话名最多能占的格数
    if (room >= 4) {
      session = sessionChip(cut(sessionName, room));
      const free = width - fixed - visualWidth(session), gap = Math.floor(free / 3), extra = free - gap * 3;
      return head + [...stats, session].map((st, i) => (i ? dash(gap + (i <= extra ? 1 : 0)) : '') + st).join('');
    }
    session = '';
  }
  let shown = stats;
  const need = (list) => 3 + list.reduce((a, b) => a + visualWidth(b), 0) + 2 * (list.length - 1);
  while (shown.length && width > 0 && need(shown) > width) shown = shown.slice(0, -1);
  let row = head, x = 3;
  [...shown, ...(session ? [session] : [])].forEach((st, i) => {
    // 数据块只对齐到最后一个单位之前（最后一个单位贴着右边缘，下面放不下），会话块对齐到最后一个单位；对不齐时至少隔 2 格线
    const col = i > 0 && (i < at.length - 1 || st === session) ? at[i] ?? 0 : 0;
    const start = Math.max(col, x + (i === 0 ? 0 : 2));
    row += dash(start - x) + st;
    x = start + visualWidth(st);
  });
  const tail = Math.max(0, width - x);
  for (let i = 0; i < tail; i++) row += `${fg(...lerpRGB(RULE_RGB, RULE_END, tail > 1 ? i / (tail - 1) : 1))}─`;
  return row + R;
}

// 项目行：按逻辑从大到小的一条链 项目 ━━ 分支 ━━ 分支 … ━━ worktree（在额外的 worktree 里才有），整行一种颜色。
// 最后一个分支是当前分支：加粗，带未提交改动的圆点和领先 / 落后的提交数。不是 git 仓库时只有目录名。
// 放不下时把最长的名称逐个截短。
const PROJ_RGB = [56, 189, 248];
const dir = d.workspace?.current_dir || d.cwd || '';
function projectRow(width) {
  if (!dir) return '';
  const git = getGit(dir);
  const items = [['\uf07b', git?.project || path.basename(dir) || dir, C_STAT, []]];
  if (git) {
    const chain = git.chain?.length ? git.chain : (git.branch ? [git.branch] : []);
    const state = [[C_DIRTY, git.dirty ? ' ●' : ''], [C_AHEAD, git.ahead ? ` ↑${git.ahead}` : ''], [C_BEHIND, git.behind ? ` ↓${git.behind}` : '']];
    chain.forEach((name, i) => {
      const last = i === chain.length - 1;
      items.push(['\ue0a0', name, last ? `${C_STAT}${BOLD}` : C_STAT, last ? state : []]);
    });
    if (git.worktree) items.push(['⧉', git.worktree, C_STAT, []]);
  }
  const len = items.map((x) => [...x[1]].length);
  const total = () => items.reduce((a, x, i) => a + CHIP_EXTRA + len[i] + visualWidth(x[3].map((p) => p[1]).join('')), 0) + 2 * (items.length - 1);
  while (width > 0 && total() > width && Math.max(...len) > 3) len[len.indexOf(Math.max(...len))]--;
  return items.map(([icon, text, style, state], i) => chip(icon, PROJ_RGB, [[style, cut(text, len[i])], ...state])).join(LINK);
}

// 第一行：模型━━缓存、上下文、5H、7D 四个单位。模型单位的宽度是固定的，三个条平分剩下的空间，
// 单位之间只留一个小间隔；条的宽度取整之后的零头由 spread 均分到间隔里，所以最右的单位始终贴着右边缘。
// 第二行：左边是连着模型图标的竖线，右边是 5H / 7D 的时间线，各自在自己的用量条正下方。
// 终端放不下时（条已经缩到最小宽度）依次收起 7D、缓存方块、5H。
const GAP = 3;
function compose(o) {
  const head = o.cache && cacheSeg ? `${modelUnit}${LINK}${cacheSeg}` : modelUnit;
  const shown = o.bars.filter((k) => bars[k]);
  const n = 1 + shown.length;
  const B = stretchBars(cols > 0 ? Math.floor((cols - visualWidth(head) - n * GAP) / n) - visualWidth(badge('ctx')) : 0);
  const units = [head, badge('ctx') + usageBar(ctxPct, B.ctx)];
  for (const k of shown) units.push(badge(k, tachColor(bars[k].speed)) + usageBar(bars[k].used, B[k]));
  const { line, at, width } = spread(units, cols > 0 ? cols : 0);
  // 行首先放一个复位码：Claude Code 会去掉每行开头的空格，那样时间线就会整体左移；有了它开头的空格才留得住
  let line2 = `${R} ${C_SEP}│${R}`, x = 2;
  shown.forEach((k, i) => {
    const start = at[2 + i], bottom = BADGE_PAD + timeBar(bars[k].rem, B[k]);
    line2 += ' '.repeat(start - x) + bottom;
    x = start + visualWidth(bottom);
  });
  return { line, line2, width, at };
}
let layout;
for (const o of [{ cache: true, bars: ['h5', 'd7'] }, { cache: true, bars: ['h5'] }, { cache: false, bars: ['h5'] }, { cache: false, bars: [] }]) {
  layout = compose(o);
  if (!(cols > 0) || layout.width <= cols) break;
}
const full = cols > 0 ? cols : layout.width;
const proj = projectRow(cols > 0 ? cols : 0);
// 模型区块和项目行之间空一行。空行里放一个不可见的字符（盲文空格），免得整行被 Claude Code 当成空行丢掉
process.stdout.write(`${layout.line}\n${layout.line2}\n${statsRow(layout.at, full)}\n${proj ? `${R}\u2800\n${proj}\n` : ''}`);
