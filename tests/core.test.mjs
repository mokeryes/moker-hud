// 共用模块的逻辑测试：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// 这些环境变量在模块加载时读取，所以要先设好再引入
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moker-hud-test-'));
process.env.TMPDIR = tmp;
process.env.MOKER_HUD_FONT = '1';
process.env.MOKER_HUD_NOW = String(Date.UTC(2026, 0, 1));
const core = await import('../lib/core.mjs');
const { BARS, toEighths, usageBar, timeBar, visualWidth, parseModelAndVendor, getRemainingTimePct,
  readTranscriptStats, fmtTokens, fmtUSD, rule, cacheState, cacheSquare, paceOf, fmtDuration, badge } = core;
const plain = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const count = (s, ch) => [...s].filter((c) => c === ch).length;

test('数值换算：0 是空，1% 至少一小段，100% 正好填满，单调不减', () => {
  for (const { w } of Object.values(BARS)) {
    assert.equal(toEighths(0, w), 0);
    assert.ok(toEighths(1, w) >= 1);
    assert.equal(toEighths(100, w), w * 8);
    assert.equal(toEighths(250, w), w * 8);
    for (let p = 1; p <= 100; p++) assert.ok(toEighths(p, w) >= toEighths(p - 1, w));
  }
});

test('每变化 1%，条的长度都会变', () => {
  for (const { w } of Object.values(BARS)) {
    for (let p = 1; p <= 100; p++) assert.ok(toEighths(p, w) > toEighths(p - 1, w), `w=${w} p=${p}`);
  }
});

test('用量条和时间条的宽度始终等于格数', () => {
  for (const bar of [BARS.h5, BARS.d7]) {
    for (let p = 0; p <= 100; p++) {
      assert.equal(visualWidth(usageBar(p, bar)), bar.w);
      assert.equal(visualWidth(timeBar(p, bar)), bar.w);
    }
  }
  for (let p = 0; p <= 100; p++) assert.equal(visualWidth(usageBar(p, BARS.ctx)), BARS.ctx.w);
});

test('时间条满的时候：5H 有 4 道缺口，7D 有 6 道缺口', () => {
  const GAP = String.fromCodePoint(0xe117); // 右起 7/8 格 = 左边留 1/8 格的缺口
  assert.equal(count(plain(timeBar(100, BARS.h5)), GAP), 4);
  assert.equal(count(plain(timeBar(100, BARS.d7)), GAP), 6);
});

test('时间条：剩余为 0 时全空；最右一段是主题色', () => {
  assert.equal(plain(timeBar(0, BARS.h5)).trim(), '');
  const [r, g, b] = BARS.h5.colors[0];
  assert.ok(timeBar(100, BARS.h5).endsWith(`\x1b[38;2;${r};${g};${b}m${String.fromCodePoint(0xe110)}\x1b[0m`));
});

test('模型名带版本号', () => {
  const name = (model) => parseModelAndVendor({ model }).shortName;
  assert.equal(name({ display_name: 'Fable 5.2', id: 'claude-fable-5-2' }), 'Fable 5.2');
  assert.equal(name({ id: 'claude-fable-5-2' }), 'Fable 5.2');
  assert.equal(name({ id: 'claude-opus-4-5-20251101' }), 'Opus 4.5');
  assert.equal(name({ display_name: 'Opus 5.5 (1M context)' }), 'Opus 5.5');
  assert.equal(name({ display_name: 'Sonnet' }), 'Sonnet');
  assert.equal(name('claude-haiku-5-5'), 'Haiku 5.5');
  assert.equal(name({ display_name: 'Gemini 3 Pro (High)' }), '3 Pro');
});

test('思考强度', () => {
  assert.equal(parseModelAndVendor({ model: 'x', effort: { level: 'xhigh' } }).effortShort, 'XH');
  assert.equal(parseModelAndVendor({ model: 'x', effort: 'medium' }).effortShort, 'M');
  assert.equal(parseModelAndVendor({ model: 'x' }).effortShort, '');
});

test('显示宽度：中日韩文字算 2 列，颜色码不占宽度', () => {
  assert.equal(visualWidth('abc'), 3);
  assert.equal(visualWidth('中文'), 4);
  assert.equal(visualWidth('\x1b[1mab\x1b[0m'), 2);
});

test('剩余时间比例', () => {
  const nowSec = Number(process.env.MOKER_HUD_NOW) / 1000;
  assert.equal(getRemainingTimePct(nowSec + 9000, 18000), 50);
  assert.equal(getRemainingTimePct((nowSec + 9000) * 1000, 18000), 50); // 毫秒
  assert.equal(getRemainingTimePct(new Date((nowSec + 9000) * 1000).toISOString(), 18000), 50);
  assert.equal(getRemainingTimePct(nowSec + 99999, 18000), 100);
  assert.equal(getRemainingTimePct(nowSec - 1, 18000), null); // 已过期
  assert.equal(getRemainingTimePct(undefined, 18000), null);
});

