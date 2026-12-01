// omp 版扩展里和 omp 无关的部分：用量报告的换算、会话统计的换算，以及 renderHud 的两个宿主字段
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOKER_HUD_FONT = '1';
process.env.MOKER_HUD_LOGOS = ''; // 不受本机彩蛋设置的影响
process.env.MOKER_HUD_NOW = String(Date.UTC(2026, 0, 1));
const { rateLimitsFromReports, sessionTotals } = await import('../omp/moker-omp-hud.mjs');
const { renderHud, visualWidth } = await import('../lib/core.mjs');

const limit = (windowId, used, extra = {}) => ({ id: windowId, label: windowId, scope: { provider: 'openai-codex', windowId, ...extra.scope },
  window: { id: windowId, resetsAt: 1767230000000, ...extra.window }, amount: { usedFraction: used, unit: 'percent' } });

test('omp 用量报告：取当前服务商的 5 小时和 7 天窗口', () => {
  const reports = [
    { provider: 'anthropic', limits: [limit('5h', 0.9)] },
    { provider: 'openai-codex', limits: [limit('5h', 0.25), limit('7d', 0.5), limit('monthly', 0.7)] },
  ];
  assert.deepEqual(rateLimitsFromReports(reports, 'openai-codex', 'gpt-5.5'), {
    five_hour: { used_percentage: 25, resets_at: 1767230000000, scope: 'omp:openai-codex:5h' },
    seven_day: { used_percentage: 50, resets_at: 1767230000000, scope: 'omp:openai-codex:7d' },
  });
});

test('omp 用量报告：指定当前模型的优先，别的模型的不算；没有窗口标识时按时长认', () => {
  const reports = [{ provider: 'p', limits: [
    limit('5h', 0.1),
    limit('5h', 0.6, { scope: { modelId: 'GPT-5.5' } }),
    limit('5h', 0.99, { scope: { modelId: 'other' } }),
  ] }];
  assert.equal(rateLimitsFromReports(reports, 'p', 'gpt-5.5').five_hour.used_percentage, 60);
  const byDuration = [{ provider: 'p', limits: [{ id: 'x', scope: { provider: 'p' }, window: { id: 'x', durationMs: 7 * 86400e3 }, amount: { remainingFraction: 0.75, unit: 'percent' } }] }];
  assert.deepEqual(rateLimitsFromReports(byDuration, 'p', 'm'), { seven_day: { used_percentage: 25, scope: 'omp:p:x' } });
});

test('omp 用量报告：没有可用的窗口时返回 null', () => {
  assert.equal(rateLimitsFromReports(null, 'p', 'm'), null);
  assert.equal(rateLimitsFromReports([], 'p', 'm'), null);
  assert.equal(rateLimitsFromReports([{ provider: 'p', limits: [limit('monthly', 0.5)] }], 'p', 'm'), null);
});

test('omp 会话统计：token 总数和花费', () => {
  assert.deepEqual(sessionTotals({ input: 1, output: 2, cacheRead: 3, cacheWrite: 4, totalTokens: 100, cost: 0.5 }), { total: 100, cost: 0.5 });
  assert.deepEqual(sessionTotals({ input: 1, output: 2, cacheRead: 3, cacheWrite: 4, cost: { total: 0.25 } }), { total: 10, cost: 0.25 });
  assert.deepEqual(sessionTotals(undefined), { total: 0, cost: null });
});

test('renderHud：宿主给了 usable_width 和 session_stats 就直接用', () => {
  const d = { model: { id: 'gpt-5.5', display_name: 'GPT-5.5' }, effort: 'high', context_window: { context_window_size: 1e6, used_percentage: 12 },
    rate_limits: { five_hour: { used_percentage: 40, resets_at: 1767230000000 }, seven_day: { used_percentage: 20, resets_at: 1767500000000 } },
    cost: { total_cost_usd: 1.5 }, session_stats: { total: 266000, speed: 62, cost: null, partial: false } };
  const wide = renderHud({ ...d, usable_width: 118 }), narrow = renderHud({ ...d, usable_width: 50 });
  assert.match(wide, /266K/);
  assert.match(wide, /62 t\/s/);
  for (const [out, w] of [[wide, 118], [narrow, 50]]) for (const line of out.split('\n')) assert.ok(visualWidth(line) <= w, `${visualWidth(line)} > ${w}`);
  assert.ok(visualWidth(wide.split('\n')[0]) > 50);
});

