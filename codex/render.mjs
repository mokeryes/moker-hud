import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import {
  BADGE, BARS, BAR_TIERS, G_TIME, HAS_FONT, ICON, LEFT, TRACK, USAGE_STOPS,
  clamp8, fmtTokens, fmtUSD, getRemainingTimePct, parseModelAndVendor,
  queryGit, sampleGradient, toEighths, visualWidth,
} from '../lib/core.mjs';

const hex = rgb => '#' + rgb.map(n => n.toString(16).padStart(2, '0')).join('');
const text = (value, color, bold = false) => ({
  type: 'text', props: { color, preserveWhitespace: true, ...(bold && { weight: 'bold' }) }, children: [value],
});
const row = children => ({ type: 'row', props: { gap: 0 }, children });
const wrap = (children, gap = 1) => ({ type: 'row', props: { gap, wrap: 'wrap', rowGap: 0 }, children });
const col = children => ({ type: 'col', props: { gap: 0 }, children });
// 普通全屏 TUI 可显示三行。--no-alt-screen 用户可显式选择单行。
const stacked = process.env.MOKER_HUD_CODEX_LAYOUT !== 'inline';
const wide = stacked && HAS_FONT;
const rule = value => text(value, '#475569');
const valid = n => Number.isFinite(n) && n >= 0;

// 先限制外部字段，再清理控制字符，避免超长名称挤占布局或树的文本预算。
function clean(value) {
  if (typeof value !== 'string') return '';
  return stripVTControlCharacters(value.slice(0, 512))
    .replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/gu, '').trim();
}

function shorten(value, width = 18) {
  if (visualWidth(value) <= width) return value;
  let out = '', w = 0;
  for (const ch of value) {
    w += visualWidth(ch);
    if (w >= width) break;
    out += ch;
  }
  return out + '…';
}

function icon(key) {
  const [fallback, index] = ICON[key];
  if (!HAS_FONT) return ({ dir: '▸', branch: '⑂' })[key] ?? fallback;
  const start = 0xe12c + 3 * index;
  return String.fromCodePoint(start, start + 1, start + 2);
}

function modelUnit(model) {
  const name = clean(model?.display_name) || clean(model?.id) || 'Codex';
  const effort = clean(model?.reasoning_level).toLowerCase();
  const info = parseModelAndVendor({ model: { display_name: name, id: clean(model?.id) }, effort });
  const parts = [
    text((info.logoGlyph || info.logoChar) + ' ', hex(info.logoRGB)),
    text(shorten(info.shortName === 'Model' ? name : info.shortName, 14), '#f1f5f9', true),
  ];
  const levels = { max: '#ff285f', xhigh: '#ff2d73', high: '#ff3791', medium: '#38bdf8', low: '#648291' };
  const label = effort && !Object.hasOwn(levels, effort) ? shorten(effort, 7) : info.effortShort;
  if (label) parts.push(text('·' + label, Object.hasOwn(levels, effort) ? levels[effort] : '#94a3b8', true));
  return row(parts);
}

// 时间从右边倒数，每段合并成一个节点。原生文本没有反显，无字体时端点取整格。
function timeLine({ w, seg, colors }, remaining, pad) {
  const start = w * 8 - toEighths(remaining, w);
  let i = Math.floor(start / 8);
  const parts = [text(' '.repeat(pad + i), hex(TRACK))];
  while (i < w) {
    let n = 8 - clamp8(start - 8 * i);
    if (n === 8 && i > 0 && i % seg === 0) n = 7;
    const count = seg - i % seg;
    const line = HAS_FONT
      ? String.fromCodePoint(G_TIME + n % 8) + String.fromCodePoint(G_TIME).repeat(count - 1)
      : '▀'.repeat(count);
    parts.push(text(line, hex(colors[Math.floor((w - 1 - i) / seg) % 2])));
    i += count;
  }
  return row(parts);
}

function meter(key, pct, remaining) {
  const bar = (wide ? BAR_TIERS[0].bars : BARS)[key], { w } = bar;
  const [glyph, rgb] = BADGE[key];
  const prefix = HAS_FONT ? glyph : { ctx: 'CTX ', h5: '5H ', d7: '7D ' }[key];
  // 粗条越过细轨起点时，已用比例高于已过时间比例。
  const ahead = remaining != null && pct > 100 - remaining;
  const parts = [text(prefix, ahead ? '#ff2d69' : hex(rgb))];
  const used = toEighths(pct, w);
  for (let i = 0; i < w; i++) {
    const n = clamp8(used - i * 8);
    if (!n) {
      parts.push(text('█'.repeat(w - i), hex(TRACK)));
      break;
    }
    parts.push(text(n === 8 ? '█' : LEFT[n], hex(sampleGradient(USAGE_STOPS, i / (w - 1)))));
  }
  // 填充量封顶，数字保留超额值。
  const label = pct >= 1e6 ? pct.toExponential(1) : Math.round(pct * 10) / 10;
  if (!wide || pct > 100) parts.push(text(' ' + label + '%', hex(sampleGradient(USAGE_STOPS, pct / 100)), true));
  if (!stacked) {
    if (remaining != null) {
      const minutes = Math.max(1, Math.round(remaining * (key === 'h5' ? 300 : 10080) / 100));
      const left = minutes >= 1440 ? Math.floor(minutes / 1440) + 'd' + Math.floor(minutes % 1440 / 60) + 'h'
        : minutes >= 60 ? Math.floor(minutes / 60) + 'h' + minutes % 60 + 'm' : minutes + 'm';
      parts.push(text(' ↻' + left, hex(rgb)));
    }
    return row(parts);
  }
  const lines = [row(parts)];
  if (remaining != null) lines.push(timeLine(bar, remaining, prefix.length));
  return col(lines);
}

