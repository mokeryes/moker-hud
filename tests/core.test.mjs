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
process.env.MOKER_HUD_LOGOS = ''; // 不受本机彩蛋设置的影响
process.env.MOKER_HUD_LANG = 'zh';
process.env.MOKER_HUD_NOW = String(Date.UTC(2026, 0, 1));
const core = await import('../lib/core.mjs');
const { BARS, toEighths, usageBar, timeBar, visualWidth, parseModelAndVendor, getRemainingTimePct,
  readTranscriptStats, fmtTokens, fmtUSD, fmtCNY, cacheState, cacheSquare, badge, burnSpeed, tachColor, spread, chip } = core;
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
  assert.equal(name({ display_name: 'Gemini 4 Argon (Medium)', id: 'gemini-4-argon-medium' }), '4 Argon');
  assert.equal(name({ display_name: 'Gemini 4 Carbon (Medium)', id: 'gemini-4-carbon-medium' }), '4 Carbon');
  assert.equal(parseModelAndVendor({ model: { display_name: 'Orchestrator (Carbon)' } }).isGemini, true);
  assert.equal(parseModelAndVendor({ model: { display_name: 'Orchestrator (Hydrogen)' } }).isGemini, true);
  assert.equal(parseModelAndVendor({ model: { display_name: 'Gemini 3 Pro (High)' } }).logoGlyph, '\ue146\ue147\ue148');
  assert.equal(parseModelAndVendor({ model: { id: 'gpt-6.2-sol', display_name: 'GPT-6.2 Sol' } }).logoGlyph, '\ue149\ue14a\ue14b');
  const grok = parseModelAndVendor({ model: { id: 'grok-5-fast', display_name: 'Grok 5 Fast' } });
  assert.equal(grok.logoGlyph, '\ue14c\ue14d\ue14e');
  assert.equal(grok.shortName, '5 Fast');
  assert.equal(parseModelAndVendor({ model: { id: 'grok-5', display_name: 'Grok 5' } }).shortName, '5');
  const mm = parseModelAndVendor({ model: { id: 'MiniMax-M4', display_name: 'MiniMax-M4' } });
  assert.equal(mm.logoGlyph, '\ue152\ue153\ue154');
  assert.equal(mm.logoChar, '≈');
  assert.deepEqual(mm.logoRGB, [244, 65, 92]);
  assert.equal(mm.shortName, 'M4');
  assert.equal(parseModelAndVendor({ model: { id: 'MiniMax-M2' } }).shortName, 'M2');
  const ds = parseModelAndVendor({ model: { id: 'deepseek-chat', display_name: 'DeepSeek Chat' } });
  assert.equal(ds.logoGlyph, '\ue155\ue156\ue157');
  assert.equal(ds.logoChar, '✦');
  assert.deepEqual(ds.logoRGB, [77, 107, 254]);
  assert.equal(ds.shortName, 'Chat');
  assert.equal(parseModelAndVendor({ model: { id: 'deepseek-reasoner' } }).shortName, 'Reasoner');
  assert.equal(parseModelAndVendor({ model: { id: 'deepseek/deepseek-chat' } }).shortName, 'Chat');
  // 回归：omp 的真实模型 deepseek-v4-pro / deepseek-flash 里带 "pro" / "flash"，
  // 必须判成 DeepSeek 而不是被 Gemini 的通用词误认
  const pro = parseModelAndVendor({ model: { id: 'deepseek-v4-pro', display_name: 'DeepSeek-V4-Pro' } });
  assert.equal(pro.isGemini, false);
  assert.equal(pro.logoGlyph, '\ue155\ue156\ue157');
  assert.deepEqual(pro.logoRGB, [77, 107, 254]);
  // 模型名与官方一致：DeepSeek-V4-Pro → V4 Pro，DeepSeek-V4.1-Flash → V4.1 Flash
  assert.equal(pro.shortName, 'V4 Pro');
  assert.equal(parseModelAndVendor({ model: { id: 'deepseek-v4-pro' } }).shortName, 'V4 Pro');
  const flash = parseModelAndVendor({ model: { id: 'deepseek-flash', display_name: 'DeepSeek-V4.1-Flash' } });
  assert.equal(flash.isGemini, false);
  assert.equal(flash.shortName, 'V4.1 Flash');
});

