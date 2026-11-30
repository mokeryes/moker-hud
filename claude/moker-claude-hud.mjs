#!/usr/bin/env node
// moker-claude-hud —— Claude Code 版极简双轨彩虹进度条 statusline
import fs from 'node:fs';
import path from 'node:path';
import {
  BADGE_PAD, BAR_TIERS, BOLD, C_AHEAD, C_BEHIND, C_DIM, C_DIRTY, C_MODEL_TEXT, C_SEP, R,
  badge, burnSpeed, cacheSquare, chip, cleanupState, fg, fmtTokens, fmtUSD, fmtAgo, getGit, getRemainingTimePct, lerpRGB, now,
  parseModelAndVendor, readTranscriptStats, spread, tachColor, timeBar, usageBar, visualWidth,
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
// 没有数据时显示 —
const cost = d.cost?.total_cost_usd;
const ts = readTranscriptStats(d.transcript_path, d.session_id);
const statRGB = mInfo.logoRGB.map((v) => Math.round(v * 0.72));
const C_STAT = fg(226, 232, 240);
const stats = [
  ['cost', typeof cost === 'number' && Number.isFinite(cost) ? fmtUSD(cost).slice(1) : '—'],
  ['tokens', ts ? fmtTokens(ts.total) : '—'],
  ['speed', ts?.speed ? `${Math.round(ts.speed)} t/s` : '—'],
].map(([icon, text]) => chip(icon, statRGB, [[C_STAT, text]]));
cleanupState();

const cut = (text, max) => { const ch = [...text]; return ch.length > max ? `${ch.slice(0, Math.max(1, max - 1)).join('')}…` : text; };
const CHIP_EXTRA = 5; // 一个块除了文字之外占的格数：图标 3 格 + 文字两边各 1 格
const dash = (n) => (n > 0 ? `${C_SEP}${'─'.repeat(n)}${R}` : '');

// 第三行：从模型图标垂下来的拐角线向右延伸成一条贯穿全宽的细线，数据块嵌在线上，和第一行上下对应：
// 花费在模型下面，token 总量在上下文条下面，速度在 5H 下面。最后一段线逐渐变暗，消失在右边缘。
// 对应的单位收起来了（窄终端）就接在前一块后面；放不下时从后往前去掉数据块。
// 会话名不显示：Claude Code 自己会把它显示在输入框上。
const RULE_RGB = [71, 85, 105], RULE_END = [22, 28, 40];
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
const PROJ_RGB = [56, 189, 248];
const MAX_CHILDREN = 4;
const dir = d.workspace?.current_dir || d.cwd || '';
const sameName = (branch, wt) => !!wt && (branch === wt || branch.endsWith(`/${wt}`));
const gitState = (g) => [[C_DIRTY, g.dirty ? ` ●${g.dirty}` : ''], [C_AHEAD, g.ahead ? ` ↑${g.ahead}` : ''], [C_BEHIND, g.behind ? ` ↓${g.behind}` : '']];
const stateWidth = (parts) => visualWidth(parts.map((x) => x[1]).join(''));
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
  if (more) rows.push(`${pad}${C_SEP}└─${R} ${C_DIM}… 还有 ${more} 个${R}`);
  return rows;
}

// 第一行：模型━━缓存、上下文、5H、7D 四个单位，从左边排起。
// 条长分两档（见 core 里的 BAR_TIERS），放得下中档就用中档，否则用小档，单位之间的间隔按档固定；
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
// 模型区块和项目区块之间空一行。空行里放一个不可见的字符（盲文空格），免得整行被 Claude Code 当成空行丢掉
process.stdout.write(`${[layout.line, line2, line3, ...(proj.length ? [`${R}\u2800`, ...proj] : [])].join('\n')}\n`);
