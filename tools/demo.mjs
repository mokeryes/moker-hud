#!/usr/bin/env node
// 在终端里检查状态栏的实际显示：node tools/demo.mjs
// 用同一组数值分别以"自定义字体"和"标准字符回退"两种方式调用真实的状态栏脚本。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cacheSquare, cacheState } from '../lib/core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'claude', 'moker-claude-hud.mjs');
const now = Math.floor(Date.now() / 1000);
// 演示用的是假数据：状态文件（用量历史等）写到一个临时目录里，不能混进真实的那一份
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'moker-hud-demo-'));
process.on('exit', () => fs.rmSync(sandbox, { recursive: true, force: true }));

function render({ ctx, u5, r5, u7, r7, cache = 55 }, font, columns) {
  const input = {
    session_name: 'hud-dev',
    model: { display_name: 'Fable 5.2' },
    effort: { level: 'medium' },
    workspace: { current_dir: root },
    context_window: { used_percentage: ctx },
    // cache：提示缓存还剩多少分钟（缓存寿命按 1 小时算），0 或负数表示已失效
    prompt_cache: { ttl: '1h', expires_at: now + Math.round(cache * 60) },
    cost: { total_cost_usd: 1.23 },
    rate_limits: {
      five_hour: { used_percentage: u5, resets_at: now + Math.round((r5 / 100) * 5 * 3600) },
      seven_day: { used_percentage: u7, resets_at: now + Math.round((r7 / 100) * 7 * 86400) },
    },
  };
  return execFileSync(process.execPath, [script], {
    input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, TMPDIR: sandbox, MOKER_HUD_FONT: font ? '1' : '0', COLUMNS: String(columns || process.stdout.columns || 100) },
  });
}

const title = (s) => console.log(`\n\x1b[1m${s}\x1b[0m`);
const cases = [
  ['正常节奏  5H 用 42% 剩 50% │ 7D 用 30% 剩 60% │ 缓存刚回满', { ctx: 17, u5: 42, r5: 50, u7: 30, r7: 60, cache: 60 }],
  ['刚开始    5H 用 1% 剩 97% │ 7D 用 14% 剩 37% │ 缓存剩 30 分钟', { ctx: 3, u5: 1, r5: 97, u7: 14, r7: 37, cache: 30 }],
  ['没用过    5H 用 0% 剩 100% │ 7D 用 0% 剩 100% │ 缓存剩 8 分钟', { ctx: 0, u5: 0, r5: 100, u7: 0, r7: 100, cache: 8 }],
  ['用得猛    5H 用 70% 剩 60% │ 7D 用 85% 剩 40% │ 缓存剩 3 分钟', { ctx: 60, u5: 70, r5: 60, u7: 85, r7: 40, cache: 3 }],
  ['快用完    5H 用 97% 剩 12% │ 7D 用 99% 剩 3% │ 缓存已失效', { ctx: 100, u5: 97, r5: 12, u7: 99, r7: 3, cache: -1 }],
];

for (const font of [true, false]) {
  title(font ? '━━ 自定义字体（Moker HUD）━━' : '━━ 标准字符回退（没装字体时的样子）━━');
  for (const [name, v] of cases) {
    console.log(`\x1b[38;2;110;125;145m${name}\x1b[0m`);
    process.stdout.write(render(v, font));
  }
}

title('━━ 每 1% 的变化（自定义字体，上下文与 5H 用量 9% → 16%，5H 剩余 91% → 84%）━━');
for (let p = 9; p <= 16; p++) process.stdout.write(render({ ctx: p, u5: p, r5: 100 - p, u7: 30, r7: 60 }, true));
console.log('');

title('━━ 不同的终端宽度：三个条平分模型名之外的宽度；放不下时依次收起 7D、缓存方块、5H ━━');
for (const columns of [130, 100, 78, 64, 50, 36]) {
  console.log(`\x1b[38;2;110;125;145m终端 ${columns} 列\x1b[0m`);
  process.stdout.write(render({ ctx: 37, u5: 70, r5: 60, u7: 30, r7: 60, cache: 40 }, true, columns));
}

title('━━ 缓存方块的颜色（缓存寿命 1 小时，从刚回满到失效，每 1% 一档）━━');
{
  const sq = (min) => {
    const st = cacheState({ ttl: '1h', expires_at: Date.now() / 1000 + min * 60 });
    return `\x1b[38;2;${st.rgb.join(';')}m`;
  };
  // 一格 = 1%：左边是刚回满（100%），往右逐渐变淡，最后 5 分钟是警示色，最右一格是失效
  let strip = '';
  for (let p = 100; p >= 1; p--) strip += `${sq((p - 0.5) * 0.6)}█`;
  console.log(`${strip}${sq(-1)}█\x1b[0m`);
  console.log('\x1b[38;2;110;125;145m100%                     75%                      50%                      25%              警示 ↑  ↑ 失效\x1b[0m\n');
  for (const [label, min] of [['刚回满      ', 60], ['剩 45 分钟  ', 45], ['剩 30 分钟  ', 30], ['剩 15 分钟  ', 15], ['剩 6 分钟   ', 6], ['剩 5 分钟   ', 5], ['剩 1 分钟   ', 1], ['已失效      ', -1]]) {
    console.log(`\x1b[38;2;110;125;145m${label}\x1b[0m${cacheSquare({ ttl: '1h', expires_at: Date.now() / 1000 + (min === 60 ? 59.9 : min === 5 ? 4.9 : min) * 60 })}`);
  }
}