test('国产模型判成人民币计费', () => {
  for (const id of ['deepseek-v4-pro', 'MiniMax-M4', 'moonshot-v1-32k', 'kimi-k2', 'qwen-max', 'glm-4-plus']) {
    assert.equal(parseModelAndVendor({ model: { id } }).isDomestic, true, id);
  }
  for (const id of ['claude-opus-4-5', 'gpt-6.2-sol', 'grok-5-fast', 'gemini-3-pro']) {
    assert.equal(parseModelAndVendor({ model: { id } }).isDomestic, false, id);
  }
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
  assert.equal(getRemainingTimePct(undefined, 18000, 9000), 50); // agy 的 reset_in_seconds
  assert.equal(getRemainingTimePct(nowSec + 9000, 18000, 0), null);
});

test('数字格式', () => {
  assert.equal(fmtTokens(999), '999');
  assert.equal(fmtTokens(1500), '1.5K');
  assert.equal(fmtTokens(266000), '266K');
  assert.equal(fmtTokens(1234567), '1.2M');
  assert.equal(fmtUSD(1.234), '$1.23');
  assert.equal(fmtUSD(123.4), '$123');
  assert.equal(fmtCNY(1.234), '¥1.23');
  assert.equal(fmtCNY(123.4), '¥123');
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

test('转速表：倍速 = 最近的消耗速度 ÷ 刚好撑到重置的速度', () => {
  const H5 = 5 * 3600, t0 = Date.UTC(2026, 0, 1);
  const histFile = core.usageHistoryFile('default');
  const at = (sec) => { process.env.MOKER_HUD_NOW = String(t0 + sec * 1000); };
  fs.rmSync(histFile, { force: true });

  // 历史不够长：退回整个窗口的平均速度。过了 50%（剩 50%），用了 25%：平均每小时 10%，剩下 2.5 小时要用 75%，可持续的是每小时 30%
  at(0);
  assert.ok(Math.abs(burnSpeed('h5', 25, 50, H5) - (10 / 30)) < 1e-9);
  // 5 分钟后用到了 30%：最近每小时 60%，可持续的是 70% / (2.5h - 5min) ≈ 每小时 28.97%
  at(300);
  const rem = 50 - (300 / H5) * 100;
  const s = burnSpeed('h5', 30, rem, H5);
  assert.ok(Math.abs(s - 60 / (70 / ((H5 * rem) / 100 / 3600))) < 1e-6, String(s));
  // 之后一直没再用：10 分钟的时间窗口里用量没变，速度回到 0
  at(300 + 660);
  burnSpeed('h5', 30, rem - 10, H5);
  at(300 + 1320);
  assert.equal(burnSpeed('h5', 30, rem - 20, H5), 0);
  // 用量变小 = 窗口重置：旧历史作废，不会算出负的速度
  at(300 + 1400);
  assert.ok(burnSpeed('h5', 2, 99, H5) >= 0);
  assert.equal(JSON.parse(fs.readFileSync(histFile, 'utf8')).h5.hist.length, 1);
  // 边界
  assert.equal(burnSpeed('h5', 100, 40, H5), Infinity);
  assert.equal(burnSpeed('h5', 50, null, H5), 0);
  assert.equal(burnSpeed('d7', 0, 100, 7 * 86400), 0);
  process.env.MOKER_HUD_NOW = String(t0);
});

test('转速表的颜色：越快越鲜艳，2 倍速以上不再变', () => {
  assert.deepEqual(tachColor(0), [55, 140, 130]);
  assert.deepEqual(tachColor(2), [255, 45, 105]);
  assert.deepEqual(tachColor(Infinity), [255, 45, 105]);
  assert.notDeepEqual(tachColor(0.5), tachColor(1));
  assert.ok(badge('h5', [1, 2, 3]).includes('38;2;1;2;3m'));
  assert.ok(badge('h5').includes('38;2;192;132;252m'));
});

test('均匀分布：最左贴左、最右贴右、空隙相等，总宽等于给定宽度', () => {
  const units = ['aaaa', 'bb', 'cccccc', 'd'];
  for (let w = 30; w <= 200; w++) {
    const { line, at, width } = spread(units, w);
    assert.equal(visualWidth(line), w);
    assert.equal(width, w);
    assert.equal(at[0], 0);
    assert.equal(at[3], w - 1);
    const gaps = [at[1] - 4, at[2] - at[1] - 2, at[3] - at[2] - 6];
    assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1);
  }
  // 放不下时保持最小空隙，由调用方决定收起哪些
  assert.equal(spread(units, 5).width, 13 + 3 * 2);
  assert.equal(spread(units, 0).line, 'aaaa  bb  cccccc  d');
  assert.equal(spread(['only'], 40).line, 'only');
});

test('内容块：彩色图标 + 深色底的正文', () => {
  const c = chip('✳', [251, 146, 60], [['', 'Fable 5.2'], ['', ''], ['', 'M']]);
  assert.equal(plain(c), ' ✳  Fable 5.2M ');
  assert.ok(c.startsWith('\x1b[48;2;251;146;60m'));
});

test('条长分两档：5H 是 5 的倍数、7D 是 7 的倍数，每段是整数格；间隔约为条长的 0.382 倍', () => {
  assert.equal(core.BAR_TIERS.length, 2);
  for (const { gap, bars } of core.BAR_TIERS) {
    assert.equal(bars.h5.w, bars.h5.seg * 5);
    assert.equal(bars.d7.w, bars.d7.seg * 7);
    assert.equal(gap, Math.round(((bars.ctx.w + bars.h5.w + bars.d7.w) / 3) * 0.382));
    assert.equal(core.visualWidth(core.timeBar(100, bars.h5)), bars.h5.w);
  }
  assert.deepEqual(['ctx', 'h5', 'd7'].map((k) => core.BAR_TIERS[0].bars[k].w), [20, 20, 21]);
  assert.equal(core.BAR_TIERS[1].bars, core.BARS);
});

test('agy 的计价：按模型 id 前缀取官方标价，表里没有的模型返回 null', () => {
  const { agyCost } = core;
  const u = { input_tokens: 1e6, output_tokens: 1e6, cache_read_tokens: 1e6 };
  assert.equal(agyCost({ ...u, model: 'gemini-4-argon-medium' }), 24.2);
  assert.equal(agyCost({ ...u, model: 'gemini-4-carbon-high' }), 24.2);
  assert.equal(agyCost({ ...u, model: 'gemini-4-neon-high' }), 18.15);
  assert.equal(agyCost({ ...u, model: 'gemini-4-hydrogen-tiered-high' }), 9.075);
  assert.equal(agyCost({ ...u, model: 'gemini-3.8-flash-high' }), 4.575);
  assert.equal(agyCost({ ...u, model: 'claude-opus-5-5-high' }), 24.2);
  assert.equal(agyCost({ ...u, model: 'unknown' }), null);
  assert.equal(agyCost(u), null);
});

test('界面语言：MOKER_HUD_LANG 优先，其次 LANG 等变量；英文的“多久以前”', () => {
  const ago = (env, sec) => execFileSync(process.execPath, ['--input-type=module', '-e', `import('${new URL('../lib/core.mjs', import.meta.url).href}').then((m) => process.stdout.write(m.fmtAgo(${sec})))`],
    { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, ...env } });
  assert.equal(ago({ MOKER_HUD_LANG: 'en' }, 30), 'just now');
  assert.equal(ago({ MOKER_HUD_LANG: 'en' }, 200), '3m ago');
  assert.equal(ago({ MOKER_HUD_LANG: 'en' }, 7300), '2h ago');
  assert.equal(ago({ MOKER_HUD_LANG: 'en' }, 200000), '2d ago');
  assert.equal(ago({ MOKER_HUD_LANG: 'zh' }, 200), '3 分钟前');
  assert.equal(ago({ LANG: 'zh_CN.UTF-8' }, 200), '3 分钟前');
  assert.equal(ago({ MOKER_HUD_LANG: 'en', LANG: 'zh_CN.UTF-8' }, 200), '3m ago'); // 直接指定的优先
});

