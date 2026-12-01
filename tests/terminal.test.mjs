// 终端判断和预制字体的挑选（lib/terminal.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cellOf, detectTerminal, multiplexer, pickVariant, useFont, writeConfig } from '../lib/terminal.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const variants = JSON.parse(fs.readFileSync(path.join(root, 'font', 'metrics.json'), 'utf8')).variants;

test('认终端：TERM_PROGRAM 优先，其次各终端自己的变量', () => {
  assert.equal(detectTerminal({ TERM_PROGRAM: 'Apple_Terminal' }), 'apple-terminal');
  assert.equal(detectTerminal({ TERM_PROGRAM: 'iTerm.app' }), 'iterm2');
  assert.equal(detectTerminal({ TERM_PROGRAM: 'ghostty' }), 'ghostty');
  assert.equal(detectTerminal({ KITTY_WINDOW_ID: '1' }), 'kitty');
  assert.equal(detectTerminal({ WT_SESSION: 'x' }), 'windows-terminal');
  assert.equal(detectTerminal({ ALACRITTY_WINDOW_ID: '1' }), 'alacritty');
  // 从 Ghostty 里启动的 VS Code：Ghostty 的变量被带了过去，但 TERM_PROGRAM 是 VS Code 自己设的
  assert.equal(detectTerminal({ TERM_PROGRAM: 'vscode', GHOSTTY_RESOURCES_DIR: '/x' }), 'vscode');
  assert.equal(detectTerminal({}), null);
});

test('认终端：在复用器里说不准外层是谁，只有安装工具才去猜', () => {
  const env = { TERM_PROGRAM: 'herdr', GHOSTTY_RESOURCES_DIR: '/x' };
  assert.equal(multiplexer(env), 'herdr');
  assert.equal(detectTerminal(env), null);
  assert.equal(detectTerminal(env, { guess: true }), 'ghostty');
  assert.equal(detectTerminal({ TMUX: '/tmp/x', TERM_PROGRAM: 'iTerm.app' }), null);
});

test('用不用自带字体：按终端决定', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'moker-hud-term-'));
  const env = (extra) => ({ XDG_CONFIG_HOME: path.join(home, '.config'), ...extra });
  // 环境变量直接指定
  assert.equal(useFont(env({ MOKER_HUD_FONT: '1' }), home), true);
  assert.equal(useFont(env({ MOKER_HUD_FONT: '0', TERM_PROGRAM: 'ghostty' }), home), false);
  // 什么都没装
  assert.equal(useFont(env({ TERM_PROGRAM: 'ghostty' }), home), false);
  // 旧版本装的：有字体文件、没有记录。用不了字体的终端和 WSL 里的 Windows Terminal 不用，其余照旧
  fs.mkdirSync(path.join(home, 'Library', 'Fonts'), { recursive: true });
  fs.writeFileSync(path.join(home, 'Library', 'Fonts', 'MokerHud.ttf'), '');
  assert.equal(useFont(env({ TERM_PROGRAM: 'ghostty' }), home), true);
  assert.equal(useFont(env({ TERM_PROGRAM: 'Apple_Terminal' }), home), false);
  assert.equal(useFont(env({ ALACRITTY_WINDOW_ID: '1' }), home), false);
  assert.equal(useFont(env({ WT_SESSION: 'x' }), home, 'linux'), false);
  assert.equal(useFont(env({ TERM_PROGRAM: 'herdr' }), home), true);
  // 有记录：只有配置过的终端用；认不出终端时，有任何一个配置过就用
  writeConfig({ terminals: { ghostty: { family: 'Moker HUD' } } }, env({}), home);
  assert.equal(useFont(env({ TERM_PROGRAM: 'ghostty' }), home), true);
  assert.equal(useFont(env({ TERM_PROGRAM: 'iTerm.app' }), home), false);
  assert.equal(useFont(env({ TERM_PROGRAM: 'Apple_Terminal' }), home), false);
  assert.equal(useFont(env({ TERM_PROGRAM: 'herdr' }), home), true);
  writeConfig({ terminals: {} }, env({}), home);
  assert.equal(useFont(env({ TERM_PROGRAM: 'ghostty' }), home), false);
  assert.equal(useFont(env({ TERM_PROGRAM: 'herdr' }), home), false);
  fs.rmSync(home, { recursive: true, force: true });
});

test('预制字体：清单里的文件都在，字体名各不相同', () => {
  for (const v of variants) assert.ok(fs.statSync(path.join(root, 'font', v.file)).size > 1000, v.file);
  assert.equal(new Set(variants.map((v) => v.family)).size, variants.length);
  assert.equal(variants[0].family, 'Moker HUD');
});

test('预制字体：按字符格挑最接近的一份', () => {
  const pick = (m, sw, sh) => { const r = pickVariant(variants, cellOf(m, sw, sh)); return [r.variant.id, r.fit]; };
  assert.deepEqual(pick({ upm: 1000, ascent: 1020, descent: -300, lineGap: 0, advance: 600 }), ['default', 'exact']);
  // Hack 和 DejaVu Sans Mono 的字符格跟 Menlo 一样
  assert.deepEqual(pick({ upm: 2048, ascent: 1901, descent: -483, lineGap: 0, advance: 1233 }), ['menlo', 'exact']);
  // Monaco 的行间距不是 0：上下各分一半
  assert.deepEqual(pick({ upm: 2048, ascent: 2048, descent: -512, lineGap: 171, advance: 1229 }), ['monaco', 'exact']);
  // 同一个名字有两种字符格：官方发布的 Fira Code 和 Google Fonts 上的
  assert.deepEqual(pick({ upm: 1950, ascent: 1800, descent: -600, lineGap: 0, advance: 1200 }), ['fira-code', 'exact']);
  assert.deepEqual(pick({ upm: 2000, ascent: 1980, descent: -644, lineGap: 0, advance: 1200 }), ['fira-code-gf', 'exact']);
  // 表里没有、但很接近的（Red Hat Mono）；差得远的
  assert.deepEqual(pick({ upm: 1000, ascent: 1018, descent: -305, lineGap: 0, advance: 600 }), ['default', 'close']);
  assert.equal(pick({ upm: 1000, ascent: 1200, descent: -400, lineGap: 0, advance: 700 })[1], 'approximate');
  // 用户在终端里把行距调大了 10%：按调过之后的格子挑
  assert.notDeepEqual(pick({ upm: 1000, ascent: 1020, descent: -300, lineGap: 0, advance: 600 }, 1, 1.1), ['default', 'exact']);
});
