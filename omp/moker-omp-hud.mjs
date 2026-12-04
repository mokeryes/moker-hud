// moker-omp-hud —— oh-my-pi (omp) 版。omp 没有“状态栏命令”，所以这是一个 omp 扩展：
// 从 omp 的扩展接口里取模型、上下文、订阅额度和会话数据，拼成和 Claude Code 一样的输入交给 renderHud，
// 再作为挂件显示在输入框下方（omp 自带的状态栏扩展不能替换，要隐藏它见 INSTALL）。
// 另外注册一个输入框样式：一圈圆角边框，颜色跟模型图标一致（GPT 是绿色，Grok 是白色……）。
import fs from 'node:fs';
import { R, fg, parseModelAndVendor, renderHud } from '../lib/core.mjs';

const KEY = 'moker-hud';
const TICK_MS = 30_000; // 没有事件时也定时重画：时间线在变短，分支状态也可能变了
const QUOTA_MS = 60_000; // 订阅额度最多每分钟问一次（omp 自己还有一层缓存）
const WINDOW_SEC = { h5: 5 * 3600, d7: 7 * 86400 };
const SHAPE_ID = 'moker-hud';
const INDENT = 1; // omp 把挂件往右缩进 1 格；输入框两边各留同样的宽度，左边缘就和下面的状态栏对齐

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const lower = (x) => (typeof x === 'string' && x.trim() ? x.trim().toLowerCase() : '');

function windowKey(limit) {
  const id = limit.scope?.windowId ?? limit.window?.id, ms = limit.window?.durationMs;
  if (id === '5h') return 'h5';
  if (id === '7d' || id === '1w') return 'd7';
  if (typeof ms === 'number') for (const [k, sec] of Object.entries(WINDOW_SEC)) if (Math.abs(ms - sec * 1000) <= 60_000) return k;
  return null;
}

// 从 omp 的用量报告里挑出当前模型所在服务商的 5 小时和 7 天窗口，转成 Claude Code 的 rate_limits 格式。
// 同一个窗口有多条时的取舍和 omp 自带的 usage 段一致：指定了当前模型的优先于全服务商的，不分档的优先于分档的
export function rateLimitsFromReports(reports, provider, modelId) {
  if (!Array.isArray(reports)) return null;
  const groups = new Map();
  for (const report of reports) {
    if (!report || !Array.isArray(report.limits) || (provider && report.provider !== provider)) continue;
    for (const limit of report.limits) {
      const key = limit && windowKey(limit), used = limit?.amount?.usedFraction ?? (typeof limit?.amount?.remainingFraction === 'number' ? 1 - limit.amount.remainingFraction : null);
      if (!key || typeof used !== 'number' || !Number.isFinite(used)) continue;
      const model = lower(limit.scope?.modelId), tier = lower(limit.scope?.tier);
      if (model && model !== lower(modelId)) continue;
      const priority = model ? (tier ? 1 : 0) : tier ? 3 : 2;
      const id = `${model}\0${tier}`;
      if (!groups.has(id)) groups.set(id, { priority, windows: {} });
      // scope：这是哪一份额度（服务商 + 这一条额度的标识），用量历史按它分开记
      groups.get(id).windows[key] ??= { used_percentage: used * 100, ...(typeof limit.window?.resetsAt === 'number' ? { resets_at: limit.window.resetsAt } : {}),
        scope: `omp:${report.provider ?? provider ?? ''}:${limit.id ?? key}` };
    }
  }
  const best = [...groups.values()].sort((a, b) => a.priority - b.priority)[0];
  if (!best) return null;
  return { ...(best.windows.h5 ? { five_hour: best.windows.h5 } : {}), ...(best.windows.d7 ? { seven_day: best.windows.d7 } : {}) };
}

// 会话累计的花费和 token 数。omp 的统计对象在不同版本里字段不完全一样，按有什么读什么来
export function sessionTotals(stats) {
  if (!stats || typeof stats !== 'object') return { total: 0, cost: null };
  const total = typeof stats.totalTokens === 'number' ? num(stats.totalTokens) : num(stats.input) + num(stats.output) + num(stats.cacheRead) + num(stats.cacheWrite);
  const c = stats.cost;
  const cost = typeof c === 'number' ? c : c && typeof c === 'object' ? (typeof c.total === 'number' ? c.total : num(c.input) + num(c.output) + num(c.cacheRead) + num(c.cacheWrite)) : null;
  return { total, cost: typeof cost === 'number' && Number.isFinite(cost) ? cost : null };
}