test('数字格式', () => {
  assert.equal(fmtTokens(999), '999');
  assert.equal(fmtTokens(1500), '1.5K');
  assert.equal(fmtTokens(266000), '266K');
  assert.equal(fmtTokens(1234567), '1.2M');
  assert.equal(fmtUSD(1.234), '$1.23');
  assert.equal(fmtUSD(123.4), '$123');
});

test('横线的宽度始终等于给定的列数', () => {
  for (let w = 1; w <= 140; w++) {
    assert.equal(visualWidth(rule(w, [])), w);
    assert.equal(visualWidth(rule(w, ['$1.23', '266K tok', '62 t/s'])), w);
  }
});

test('会话记录统计：按回复 id 去重，只读增量，不算缓存读取；子代理的用量计入总数', () => {
  const file = path.join(tmp, 'transcript.jsonl');
  const rec = (id, ts, usage, extra = {}) => `${JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, usage }, ...extra })}\n`;
  const user = (ts) => `${JSON.stringify({ type: 'user', timestamp: ts })}\n`;
  const u = (out) => ({ input_tokens: 10, output_tokens: out, cache_creation_input_tokens: 100, cache_read_input_tokens: 99999 });
  fs.writeFileSync(file, user('2026-01-01T00:00:00Z')
    + rec('m1', '2026-01-01T00:00:02Z', u(200))
    + rec('m1', '2026-01-01T00:00:04Z', u(200))          // 同一条回复的第二个内容块
    + rec('s1', '2026-01-01T00:00:05Z', u(5000), { isSidechain: true })); // 主文件里的子代理行不算
  let st = readTranscriptStats(file, 'sess');
  assert.equal(st.total, 310);
  assert.equal(st.speed, 200 / 4);

  fs.appendFileSync(file, user('2026-01-01T00:01:00Z') + rec('m2', '2026-01-01T00:01:10Z', u(1000)));
  fs.appendFileSync(file, '{"type":"assistant","timestamp":"2026-01-01T00:02:00Z","message":{"id":"m3"'); // 还没写完的一行
  st = readTranscriptStats(file, 'sess');
  assert.equal(st.total, 310 + 1110);
  assert.equal(st.speed, 100);
  assert.equal(readTranscriptStats(file, 'sess').total, 310 + 1110); // 没有新的完整行：结果不变

  // 子代理：记录在 <会话记录名>/subagents/ 下，用量计入总数，但不影响速度
  const subDir = path.join(tmp, 'transcript', 'subagents');
  fs.mkdirSync(subDir, { recursive: true });
  const sub = path.join(subDir, 'agent-a.jsonl');
  fs.writeFileSync(sub, user('2026-01-01T00:03:00Z') + rec('a1', '2026-01-01T00:03:01Z', u(4000), { isSidechain: true }));
  st = readTranscriptStats(file, 'sess');
  assert.equal(st.total, 310 + 1110 + 4110);
  assert.equal(st.speed, 100);
  fs.appendFileSync(sub, rec('a2', '2026-01-01T00:03:30Z', u(90), { isSidechain: true }));
  fs.writeFileSync(path.join(subDir, 'agent-b.jsonl'), rec('b1', '2026-01-01T00:04:00Z', u(390), { isSidechain: true }));
  assert.equal(readTranscriptStats(file, 'sess').total, 310 + 1110 + 4110 + 200 + 500);

  // 状态文件丢了：从头读，结果一样
  fs.rmSync(path.join(tmp, 'moker-hud'), { recursive: true, force: true });
  assert.equal(readTranscriptStats(file, 'sess').total, 310 + 1110 + 4110 + 200 + 500);
  assert.equal(readTranscriptStats(path.join(tmp, 'missing.jsonl'), 'sess'), null);
});

test('git 结果缓存 5 秒', () => {
  const repo = path.join(tmp, 'repo');
  fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', '-b', 'first', repo]);
  assert.equal(core.getGit(repo).branch, 'first');
  execFileSync('git', ['-C', repo, 'checkout', '-q', '-b', 'second']);
  assert.equal(core.getGit(repo).branch, 'first');  // 缓存期内不重新查
  // 把缓存的时间改到 6 秒前：过期后重新查
  const dir = path.join(tmp, 'moker-hud');
  for (const name of fs.readdirSync(dir).filter((n) => n.startsWith('git-'))) {
    const file = path.join(dir, name), c = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...c, at: c.at - 6000 }));
  }
  assert.equal(core.getGit(repo).branch, 'second');
  assert.equal(core.getGit(path.join(tmp, 'not-a-repo-' + Date.now())), null);
});

test('清理：超过 7 天没更新的状态文件被删除，每天最多检查一次', () => {
  const dir = path.join(tmp, 'moker-hud');
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(path.join(dir, '.cleanup'), { force: true });
  const old = path.join(dir, 'old-session.json'), recent = path.join(dir, 'recent-session.json');
  fs.writeFileSync(old, '{}');
  fs.writeFileSync(recent, '{}');
  const eightDaysAgo = new Date(Date.now() - 8 * 86400e3);
  fs.utimesSync(old, eightDaysAgo, eightDaysAgo);
  core.cleanupState();
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.existsSync(recent), true);
  // 刚检查过：再放一个旧文件也不会马上删
  fs.writeFileSync(old, '{}');
  fs.utimesSync(old, eightDaysAgo, eightDaysAgo);
  core.cleanupState();
  assert.equal(fs.existsSync(old), true);
});