test('omp 输出速度：输出 token 数除以首个 token 之后的用时，太短的回复不算', async () => {
  const { replySpeed } = await import('../omp/moker-omp-hud.mjs');
  assert.equal(replySpeed({ role: 'assistant', usage: { output: 200 }, duration: 5000, ttft: 1000 }), 50);
  assert.equal(replySpeed({ role: 'assistant', usage: { output: 10 }, duration: 5000, ttft: 1000 }), 0);
  assert.equal(replySpeed({ role: 'assistant', usage: { output: 200 }, duration: 1100, ttft: 1000 }), 0);
  assert.equal(replySpeed({ role: 'user', usage: { output: 200 }, duration: 5000, ttft: 0 }), 0);
  assert.equal(replySpeed(undefined), 0);
});

test('omp 输入框样式：每一行正好占满宽度，边框用给定的颜色', async () => {
  const { composerShape } = await import('../omp/moker-omp-hud.mjs');
  const shape = composerShape(() => '\x1b[38;2;52;211;153m');
  const box = { horizontal: '─', vertical: '│', topLeft: '╭', topRight: '╮', bottomLeft: '╰', bottomRight: '╯' };
  for (const width of [40, 100]) {
    const cx = { width, paddingX: shape.paddingX, box };
    const inner = width - 2 * shape.sideWidth(shape.paddingX);
    const text = 'hello';
    const rowCx = { ...cx, text, pad: ' '.repeat(inner - text.length), gutter: '', first: true, last: true, overflow: 0 };
    const rows = [shape.top(cx), ...shape.row(rowCx), shape.bottom(cx)];
    for (const r of rows) assert.equal(visualWidth(r), width);
    assert.ok(rows[0].includes('\x1b[38;2;52;211;153m╭'));
    // 光标在行尾占掉右边一格留白时，整行仍然是 width 格
    assert.equal(visualWidth(shape.row({ ...rowCx, text: `${text}${' '.repeat(inner - text.length)}▏`, pad: '', overflow: 1 })[0]), width);
    // 输入法安全模式：最后一行文字右边不画东西
    assert.ok(shape.row({ ...rowCx, imeSafeCursorTail: true })[0].endsWith(text));
  }
});

test('omp 用量报告：xAI 的周额度（窗口标识 1w）算作 7 天窗口，取排在最前面的总额度', () => {
  const week = { id: '1w', label: 'Weekly', durationMs: 7 * 86400e3, resetsAt: 1767500000000 };
  const scope = { provider: 'xai-oauth', windowId: '1w', shared: true };
  const reports = [{ provider: 'xai-oauth', limits: [
    { id: 'xai-oauth:credits:1w', scope, window: week, amount: { usedFraction: 0.18, unit: 'percent' } },
    { id: 'xai-oauth:product:grokbuild:1w', scope, window: week, amount: { usedFraction: 0.9, unit: 'percent' } },
    { id: 'xai-oauth:on-demand', scope: { provider: 'xai-oauth' }, amount: { used: 10, limit: 50, usedFraction: 0.2, unit: 'usd' } },
  ] }];
  assert.deepEqual(rateLimitsFromReports(reports, 'xai-oauth', 'grok-5'), { seven_day: { used_percentage: 18, resets_at: 1767500000000, scope: 'omp:xai-oauth:xai-oauth:credits:1w' } });
  // 没有时长、只有标识时也认得
  const idOnly = [{ provider: 'xai-oauth', limits: [{ id: 'x', scope, window: { id: '1w' }, amount: { usedFraction: 0.5, unit: 'percent' } }] }];
  assert.deepEqual(rateLimitsFromReports(idOnly, 'xai-oauth', 'grok-5'), { seven_day: { used_percentage: 50, scope: 'omp:xai-oauth:x' } });
});