// 一条回复的输出速度：输出的 token 数除以从第一个 token 到结束的用时。回复太短的不算（误差太大）
export function replySpeed(message) {
  const out = num(message?.usage?.output), ms = num(message?.duration) - num(message?.ttft);
  return message?.role === 'assistant' && out >= 20 && ms >= 300 ? out / (ms / 1000) : 0;
}

// 输入框样式：圆角边框，上下边各占一行，文字在中间。color() 返回当前的边框颜色（一段 ANSI 前景色）。
// 每一行都必须正好占满 width 格
export function composerShape(color) {
  const paint = (text) => `${color()}${text}${R}`;
  const edge = (cx, l, r) => `${' '.repeat(INDENT)}${paint(`${l}${cx.box.horizontal.repeat(Math.max(0, cx.width - 2 * INDENT - 2))}${r}`)}${' '.repeat(INDENT)}`;
  return {
    id: SHAPE_ID,
    label: 'Moker HUD',
    description: 'Rounded box in the colour of the model logo, no status line',
    bottomBar: 'none',
    sideBorders: true,
    paddingX: 1,
    sideWidth: (paddingX) => INDENT + 1 + paddingX,
    top: (cx) => edge(cx, cx.box.topLeft, cx.box.topRight),
    bottom: (cx) => edge(cx, cx.box.bottomLeft, cx.box.bottomRight),
    row(cx) {
      const left = `${' '.repeat(INDENT)}${paint(cx.box.vertical)}${' '.repeat(cx.paddingX)}`;
      // 输入法安全模式下最后一行的文字右边什么都不画，免得输入法的预编辑文字把边框挤到下一行
      if (cx.last && cx.imeSafeCursorTail) return [`${left}${cx.text}`];
      const cells = Math.max(1, cx.paddingX + 1 - cx.overflow); // 行尾的光标可能占掉右边的一格留白
      return [`${left}${cx.text}${cx.pad}${' '.repeat(cells - 1)}${paint(cx.box.vertical)}${' '.repeat(INDENT)}`];
    },
  };
}

// omp 自带的 MiniMax Token Plan 用量提供方只认国际版 minimax-code（can1357/oh-my-pi#12448），
// 国内版 minimax-code-cn 登录后 omp 根本不发请求，状态栏也就没有 5H / 7D 条。
// 这里用扩展的 provider 覆盖给它补一个：凭据由 omp 交给 fetchUsage，报告由 omp 缓存、写历史，
// 状态栏读的还是 omp 的 usage.reports()。上游支持 minimax-code-cn 之后把这一段删掉即可。
const CN_PROVIDER = 'minimax-code-cn';
const CN_BASE = 'https://api.minimaxi.com';
const REMAINS_PATH = '/v1/token_plan/remains';
const HOUR_MS = 3600e3;
const finite = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
// 接口给的时间戳：秒或毫秒都认（和 omp 的换算一致）
const epochMs = (x) => { const n = finite(x); if (n === undefined || n <= 0) return undefined; return n < 1e12 ? n * 1000 : n; };
const statusOf = (used) => (used === undefined ? 'unknown' : used >= 1 ? 'exhausted' : used >= 0.9 ? 'warning' : 'ok');

// interval 窗口的标识：整小时写小时数，否则写分钟数；量不出来就只叫 interval
function intervalWindow(ms) {
  if (ms === undefined || ms <= 0) return { id: 'interval', label: 'Interval' };
  if (ms % HOUR_MS === 0) return { id: `${ms / HOUR_MS}h`, label: `${ms / HOUR_MS} Hour` };
  const min = Math.round(ms / 60000);
  return min > 0 ? { id: `${min}m`, label: `${min} Minute` } : { id: 'interval', label: 'Interval' };
}