test('转速表：不同的额度各记各的历史，互不影响', () => {
  const D7 = 7 * 86400, t0 = Date.UTC(2026, 0, 2), reset = t0 + 3 * 86400e3;
  const at = (sec) => { process.env.MOKER_HUD_NOW = String(t0 + sec * 1000); };
  const rem = (sec) => ((reset - (t0 + sec * 1000)) / 1000 / D7) * 100;
  for (const scope of ['omp:openai-codex:a', 'omp:xai-oauth:b', 'alone']) fs.rmSync(core.usageHistoryFile(scope), { force: true });
  // ChatGPT 的周额度 20%、Grok 的 70%，交替采样两个小时，两边都没再用
  for (let sec = 0; sec <= 7200; sec += 600) {
    at(sec);
    burnSpeed('d7', 20, rem(sec), D7, { scope: 'omp:openai-codex:a', resetAt: reset });
    burnSpeed('d7', 70, rem(sec), D7, { scope: 'omp:xai-oauth:b', resetAt: reset });
  }
  at(7800);
  // 各看各的历史：都是“最近没在用”。混在一起的话，20 → 70 会被当成两小时里用掉了 50%
  assert.equal(burnSpeed('d7', 20, rem(7800), D7, { scope: 'omp:openai-codex:a', resetAt: reset }), 0);
  assert.equal(burnSpeed('d7', 70, rem(7800), D7, { scope: 'omp:xai-oauth:b', resetAt: reset }), 0);
  // 对照：只有一份历史、数值来回跳的时候，确实会算出很高的速度
  fs.rmSync(core.usageHistoryFile('mixed'), { force: true });
  for (let sec = 0; sec <= 7200; sec += 600) { at(sec); burnSpeed('d7', 20, rem(sec), D7, { scope: 'mixed', resetAt: reset }); }
  at(7800);
  assert.ok(burnSpeed('d7', 70, rem(7800), D7, { scope: 'mixed', resetAt: reset }) > 1);
  process.env.MOKER_HUD_NOW = String(Date.UTC(2026, 0, 1));
});