// 用假的 omp 把扩展跑起来：能控制每次用量报告什么时候回来、换模型、看状态栏画了什么
function fakeOmp() {
  const handlers = {}, pending = [], widgets = [];
  const ctx = {
    hasUI: true, mode: 'tui', cwd: process.cwd(), model: { provider: 'openai-codex', id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', contextWindow: 1e6 },
    getContextUsage: () => ({ tokens: 1000, contextWindow: 1e6, percent: 0.1 }),
    sessionManager: { getUsageStatistics: () => ({ totalTokens: 0, cost: 0 }), getSessionId: () => 'test', getBranch: () => [] },
    ui: { setWidget: (_key, lines) => widgets.push(lines.join('\n')), composer: { setShape() {} } },
    modelRegistry: { authStorage: { usage: { reports: ({ provider }) => new Promise((resolve) => pending.push({ provider, resolve })) } } },
  };
  const pi = { setLabel() {}, registerComposerShape() {}, getThinkingLevel: () => 'high', on: (ev, fn) => { (handlers[ev] ??= []).push(fn); } };
  const emit = async (ev, e = {}) => { for (const fn of handlers[ev] ?? []) await fn(e, ctx); };
  const report = (provider, used) => [{ provider, limits: [{ id: `${provider}:7d`, scope: { provider, windowId: '7d' }, window: { id: '7d', resetsAt: Date.now() + 3 * 86400e3 }, amount: { usedFraction: used, unit: 'percent' } }] }];
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  // 最近一次画出来的状态栏里有没有 7D 的徽章，以及它的用量条有几格是满的
  const shown = () => { const last = widgets.at(-1) ?? ''; const i = last.indexOf('\ue11a'); return i < 0 ? null : (last.slice(i).split('\n')[0].match(/█/g) || []).length; };
  return { ctx, pi, emit, pending, report, settle, shown };
}

test('omp 换模型：不显示上一个模型的额度，晚回来的旧报告不会盖掉新的', async () => {
  const { default: extension } = await import('../omp/moker-omp-hud.mjs');
  const o = fakeOmp();
  process.env.COLUMNS = '';
  extension(o.pi);
  await o.emit('session_start');
  assert.equal(o.shown(), null); // 报告还没回来
  o.pending.shift().resolve(o.report('openai-codex', 0.2));
  await o.settle();
  const gpt = o.shown();
  assert.ok(gpt != null && gpt > 0);

  // 换成 Grok：马上不再显示 ChatGPT 的额度，并且去问 Grok 的
  o.ctx.model = { provider: 'xai-oauth', id: 'grok-5', name: 'Grok 5', contextWindow: 1e6 };
  await o.emit('model_select');
  assert.equal(o.shown(), null);
  assert.equal(o.pending.length, 1);
  assert.equal(o.pending[0].provider, 'xai-oauth');

  // Grok 的报告还没回来，又换回 ChatGPT，再换到 Grok（A → B → A → B）：刷新不能被“正在问”吞掉
  o.ctx.model = { provider: 'openai-codex', id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', contextWindow: 1e6 };
  await o.emit('model_select');
  o.ctx.model = { provider: 'xai-oauth', id: 'grok-5', name: 'Grok 5', contextWindow: 1e6 };
  await o.emit('model_select');
  // 第一份 Grok 报告回来：目标正好还是 Grok，可以用；之后按记下的“再问一次”又问了一遍
  o.pending.shift().resolve(o.report('xai-oauth', 0.7));
  await o.settle();
  const grok = o.shown();
  assert.ok(grok > gpt, `${grok} > ${gpt}`);

  // 换回 ChatGPT 时上一次给 Grok 的请求还没回来：它回来之后作废，不会把 Grok 的 70% 显示在 ChatGPT 名下
  o.ctx.model = { provider: 'openai-codex', id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', contextWindow: 1e6 };
  await o.emit('model_select');
  assert.equal(o.shown(), null);
  while (o.pending.length) {
    const req = o.pending.shift();
    req.resolve(o.report(req.provider, req.provider === 'xai-oauth' ? 0.7 : 0.2));
    await o.settle();
  }
  assert.equal(o.shown(), gpt);
  await o.emit('session_shutdown');
});
