#!/usr/bin/env node
// moker-claude-hud —— Claude Code 版极简双轨彩虹进度条 statusline
import fs from 'node:fs';
import path from 'node:path';
import {
  ALERT, BADGE_PAD, BARS, BOLD, C_AHEAD, C_BEHIND, C_DIM, C_DIRTY, C_GIT,
  C_MODEL_TEXT, C_PROJ, C_SEP, C_SESSION, C_WT, R, badge, cacheSquare, fg, fmtDuration, fmtTokens,
  fmtUSD, getGit, getRemainingTimePct, paceOf, parseModelAndVendor, readTranscriptStats, rule, timeBar, truncate,
  usageBar, visualWidth,
} from '../lib/core.mjs';

let raw = '';
try { raw = fs.readFileSync(0, 'utf8'); } catch { process.exit(0); }
if (!raw.trim()) process.exit(0);

let d;
try { d = JSON.parse(raw); } catch { process.exit(0); }

const SEP = ` ${C_SEP}│${R} `;
const cols = parseInt(process.env.COLUMNS, 10); // 终端列数，Claude Code 每次刷新都会给

// ---------- 先把要显示的数据都算出来 ----------

// 额度条：第一行用量，第二行剩余时间
const bars = [];  // { key, top, bottom }
const paces = []; // 超速的窗口：{ name, etaSec }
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
    // 超速：徽章变红，并记下按目前速度多久用完
    const pace = expired ? null : paceOf(usedPct, remTimePct, windowSec);
    if (pace) paces.push({ name: key === 'h5' ? '5H' : '7D', ...pace });
    bars.push({
      key,
      top: badge(key, !!pace) + usageBar(expired ? 0 : usedPct, BARS[key]),
      bottom: BADGE_PAD + timeBar(remTimePct ?? 100, BARS[key]),
    });
  }
}

const mInfo = parseModelAndVendor(d);
const effortPart = mInfo.effortShort ? `${C_DIM}·${R}${mInfo.effortStyle}${mInfo.effortShort}${R}` : '';
const modelSeg = `${mInfo.logo} ${C_MODEL_TEXT}${BOLD}${mInfo.shortName}${R}${effortPart}`;

// 会话名（/rename 或 --name 设置）：有名字才显示
const sessionName = typeof d.session_name === 'string' ? d.session_name.trim() : '';

// 上下文
const cw = d.context_window || {};
const size = cw.context_window_size ?? 0;
let ctxUsedPct = cw.used_percentage ?? (cw.remaining_percentage != null ? 100 - cw.remaining_percentage : null);
const cu = cw.current_usage || {};
const usedTokens = cu.input_tokens != null
  ? (cu.input_tokens || 0) + (cu.cache_creation_input_tokens || 0) + (cu.cache_read_input_tokens || 0)
  : null;
if (ctxUsedPct == null && usedTokens != null && size > 0) ctxUsedPct = (usedTokens / size) * 100;
const ctxSeg = badge('ctx') + usageBar(Number.isFinite(ctxUsedPct) ? ctxUsedPct : 0, BARS.ctx);
// 提示缓存的热度方块，放在上下文条前面
const cacheSeg = cacheSquare(d.prompt_cache);

const dir = d.workspace?.current_dir || d.cwd;
const git = getGit(dir);
// 项目名：仓库内取仓库（主仓库）目录名，否则取启动目录名
const projectDir = d.workspace?.project_dir || dir;
const project = git?.project || (projectDir ? path.basename(projectDir) : '');
const worktree = git?.worktree || d.worktree?.name || '';

// ---------- 排版 ----------
// 第一行：模型 │ 会话 │ 缓存 │ 上下文 │ 5H 用量 │ 7D 用量
// 第二行：项目 │ worktree │ 分支  │ 5H 时间 │ 7D 时间（左侧补空格，让时间条正好在用量条正下方）
// o.max = 名称最多显示几个字；其余开关决定显示哪些部分
function compose(o) {
  const row1 = [modelSeg], row2 = [];
  if (o.session && sessionName) row1.push(`${C_SESSION}\uf02b ${truncate(sessionName, o.max)}${R}`); // nf-fa-tag
  if (o.cache && cacheSeg) row1.push(cacheSeg);
  row1.push(ctxSeg);
  if (project) row2.push(`${C_PROJ}\uf07b ${truncate(project, o.maxProject)}${R}`); // nf-fa-folder
  if (o.worktree && worktree) row2.push(`${C_WT}⧉ ${truncate(worktree, o.max)}${R}`);
  if (o.branch && git?.branch) {
    let seg = `${C_GIT}⎇ ${truncate(git.branch, o.max)}${R}`;
    if (git.dirty) seg += `${C_DIRTY}●${R}`;
    const ab = `${git.ahead ? `${C_AHEAD}↑${git.ahead}${R}` : ''}${git.behind ? `${C_BEHIND}↓${git.behind}${R}` : ''}`;
    if (ab) seg += ` ${ab}`;
    row2.push(seg);
  }
  let line1 = row1.join(SEP), line2 = row2.join(SEP);
  const shown = bars.filter((b) => o.bars.includes(b.key));
  if (shown.length) {
    const w = Math.max(visualWidth(line1), visualWidth(line2));
    line1 += ' '.repeat(w - visualWidth(line1)) + SEP + shown.map((b) => b.top).join(SEP);
    line2 += ' '.repeat(w - visualWidth(line2)) + SEP + shown.map((b) => b.bottom).join(SEP);
  }
  return { line1, line2, width: Math.max(visualWidth(line1), visualWidth(line2)) };
}

// 终端放不下时依次让步，取第一个放得下的排法。额度条是核心，尽量留到最后，而且条宽不变（分段和精度始终正确）：
// 先把名称截短，再隐藏会话名和 worktree，然后才依次收起 7D、缓存方块、5H，最后只剩模型名和上下文条。
const FULL = { max: 24, maxProject: 40, session: true, worktree: true, branch: true, cache: true, bars: ['h5', 'd7'] };
const STEPS = [
  {},
  { max: 16 },
  { max: 10, maxProject: 16 },
  { session: false },
  { worktree: false },
  { bars: ['h5'] },
  { cache: false },
  { bars: [] },
  { branch: false, maxProject: 10 },
];
let layout, opts = FULL;
for (const step of STEPS) {
  opts = { ...opts, ...step };
  layout = compose(opts);
  if (!(cols > 0) || layout.width <= cols) break;
}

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

// 超速提醒：两个窗口都超速时只报最先用完的那个
paces.sort((a, b) => a.etaSec - b.etaSec);
const C_ALERT = fg(...ALERT);
const alertText = !paces.length ? ''
  : paces[0].etaSec <= 0 ? `${C_ALERT}${paces[0].name} 已用完${R}`
    : `${C_ALERT}${paces[0].name} 约 ${fmtDuration(paces[0].etaSec)} 后用完${R}`;

// 第三行：横线，左边嵌着花费 · token 总消耗 · 输出速度，超速时右边嵌着预计多久用完
process.stdout.write(`${layout.line1}\n${layout.line2}\n${rule(cols > 0 ? cols : layout.width, stats, alertText)}\n`);
