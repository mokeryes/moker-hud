// 和终端有关的判断，状态栏脚本和安装工具共用：
//   · 现在是在哪个终端里（看环境变量）
//   · 这个终端能不能显示自带字体里的字符（安装时配置好的终端才能）
//   · 终端的主字体该配哪一份预制字体（比字符格，取最接近的）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 自带字体可能装在这些目录里（相对于用户主目录）：macOS / Linux / Linux 旧位置 / Windows
export const FONT_DIRS = [['Library', 'Fonts'], ['.local', 'share', 'fonts'], ['.fonts'], ['AppData', 'Local', 'Microsoft', 'Windows', 'Fonts']];

// 没法把一段字符交给指定字体的终端：只能用标准字符画法
export const NO_FONT_TERMINALS = new Set(['apple-terminal', 'alacritty']);

const TERM_PROGRAM = {
  apple_terminal: 'apple-terminal', 'iterm.app': 'iterm2', ghostty: 'ghostty', vscode: 'vscode', wezterm: 'wezterm', tabby: 'tabby',
};
const MULTIPLEXERS = new Set(['tmux', 'screen', 'zellij', 'herdr']);

// 终端复用器把外层终端挡住了：里面的环境变量是复用器启动时留下的，换一个终端接上来也不会变
export function multiplexer(env = process.env) {
  if (env.TMUX) return 'tmux';
  if (env.STY) return 'screen';
  if (env.ZELLIJ) return 'zellij';
  const tp = String(env.TERM_PROGRAM || '').toLowerCase();
  return MULTIPLEXERS.has(tp) ? tp : null;
}

// 现在是在哪个终端里。认不出来返回 null。
// 在复用器里默认也返回 null（外层是哪个终端说不准）；guess 为 true 时照样按留下来的环境变量猜一个，安装工具用它给出建议。
// TERM_PROGRAM 排在前面：从一个终端里启动另一个终端时，前一个终端自己的变量会被带过去，TERM_PROGRAM 则每个终端都会重设
export function detectTerminal(env = process.env, { guess = false } = {}) {
  if (!guess && multiplexer(env)) return null;
  const tp = TERM_PROGRAM[String(env.TERM_PROGRAM || '').toLowerCase()];
  if (tp) return tp;
  if (env.KITTY_WINDOW_ID || env.TERM === 'xterm-kitty') return 'kitty';
  if (env.WT_SESSION) return 'windows-terminal';
  if (env.ALACRITTY_WINDOW_ID || env.ALACRITTY_SOCKET || env.TERM === 'alacritty') return 'alacritty';
  if (env.GHOSTTY_RESOURCES_DIR || env.TERM === 'xterm-ghostty') return 'ghostty';
  if (env.ITERM_SESSION_ID) return 'iterm2';
  if (env.WEZTERM_EXECUTABLE) return 'wezterm';
  return null;
}

// 安装工具记下的东西：哪些终端已经配置成使用自带字体，各自用的是哪一份
export function configFile(env = process.env, home = os.homedir()) {
  const base = env.XDG_CONFIG_HOME || (process.platform === 'win32' && env.APPDATA) || path.join(home, '.config');
  return path.join(base, 'moker-hud', 'terminals.json');
}
export function readConfig(env = process.env, home = os.homedir()) {
  try {
    const c = JSON.parse(fs.readFileSync(configFile(env, home), 'utf8'));
    return c && typeof c === 'object' && c.terminals && typeof c.terminals === 'object' ? c : null;
  } catch { return null; }
}
export function writeConfig(config, env = process.env, home = os.homedir()) {
  const file = configFile(env, home);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return file;
}

const fontInstalled = (home) => FONT_DIRS.some((d) => {
  try { return fs.readdirSync(path.join(home, ...d)).some((n) => /^MokerHud.*\.ttf$/i.test(n)); } catch { return false; }
});

// 这一次要不要用自带字体里的字符来画。
//   · MOKER_HUD_FONT=1 / 0 直接指定。
//   · 认得出终端：安装时给它配置过才用。（旧版本安装的没有这份记录：装着字体、而且不是用不了字体的终端就用。）
//   · 认不出终端（比如在复用器里）：有任何一个终端配置过就用。
export function useFont(env = process.env, home = os.homedir(), platform = process.platform) {
  if (env.MOKER_HUD_FONT === '1') return true;
  if (env.MOKER_HUD_FONT === '0') return false;
  const config = readConfig(env, home), id = detectTerminal(env);
  if (!config) {
    if (!fontInstalled(home)) return false;
    // WSL：字体装在 Linux 这边，画字的是 Windows 那边的终端，看不到它
    if (id === 'windows-terminal' && platform === 'linux') return false;
    return !NO_FONT_TERMINALS.has(id);
  }
  const names = Object.keys(config.terminals);
  return id ? names.includes(id) : names.length > 0;
}

// 字符格：宽、基线以上、基线以下，都以字号为单位。行间距上下各分一半；scaleW / scaleH 是用户在终端里调的字距和行距倍数
export function cellOf(m, scaleW = 1, scaleH = 1) {
  const upm = m.upm, gap = (m.line_gap ?? m.lineGap ?? 0) / 2;
  let up = (m.ascent + gap) / upm, down = (-m.descent + gap) / upm;
  const extra = (up + down) * (scaleH - 1);
  up += extra / 2; down += extra / 2;
  return { w: (m.advance / upm) * scaleW, up, down, h: up + down };
}

// 给一个主字体的字符格挑最接近的预制字体。distance 是三项里差得最多的那一项（以字号为单位）；
// fit：exact（差不到 0.5%）、close（3% 以内，肉眼基本看不出）、approximate（更远，徽章和时间线会有可见的偏差）
export function pickVariant(variants, cell) {
  let best = null;
  for (const v of variants) {
    const c = cellOf(v.metrics);
    const distance = Math.max(Math.abs(c.w - cell.w), Math.abs(c.up - cell.up), Math.abs(c.down - cell.down));
    if (!best || distance < best.distance) best = { variant: v, distance };
  }
  if (!best) return null;
  return { ...best, fit: best.distance < 0.005 ? 'exact' : best.distance <= 0.03 ? 'close' : 'approximate' };
}
