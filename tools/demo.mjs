#!/usr/bin/env node
// 在终端里检查进度条的实际显示：node tools/demo.mjs
// 用同一组数值分别以"自定义字体"和"标准字符回退"两种方式调用真实的状态栏脚本。
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'claude', 'moker-claude-hud.mjs');
const now = Math.floor(Date.now() / 1000);

function render({ ctx, u5, r5, u7, r7 }, font) {
  const input = {
    session_name: 'hud-dev',
    model: { display_name: 'Fable 5.2' },
    effort: { level: 'medium' },
    workspace: { current_dir: root },
    context_window: { used_percentage: ctx },
    rate_limits: {
      five_hour: { used_percentage: u5, resets_at: now + Math.round((r5 / 100) * 5 * 3600) },
      seven_day: { used_percentage: u7, resets_at: now + Math.round((r7 / 100) * 7 * 86400) },
    },
  };
  return execFileSync(process.execPath, [script], {
    input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, MOKER_HUD_FONT: font ? '1' : '0' },
  });
}

const title = (s) => console.log(`\n\x1b[1m${s}\x1b[0m`);
const cases = [
  ['正常节奏  5H 用 42% 剩 50% │ 7D 用 30% 剩 60%', { ctx: 17, u5: 42, r5: 50, u7: 30, r7: 60 }],
  ['刚开始    5H 用 1% 剩 97% │ 7D 用 14% 剩 37%', { ctx: 3, u5: 1, r5: 97, u7: 14, r7: 37 }],
  ['没用过    5H 用 0% 剩 100% │ 7D 用 0% 剩 100%', { ctx: 0, u5: 0, r5: 100, u7: 0, r7: 100 }],
  ['超速      5H 用 70% 剩 60% │ 7D 用 85% 剩 40%', { ctx: 60, u5: 70, r5: 60, u7: 85, r7: 40 }],
  ['快用完    5H 用 97% 剩 12% │ 7D 用 99% 剩 3%', { ctx: 100, u5: 97, r5: 12, u7: 99, r7: 3 }],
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