function tokenPlanBucket(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const modelName = typeof raw.model_name === 'string' ? raw.model_name.trim() : '';
  if (!modelName) return null;
  return {
    modelName,
    intervalStart: epochMs(raw.start_time), intervalEnd: epochMs(raw.end_time),
    intervalRemainingPercent: finite(raw.current_interval_remaining_percent), intervalTotalCount: finite(raw.current_interval_total_count),
    intervalUsageCount: finite(raw.current_interval_usage_count), intervalStatus: finite(raw.current_interval_status),
    weeklyStart: epochMs(raw.weekly_start_time), weeklyEnd: epochMs(raw.weekly_end_time),
    weeklyRemainingPercent: finite(raw.current_weekly_remaining_percent), weeklyTotalCount: finite(raw.current_weekly_total_count),
    weeklyUsageCount: finite(raw.current_weekly_usage_count), weeklyStatus: finite(raw.current_weekly_status),
  };
}

function tokenPlanLimit({ provider, bucket, windowId, windowLabel, durationMs, resetsAt, remainingPercent, windowStatus, usageCount, totalCount, accountId }) {
  // 窗口状态 2 是“已用满”，此时不看剩余百分比
  const used = windowStatus === 2 ? 1 : remainingPercent === undefined ? undefined : Math.min(1, Math.max(0, (100 - remainingPercent) / 100));
  if (used === undefined) return null;
  const name = bucket.modelName;
  return {
    id: `${name}:${windowId}`,
    label: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${windowLabel}`,
    // general 桶是整个账号共用的，其余按模型分
    scope: { provider, ...(accountId ? { accountId } : {}), ...(name === 'general' ? { shared: true } : { modelId: name }), windowId },
    window: { id: windowId, label: windowLabel, ...(durationMs !== undefined && durationMs > 0 ? { durationMs } : {}), ...(resetsAt ? { resetsAt } : {}) },
    amount: { used: used * 100, usedFraction: used, remaining: 100 - used * 100, remainingFraction: 1 - used, unit: 'percent' },
    status: statusOf(used),
    ...(totalCount !== undefined && totalCount > 0 ? { notes: [`Requests: ${usageCount ?? 0}/${totalCount}`] } : {}),
  };
}

// /v1/token_plan/remains 的响应 → omp 的用量报告；看不懂或没有额度时返回 null
export function tokenPlanReport(payload, { provider = CN_PROVIDER, accountId, now = Date.now() } = {}) {
  if (!payload || typeof payload !== 'object' || finite(payload.base_resp?.status_code) !== 0 || !Array.isArray(payload.model_remains)) return null;
  const limits = [], models = [], unavailableModels = [];
  for (const raw of payload.model_remains) {
    const bucket = tokenPlanBucket(raw);
    if (!bucket) continue;
    models.push(bucket.modelName);
    // 次数为 0 且状态是 3：这个模型没有套餐额度，不画
    if (bucket.intervalTotalCount === 0 && bucket.weeklyTotalCount === 0 && bucket.intervalStatus === 3 && bucket.weeklyStatus === 3) { unavailableModels.push(bucket.modelName); continue; }
    const intervalMs = bucket.intervalStart !== undefined && bucket.intervalEnd !== undefined ? bucket.intervalEnd - bucket.intervalStart : undefined;
    const weeklyMs = bucket.weeklyStart !== undefined && bucket.weeklyEnd !== undefined ? bucket.weeklyEnd - bucket.weeklyStart : undefined;
    const interval = intervalWindow(intervalMs);
    for (const limit of [
      tokenPlanLimit({ provider, bucket, windowId: interval.id, windowLabel: interval.label, durationMs: intervalMs, resetsAt: bucket.intervalEnd,
        remainingPercent: bucket.intervalRemainingPercent, windowStatus: bucket.intervalStatus, usageCount: bucket.intervalUsageCount, totalCount: bucket.intervalTotalCount, accountId }),
      tokenPlanLimit({ provider, bucket, windowId: '7d', windowLabel: '7 Day', durationMs: weeklyMs, resetsAt: bucket.weeklyEnd,
        remainingPercent: bucket.weeklyRemainingPercent, windowStatus: bucket.weeklyStatus, usageCount: bucket.weeklyUsageCount, totalCount: bucket.weeklyTotalCount, accountId }),
    ]) if (limit) limits.push(limit);
  }
  if (!limits.length) return null;
  return { provider, fetchedAt: now, limits,
    metadata: { source: 'moker-hud:minimax-token-plan', models, ...(unavailableModels.length ? { unavailableModels } : {}), ...(accountId ? { accountId } : {}) } };
}

export const minimaxCnUsage = {
  id: CN_PROVIDER,
  cacheVersion: 1, // 内置的没有 cacheVersion：没加载这个扩展的进程不会读到这份报告，反之亦然
  supports: (params) => params?.provider === CN_PROVIDER && params.credential?.type === 'api_key' && Boolean(params.credential?.apiKey),
  async fetchUsage(params, host = {}) {
    try {
      const base = (params.baseUrl?.trim() || CN_BASE).replace(/\/+$/, '').replace(/\/v1$/, '').replace(/\/anthropic$/, '');
      const res = await (host.fetch ?? fetch)(`${base}${REMAINS_PATH}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${params.credential.apiKey}` }, signal: params.signal,
      });
      if (!res.ok) { host.logger?.warn?.('moker-hud: MiniMax Token Plan usage fetch failed', { status: res.status }); return null; }
      return tokenPlanReport(await res.json(), { provider: params.provider, accountId: params.credential.accountId });
    } catch (e) {
      host.logger?.warn?.('moker-hud: MiniMax Token Plan usage request failed', { error: e?.name });
      return null; // 拿不到就不画，不影响状态栏的其它部分
    }
  },
};

export default function mokerOmpHud(pi) {
  pi.setLabel?.('moker-hud');
  let ctx = null, timer = null;
  const debugFile = process.env.MOKER_HUD_DEBUG; // 设成一个文件路径：每次重画把输入数据写进去，排查用
  let rateLimits = null, quotaAt = 0, quotaBusy = false, quotaAgain = false, quotaFor = null;
  let speed = 0;
  let accent = fg(71, 85, 105); // 还不知道模型时用状态栏里细线的颜色
  let cursorHex = ''; // 已经设给终端的光标颜色
  let shaped = false; // 输入框样式已经切换过去了
  // 输入框样式：注册之后出现在 omp 的 Appearance → Composer Shape 里；默认直接用上，MOKER_HUD_COMPOSER=0 则只注册不启用
  const useShape = process.env.MOKER_HUD_COMPOSER !== '0';
  try { pi.registerComposerShape(composerShape(() => accent)); } catch (e) { if (debugFile) try { fs.writeFileSync(`${debugFile}.shape-error`, String(e?.stack || e)); } catch {} }
  // 国内版 MiniMax 编程套餐的额度：覆盖 omp 内置的（没有的）用量提供方；旧版本 omp 没有 registerProvider 就跳过
  try { pi.registerProvider?.(CN_PROVIDER, { usage: minimaxCnUsage }); } catch (e) { if (debugFile) try { fs.writeFileSync(`${debugFile}.provider-error`, String(e?.stack || e)); } catch {} }

  // 输入框里的光标是终端自己的光标，颜色由终端决定。用 OSC 12 把它改成和边框一样的颜色，退出时用 OSC 112 还给终端
  function setCursor(rgb) {
    const hex = rgb ? `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}` : '';
    if (hex === cursorHex || !process.stdout.isTTY) return;
    try { process.stdout.write(hex ? `\x1b]12;${hex}\x1b\\` : '\x1b]112\x1b\\'); cursorHex = hex; } catch {}
  }

  // 额度是跟着“服务商 + 模型”走的。target() 是现在该显示谁的额度，quotaFor 是手上这份额度是谁的
  const target = () => `${ctx?.model?.provider ?? ''}\0${ctx?.model?.id ?? ''}`;
  async function refreshQuota(force) {
    if (!ctx) return;
    if (quotaBusy) { if (force) quotaAgain = true; return; } // 正在问：记下来，问完再问一次，不能把这次刷新吞掉
    if (!force && quotaFor === target() && Date.now() - quotaAt < QUOTA_MS) return;
    const usage = ctx.modelRegistry?.authStorage?.usage;
    if (typeof usage?.reports !== 'function') return;
    // 问之前把目标记下来：等报告回来的时候模型可能已经换了，不能用那时的模型来解释这份报告
    const provider = ctx.model?.provider, modelId = ctx.model?.id, want = target();
    quotaBusy = true; quotaAt = Date.now();
    let next = null;
    try {
      const reports = await usage.reports(provider ? { provider } : undefined);
      next = rateLimitsFromReports(reports, provider, modelId);
      if (debugFile) try { fs.writeFileSync(`${debugFile}.reports`, JSON.stringify(reports, null, 1)); } catch {}
    } catch { next = quotaFor === want ? rateLimits : null; } // 没问到：还是同一个目标就留着原来的
    quotaBusy = false;
    // 回来得晚了、目标已经换了：这份报告作废
    if (want === target()) { rateLimits = next; quotaFor = want; draw(); }
    if (quotaAgain || want !== target()) { quotaAgain = false; refreshQuota(true); }
  }

  function draw() {
    if (!ctx?.hasUI || ctx.mode !== 'tui') return;
    try {
      const model = ctx.model, cu = ctx.getContextUsage?.();
      const sm = ctx.sessionManager;
      const stats = sm?.getUsageStatistics?.();
      const { total, cost } = sessionTotals(stats);
      const cols = process.stdout.columns;
      // 手上的额度是上一个模型的（刚换了模型）：先不显示，马上去问新的
      const stale = quotaFor !== null && quotaFor !== target(), limits = stale ? null : rateLimits;
      if (stale) refreshQuota(true);
      const d = {
        model: { id: model?.id || '', display_name: model?.name || model?.id || 'Model' },
        effort: pi.getThinkingLevel?.() || '',
        context_window: { context_window_size: cu?.contextWindow ?? model?.contextWindow ?? 0, used_percentage: cu?.percent ?? 0 },
        ...(limits ? { rate_limits: limits } : {}),
        ...(cost != null ? { cost: { total_cost_usd: cost } } : {}),
        session_stats: { total, speed, cost: null, partial: false },
        session_id: sm?.getSessionId?.(),
        workspace: { current_dir: ctx.cwd },
        ...(typeof cols === 'number' && cols > 0 ? { usable_width: cols - 2 } : {}),
      };
      if (debugFile) try { fs.writeFileSync(debugFile, JSON.stringify({ d, stats }, null, 1)); } catch {}
      const rgb = parseModelAndVendor(d).logoRGB;
      const changed = accent !== fg(...rgb);
      accent = fg(...rgb);
      if (useShape) {
        setCursor(rgb);
        // 颜色变了（刚知道模型，或者换了模型）：输入框不会自己重画，重新设一次样式让它用新颜色画
        if (changed && shaped) try { ctx.ui.composer?.setShape(undefined); ctx.ui.composer?.setShape(SHAPE_ID); } catch {}
      }
      // 最后那个换行去掉；盲文空格那一行是 renderHud 给会丢空行的宿主准备的，这里原样保留
      ctx.ui.setWidget(KEY, renderHud(d).replace(/\n$/, '').split('\n'), { placement: 'belowEditor' });
    } catch (e) {
      if (debugFile) try { fs.writeFileSync(`${debugFile}.error`, String(e?.stack || e)); } catch {}
    }
  }

  const attach = (c) => { if (c) ctx = c; };
  const redraw = (_e, c) => { attach(c); draw(); };

  pi.on('session_start', (_e, c) => {
    attach(c);
    // 接着上次的会话继续时，速度先取记录里最近一条够长的回复的
    try { for (const entry of c.sessionManager.getBranch()) { const v = replySpeed(entry?.message); if (v) speed = v; } } catch {}
    draw(); // 先画一次状态栏：这一步会定下模型的颜色，输入框第一次画出来就是对的
    if (useShape) try { c.ui.composer?.setShape(SHAPE_ID); shaped = true; } catch {}
    refreshQuota(true);
    if (!timer && c?.mode === 'tui') {
      timer = setInterval(() => { draw(); refreshQuota(false); }, TICK_MS);
      timer.unref?.();
    }
  });
  for (const ev of ['turn_start', 'turn_end', 'tool_result', 'session_clear', 'mode_changed', 'model_select', 'thinking_level_changed', 'session_switch', 'session_compact', 'agent_view_changed']) {
    try { pi.on(ev, redraw); } catch {}
  }
  pi.on('message_end', (e, c) => {
    const v = replySpeed(e?.message);
    if (v) speed = v;
    redraw(e, c);
  });
  pi.on('agent_end', (e, c) => { redraw(e, c); refreshQuota(true); });
  pi.on('session_shutdown', () => { if (timer) clearInterval(timer); timer = null; setCursor(null); });
}