test('转速表：重置时刻变了就是新的窗口，即使用量没有变小', () => {
  const H5 = 5 * 3600, t0 = Date.UTC(2026, 0, 3), scope = 'reset-test';
  const at = (sec) => { process.env.MOKER_HUD_NOW = String(t0 + sec * 1000); };
  fs.rmSync(core.usageHistoryFile(scope), { force: true });
  const reset1 = t0 + 1000e3;
  at(0); burnSpeed('h5', 40, 10, H5, { scope, resetAt: reset1 });
  at(600); burnSpeed('h5', 40, 6, H5, { scope, resetAt: reset1 + 3000 }); // 同一个窗口：时刻只差几秒
  assert.equal(JSON.parse(fs.readFileSync(core.usageHistoryFile(scope), 'utf8')).h5.hist.length, 2);
  // 新窗口，一上来就用到了 45%（比旧窗口最后一次还高）：旧历史不能接着用
  const reset2 = reset1 + H5 * 1000;
  at(1300);
  const s = burnSpeed('h5', 45, 99, H5, { scope, resetAt: reset2 });
  const rec = JSON.parse(fs.readFileSync(core.usageHistoryFile(scope), 'utf8')).h5;
  assert.equal(rec.hist.length, 1);
  assert.equal(rec.reset, reset2);
  // 速度按新窗口到目前为止的平均算：1% 的时间里用了 45%
  assert.ok(Math.abs(s - (45 / (H5 * 0.01)) / (55 / (H5 * 0.99))) < 1e-6, String(s));
  // 秒、毫秒、ISO 三种写法是同一个时刻
  assert.equal(core.resetAtMs(1767230000), 1767230000000);
  assert.equal(core.resetAtMs(1767230000000), 1767230000000);
  assert.equal(core.resetAtMs('2026-01-01T01:13:20.000Z'), 1767230000000);
  assert.equal(core.resetAtMs(undefined), null);
  process.env.MOKER_HUD_NOW = String(Date.UTC(2026, 0, 1));
});

