// omp 版扩展里和 omp 无关的部分：用量报告的换算、会话统计的换算，以及 renderHud 的两个宿主字段
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOKER_HUD_FONT = '1';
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
    five_hour: { used_percentage: 25, resets_at: 1767230000000 },
    seven_day: { used_percentage: 50, resets_at: 1767230000000 },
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
  assert.deepEqual(rateLimitsFromReports(byDuration, 'p', 'm'), { seven_day: { used_percentage: 25 } });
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
  assert.deepEqual(rateLimitsFromReports(reports, 'xai-oauth', 'grok-5'), { seven_day: { used_percentage: 18, resets_at: 1767500000000 } });
  // 没有时长、只有标识时也认得
  const idOnly = [{ provider: 'xai-oauth', limits: [{ id: 'x', scope, window: { id: '1w' }, amount: { usedFraction: 0.5, unit: 'percent' } }] }];
  assert.deepEqual(rateLimitsFromReports(idOnly, 'xai-oauth', 'grok-5'), { seven_day: { used_percentage: 50 } });
});
