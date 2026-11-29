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
const row1 = [], row2 = [];   // 左侧文字段
const bars1 = [], bars2 = []; // 右侧额度条：第一行用量，第二行剩余时间
const paces = [];              // 超速的窗口：{ name, etaSec }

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
    // 超速：徽章变红，并记下按目前速度多久用完
    const pace = expired ? null : paceOf(usedPct, remTimePct, windowSec);
    if (pace) paces.push({ name: key === 'h5' ? '5H' : '7D', ...pace });
    bars1.push(badge(key, !!pace) + usageBar(expired ? 0 : usedPct, BARS[key]));
    bars2.push(BADGE_PAD + timeBar(remTimePct ?? 100, BARS[key]));
  }
}

const mInfo = parseModelAndVendor(d);
const effortPart = mInfo.effortShort ? `${C_DIM}·${R}${mInfo.effortStyle}${mInfo.effortShort}${R}` : '';
row1.push(`${mInfo.logo} ${C_MODEL_TEXT}${BOLD}${mInfo.shortName}${R}${effortPart}`);

// 会话名（/rename 或 --name 设置）：有名字才显示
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
// 提示缓存的热度方块，放在上下文条前面
const cache = cacheSquare(d.prompt_cache);
if (cache) row1.push(cache);
row1.push(badge('ctx') + usageBar(Number.isFinite(ctxUsedPct) ? ctxUsedPct : 0, BARS.ctx));

const dir = d.workspace?.current_dir || d.cwd;
const git = getGit(dir);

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

// 第一行：模型 │ 会话 │ 上下文 │ 5H 用量 │ 7D 用量
// 第二行：项目 │ worktree │ 分支  │ 5H 时间 │ 7D 时间（左侧补空格，让时间条正好在用量条正下方）
// 第三行：横线，左边嵌着花费 · token 总消耗 · 输出速度，超速时右边嵌着预计多久用完
let line1 = row1.join(SEP), line2 = row2.join(SEP);
if (bars1.length) {
  const w = Math.max(visualWidth(line1), visualWidth(line2));
  line1 += ' '.repeat(w - visualWidth(line1)) + SEP + bars1.join(SEP);
  line2 += ' '.repeat(w - visualWidth(line2)) + SEP + bars2.join(SEP);
}
const cols = parseInt(process.env.COLUMNS, 10);
const ruleW = cols > 0 ? cols : Math.max(visualWidth(line1), visualWidth(line2));
// 超速提醒：两个窗口都超速时只报最先用完的那个
paces.sort((a, b) => a.etaSec - b.etaSec);
const C_ALERT = fg(...ALERT);
const alertText = !paces.length ? ''
  : paces[0].etaSec <= 0 ? `${C_ALERT}${paces[0].name} 已用完${R}`
    : `${C_ALERT}${paces[0].name} 约 ${fmtDuration(paces[0].etaSec)} 后用完${R}`;
process.stdout.write(`${line1}\n${line2}\n${rule(ruleW, stats, alertText)}\n`);