test('缓存方块：热 → 逐渐变淡 → 最后几分钟警示 → 失效变灰', () => {
  const nowSec = Number(process.env.MOKER_HUD_NOW) / 1000;
  const at = (min, ttl = '1h') => cacheState({ ttl, expires_at: nowSec + min * 60 });
  assert.deepEqual(at(60).rgb, [255, 110, 30]);
  assert.equal(at(30).level, 'hot');
  assert.ok(at(30).rgb[0] < at(60).rgb[0] && at(30).rgb[0] > at(6).rgb[0]); // 越久越淡
  assert.equal(at(5).level, 'warn');
  assert.equal(at(0.5).level, 'warn');
  assert.equal(at(0).level, 'cold');
  assert.equal(at(-10).level, 'cold');
  assert.equal(at(4, '5m').level, 'hot');   // 缓存只有 5 分钟时，提醒时段是最后 1 分钟
  assert.equal(at(0.9, '5m').level, 'warn');
  // 每 1% 一档颜色，100 档各不相同
  const colors = new Set();
  for (let p = 1; p <= 100; p++) colors.add(cacheState({ ttl: '100s', expires_at: nowSec + p - 0.5 }).rgb.join(','));
  assert.equal(colors.size >= 80, true); // 最后 20% 是警示色，占 1 档；其余 80 档互不相同
  assert.equal(new Set(Array.from({ length: 100 }, (_, i) => cacheState({ ttl: '1000h', expires_at: nowSec + (i + 0.5) * 36000 }).rgb.join(','))).size, 100);
  assert.equal(cacheState(undefined), null);
  assert.equal(cacheState({ ttl: '1h' }), null);
  assert.equal(cacheSquare(undefined), '');
  assert.equal(visualWidth(cacheSquare({ ttl: '1h', expires_at: nowSec + 600 })), 3); // 徽章 1 格 + 方块 2 格
});

test('超速判定：已用比例超过已过时间比例才算；窗口前 5% 不判定', () => {
  const H5 = 5 * 3600;
  assert.equal(paceOf(40, 50, H5), null);            // 时间过了 50%，用了 40%：没超速
  assert.equal(paceOf(50, 50, H5), null);            // 正好踩在节奏上
  assert.equal(paceOf(30, 97, H5), null);            // 才过了 3%，不判定
  assert.equal(paceOf(30, null, H5), null);
  // 时间过了 50%（2.5 小时）用了 80%：照这个速度再过 37.5 分钟用完
  assert.equal(Math.round(paceOf(80, 50, H5).etaSec), 2250);
  assert.equal(paceOf(100, 20, H5).etaSec, 0);       // 已经用完
  // 按目前速度用完的时间一定早于重置时间
  for (let used = 1; used < 100; used++) {
    for (let rem = 0; rem <= 95; rem++) {
      const p = paceOf(used, rem, H5);
      assert.equal(p != null, used > 100 - rem);
      if (p) assert.ok(p.etaSec < (H5 * rem) / 100 + 1e-6);
    }
  }
});

test('时长格式', () => {
  assert.equal(fmtDuration(20), '1m');
  assert.equal(fmtDuration(2250), '38m');
  assert.equal(fmtDuration(3600), '1h');
  assert.equal(fmtDuration(7800), '2h10m');
  assert.equal(fmtDuration(86400), '1d');
  assert.equal(fmtDuration(86400 * 3 + 3600 * 4), '3d4h');
});

test('超速时徽章变红', () => {
  assert.notEqual(badge('h5', true), badge('h5'));
  assert.ok(badge('h5', true).includes('38;2;255;70;90m'));
});

test('横线：提醒文字靠右，放不下时先让位给会话数据', () => {
  const stats = ['$1.23', '266K tok', '62 t/s'], warn = '5H 约 40m 后用完';
  const wide = plain(rule(100, stats, warn));
  assert.equal(visualWidth(wide), 100);
  assert.ok(wide.includes('$1.23') && wide.endsWith(`▪ ${warn} ▪━━`));
  const narrow = plain(rule(45, stats, warn));
  assert.ok(narrow.includes('62 t/s') && !narrow.includes('用完'));
  for (let w = 1; w <= 140; w++) assert.equal(visualWidth(rule(w, stats, warn)), w);
  assert.ok(plain(rule(60, [], warn)).includes(warn));
  // 再窄：会话数据从后往前去掉
  const w30 = plain(rule(30, stats, warn));
  assert.ok(w30.includes('266K tok') && !w30.includes('t/s'));
  const w16 = plain(rule(16, stats, warn));
  assert.ok(w16.includes('$1.23') && !w16.includes('tok'));
  assert.equal(plain(rule(8, stats, warn)), '━'.repeat(8));
});