test('git：worktree 很多时只跑少量 git 命令，只给会显示的那几个查状态；时间用完就停', { skip: process.platform === 'win32' }, () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'moker-hud-wt-')), repo = path.join(base, 'repo');
  const git = (dir, ...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: ['ignore', 'pipe', 'ignore'] });
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'init');
  for (let i = 1; i <= 12; i++) git(repo, 'worktree', 'add', '-q', '-b', `feat/wt-${String(i).padStart(2, '0')}`, path.join(base, `wt-${i}`));
  fs.writeFileSync(path.join(base, 'wt-1', 'a.txt'), 'x');   // 排在最前面的（会显示）有一个没提交的文件
  fs.writeFileSync(path.join(base, 'wt-12', 'a.txt'), 'x');  // 排在最后面的（不显示）也有
  git(path.join(base, 'wt-2'), 'commit', '-q', '--allow-empty', '-m', 'more');

  // 把 git 换成一个会记数的壳，数一数一共跑了几次
  const bin = path.join(base, 'bin'), log = path.join(base, 'calls');
  fs.mkdirSync(bin);
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\necho x >> "${log}"\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${oldPath}`;
  try {
    // 新建的可执行文件第一次运行可能很慢（macOS 会先检查它），先空跑一次，免得撞上查询里每条命令的限时
    execFileSync('git', ['--version'], { stdio: 'ignore' });
    fs.rmSync(log, { force: true });
    const calls = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).length; } catch { return 0; } };
    // 在主目录里：12 个 worktree 都是从 main 派出去的
    const main = core.queryGit(repo, Date.now() + 60000);
    assert.ok(calls() <= 12, `主目录跑了 ${calls()} 次 git`);
    assert.equal(main.children.length, 12);
    assert.deepEqual(main.children.slice(0, 3).map((c) => [c.branch, c.dirty, c.ahead]), [['feat/wt-01', 1, 0], ['feat/wt-02', 0, 1], ['feat/wt-03', 0, 0]]);
    assert.equal(main.children.at(-1).dirty, 0);            // 不显示的不去查
    assert.ok(main.children.every((c) => c.at > 0));        // 提交时间是一条命令批量问到的，每个都有
    // 在其中一个 worktree 里：上一层是 main，平级的 worktree 一个都不用算
    fs.rmSync(log, { force: true });
    const wt = core.queryGit(path.join(base, 'wt-5'), Date.now() + 60000);
    assert.ok(calls() <= 8, `worktree 里跑了 ${calls()} 次 git`);
    assert.deepEqual(wt.chain, ['main', 'feat/wt-05']);
    assert.equal(wt.children.length, 0);
    // 时间已经用完：一条 git 都不跑
    fs.rmSync(log, { force: true });
    assert.equal(core.queryGit(repo, Date.now() - 1), null);
    assert.equal(calls(), 0);
  } finally { process.env.PATH = oldPath; fs.rmSync(base, { recursive: true, force: true }); }
});

test('彩蛋：给 Gemini 换图标，默认不换，其他厂商不受影响', () => {
  const gemini = { model: { display_name: 'Gemini 3 Pro (High)' } }, claude = { model: { display_name: 'Fable 5.2' } };
  assert.equal(parseModelAndVendor(gemini).logoGlyph, '\ue146\ue147\ue148');
  process.env.MOKER_HUD_LOGOS = 'gemini=nailong';
  const egg = parseModelAndVendor(gemini);
  assert.equal(egg.logoGlyph, '\ue14f\ue150\ue151');
  assert.deepEqual(egg.logoRGB, [245, 200, 80]);
  assert.equal(egg.shortName, '3 Pro');
  assert.equal(parseModelAndVendor(claude).logoGlyph, '\ue11c\ue11d\ue11e');
  process.env.MOKER_HUD_LOGOS = 'gemini=unknown';   // 不认识的名字：照原样
  assert.equal(parseModelAndVendor(gemini).logoGlyph, '\ue146\ue147\ue148');
  process.env.MOKER_HUD_LOGOS = '';
  assert.equal(parseModelAndVendor(gemini).logoGlyph, '\ue146\ue147\ue148');
});