function meters(usage, limits) {
  const units = [];
  const ctx = usage?.context;
  let pct = ctx?.used_percentage;
  if (!valid(pct) && valid(ctx?.used_tokens) && valid(ctx.context_window_size) && ctx.context_window_size > 0) {
    pct = ctx.used_tokens / ctx.context_window_size * 100;
  }
  if (valid(pct)) units.push(meter('ctx', pct));
  if (!Array.isArray(limits)) return units;

  // 先选桶，再在桶内匹配窗口，不能拿其它额度补缺失的窗口。
  const windows = b => [b?.primary_limit, b?.secondary_limit];
  const bucket = limits.find(b => b?.limit_id === 'codex')
    ?? limits.find(b => windows(b).some(v => [300, 10080].includes(v?.window_minutes) && valid(v.used_percent)));
  for (const [key, minutes] of [['h5', 300], ['d7', 10080]]) {
    const v = windows(bucket).find(x => x?.window_minutes === minutes && valid(x.used_percent));
    if (!v) continue;
    const remaining = valid(v.resets_at) ? getRemainingTimePct(v.resets_at, minutes * 60) : null;
    units.push(meter(key, v.used_percent, remaining));
  }
  return units;
}

const chip = (key, value, bold = false) => row([
  text(icon(key) + ' ', '#38bdf8'), text(shorten(value), '#e2e8f0', bold),
]);

// 双轨占两行，底行沿水平方向展示父分支和派生的工作树。
// 每个子项只用一个文本节点，给满格的彩色用量条留出 UI 树预算。
function descendants(children) {
  if (!children?.length) return [];
  const shown = children.slice(0, children.length > 4 ? 3 : 4);
  const labels = shown.map(({ branch, worktree, dirty, ahead, behind }) => {
    const name = shorten(clean(branch), 22);
    const separate = worktree && branch !== worktree && !branch.endsWith('/' + worktree);
    const dir = separate ? ' @' + shorten(clean(worktree), 14) : '';
    return name + dir + (dirty ? ' ●' + dirty : '') + (ahead ? ' ↑' + ahead : '') + (behind ? ' ↓' + behind : '');
  });
  if (children.length > shown.length) labels.push('+' + (children.length - shown.length));
  return labels.map((label, i) => text((i === 0 ? '↳ ' : '· ') + label, '#94a3b8'));
}

// 仅在进程内缓存最近一个目录，避免刷新时反复执行 Git 或写入状态文件。
let lastGit;
function project(dir) {
  if (typeof dir !== 'string' || !dir || dir.includes('\0')) return [];
  let git;
  if (dir.length <= 4096) {
    if (lastGit?.dir !== dir || Date.now() >= lastGit.until) {
      lastGit = { dir, info: queryGit(dir), until: Date.now() + 5000 };
    }
    git = lastGit.info;
  }
  const items = [chip('dir', clean(git?.project || path.basename(dir) || dir))];
  const parents = git?.chain.slice(0, -1) ?? [];
  if (parents.length) items.push(rule(parents.map(name => shorten(clean(name))).join(' → ') + ' →'));
  if (git?.branch) items.push(chip('branch', clean(git.branch), true));
  const state = [];
  if (git?.dirty) state.push(text('●' + git.dirty, '#fbbf24'));
  if (git?.ahead) state.push(text('↑' + git.ahead, '#4ade80'));
  if (git?.behind) state.push(text('↓' + git.behind, '#fb923c'));
  if (state.length) items.push(wrap(state));
  if (git?.worktree) items.push(chip('worktree', clean(git.worktree)));
  return [...items, ...descendants(git?.children)];
}

export function renderCodex(snapshot) {
  const thread = snapshot?.thread;
  const usage = thread?.usage;
  const main = [modelUnit(thread?.model), ...meters(usage, snapshot?.account?.rate_limits)];
  const { total, cost } = usage ?? {};
  const stats = [];
  // total_input_tokens 已含缓存读取。
  if (valid(total?.total_input_tokens) && valid(total.output_tokens)) {
    const sum = total.total_input_tokens + total.output_tokens;
    if (valid(sum)) stats.push(chip('tokens', fmtTokens(sum)));
  }
  if (valid(cost?.total_cost_usd)) stats.push(chip('cost', fmtUSD(cost.total_cost_usd).slice(1)));
  if (valid(cost?.total_credits)) stats.push(text(shorten(cost.total_credits + ' credits'), '#e2e8f0'));
  const items = project(thread?.workspace?.cwd);
  if (!stacked) return wrap([...main, ...stats, ...items]);
  // 页脚最多三行。时间轨随用量条作为同一列换行，统计和 Git 共用底行。
  const details = [...stats, ...items];
  const connected = wide && details.length && main.some(unit => unit.type === 'col' && unit.children.length > 1);
  if (connected) {
    main[0] = col([main[0], rule(' │')]);
    details.unshift(rule(' └─'));
    if (stats.length && items.length) details.splice(stats.length + 1, 0, rule('──────'));
  }
  const lines = [wrap(main, wide ? (main.length === 4 ? 5 : 8) : 1)];
  if (details.length) lines.push(wrap(details));
  return col(lines);
}
