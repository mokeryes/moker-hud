#!/usr/bin/env node
// moker-hud 的安装与适配工具（只用 Node，不依赖 shell，macOS / Linux / Windows 都能跑）。
//
//   node tools/setup.mjs auto [--terminal 名称]     一条命令做完能自动做的事，输出一份给 agent 读的清单（做了什么、备份在哪、还要用户做什么）
//   node tools/setup.mjs probe [--terminal 名称]    探测环境，输出 JSON：系统、终端、主字体和它的字符格、挑中的是哪一份预制字体
//   node tools/setup.mjs install                    安装默认字体，并把状态栏脚本接到 Claude Code / agy 的配置目录、把扩展接到 omp 的扩展目录
//   node tools/setup.mjs omp [--standard]           只把扩展接到 omp（oh-my-pi）的扩展目录；--standard 用标准字符绘制
//   node tools/setup.mjs codex                     仅注册 Codex 状态栏并启用自定义状态栏功能
//   node tools/setup.mjs standard [--terminal 名称]  让这个终端改用标准字符画法（自检不通过时用）
//   node tools/setup.mjs logo 厂商 名称|default     彩蛋：给某一家的模型换一个图标（目前只有 gemini nailong），default 换回原来的
//   node tools/setup.mjs check                      画出自检图样，每一组下面写着正确时应该看到什么
//
// 仓库里带着给常见主字体做好的字体（font/metrics.json 列出了每一份的字符格）。安装时量出终端主字体的字符格，
// 装上最接近的那一份，不需要 Python。换了终端字体之后再跑一次 auto。
//
// 终端名称：ghostty iterm2 kitty wezterm tabby alacritty vscode windows-terminal apple-terminal。
// 在 tmux 这类复用器里认不出外层终端时，用 --terminal 指定。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cellOf, configFile, detectTerminal, multiplexer, pickVariant, readConfig, writeConfig } from '../lib/terminal.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir(), WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
// 预制字体的清单：每一份的字体名、文件和字符格
const VARIANTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'font', 'metrics.json'), 'utf8')).variants;
const DEFAULT_VARIANT = VARIANTS[0];
const RANGE = 'U+E100-U+E15F';
const [cmd = 'help', ...rest] = process.argv.slice(2);
const opt = (name) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
const sh = (file, args) => { try { return execFileSync(file, args, { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };

// ---------- 字体文件：只读需要的几张表 ----------
const userFontDir = () => (MAC ? path.join(HOME, 'Library', 'Fonts')
  : WIN ? path.join(process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts')
    : path.join(HOME, '.local', 'share', 'fonts'));
const fontDirs = () => (MAC ? [userFontDir(), '/Library/Fonts', '/System/Library/Fonts', '/System/Library/Fonts/Supplemental']
  : WIN ? [userFontDir(), path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts')]
    : [userFontDir(), path.join(HOME, '.fonts'), '/usr/share/fonts', '/usr/local/share/fonts']);

// 读一个字体文件的名称和度量；.ttc 只看第一个字体。读不懂就返回 null
function readFont(file) {
  let b;
  try { b = fs.readFileSync(file); } catch { return null; }
  try {
    let base = 0;
    if (b.toString('latin1', 0, 4) === 'ttcf') base = b.readUInt32BE(12);
    const n = b.readUInt16BE(base + 4), tab = {};
    for (let i = 0; i < n; i++) { const o = base + 12 + i * 16; tab[b.toString('latin1', o, o + 4)] = b.readUInt32BE(o + 8); }
    if (tab.head == null || tab.hhea == null || tab.hmtx == null || tab.name == null) return null;
    const upm = b.readUInt16BE(tab.head + 18);
    const ascent = b.readInt16BE(tab.hhea + 4), descent = b.readInt16BE(tab.hhea + 6), lineGap = b.readInt16BE(tab.hhea + 8);
    const nH = b.readUInt16BE(tab.hhea + 34);
    // 名称表：1 家族，2 样式，4 全名，6 PostScript 名，16/17 排版用的家族和样式
    const names = {}, cnt = b.readUInt16BE(tab.name + 2), str = tab.name + b.readUInt16BE(tab.name + 4);
    for (let i = 0; i < cnt; i++) {
      const o = tab.name + 6 + i * 12, plat = b.readUInt16BE(o), id = b.readUInt16BE(o + 6), len = b.readUInt16BE(o + 8), off = str + b.readUInt16BE(o + 10);
      if (![1, 2, 4, 6, 16, 17].includes(id) || names[id]) continue;
      const raw = b.subarray(off, off + len);
      names[id] = plat === 1 ? raw.toString('latin1') : Buffer.from(raw).swap16().toString('utf16le');
    }
    // 空格的宽度就是字符格的宽度：用 cmap（格式 4）找到空格的字形，再查 hmtx
    let gid = 0;
    if (tab.cmap != null) {
      const c = tab.cmap, m = b.readUInt16BE(c + 2);
      for (let i = 0; i < m && !gid; i++) {
        const sub = c + b.readUInt32BE(c + 8 + i * 8);
        if (b.readUInt16BE(sub) !== 4) continue;
        const seg = b.readUInt16BE(sub + 6) / 2, end = sub + 14, start = end + seg * 2 + 2, delta = start + seg * 2, range = delta + seg * 2;
        for (let s = 0; s < seg; s++) {
          if (b.readUInt16BE(end + s * 2) < 0x20) continue;
          if (b.readUInt16BE(start + s * 2) > 0x20) break;
          const ro = b.readUInt16BE(range + s * 2);
          gid = ro ? b.readUInt16BE(range + s * 2 + ro + (0x20 - b.readUInt16BE(start + s * 2)) * 2) : (0x20 + b.readInt16BE(delta + s * 2)) & 0xffff;
          break;
        }
      }
    }
    const advance = b.readUInt16BE(tab.hmtx + Math.min(gid, nH - 1) * 4);
    return { file, family: names[16] || names[1] || '', style: names[17] || names[2] || '', full: names[4] || '', ps: names[6] || '',
      upm, ascent, descent, lineGap, advance };
  } catch { return null; }
}
function* walk(dir, depth = 0) {
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth < 4) yield* walk(p, depth + 1); } else if (/\.(ttf|otf|ttc)$/i.test(e.name)) yield p;
  }
}
// 按终端配置里写的名称找字体文件：可以是家族名，也可以是 PostScript 名或全名。优先常规字重
function findFont(name) {
  if (!name) return null;
  const want = name.trim().toLowerCase(), norm = (s) => s.toLowerCase().replace(/[\s_-]/g, '');
  let best = null;
  for (const dir of fontDirs()) for (const file of walk(dir)) {
    const f = readFont(file); if (!f) continue;
    const hit = [f.family, f.full, f.ps].some((x) => x.toLowerCase() === want) || [f.family, f.full, f.ps].some((x) => norm(x) === norm(want));
    if (!hit) continue;
    const regular = /^(regular|normal|book|roman)?$/i.test(f.style.trim());
    if (regular) return f;
    best ??= f;
  }
  return best;
}

// ---------- 各种终端：怎么认出来、主字体写在哪、怎么让它用 Moker HUD ----------
const cfgHome = process.env.XDG_CONFIG_HOME || path.join(HOME, '.config');
const pct = (v) => { const m = /^(-?[\d.]+)%$/.exec(String(v ?? '').trim()); return m ? 1 + Number(m[1]) / 100 : null; };
const TERMINALS = {
  ghostty: {
    verified: true, present: () => exists(path.join(cfgHome, 'ghostty')) || !!sh('ghostty', ['+version']),
    font() {
      const out = sh('ghostty', ['+show-config']) || read(path.join(cfgHome, 'ghostty', 'config'));
      const get = (k) => new RegExp(`^${k}\\s*=\\s*(.+)$`, 'm').exec(out)?.[1]?.trim().replace(/^"|"$/g, '');
      const ah = get('adjust-cell-height'), aw = get('adjust-cell-width');
      return { family: get('font-family'), size: Number(get('font-size')) || null, scaleH: pct(ah) ?? 1, scaleW: pct(aw) ?? 1,
        note: [ah, aw].some((v) => v && pct(v) == null) ? `adjust-cell-height / width is given in pixels (${ah ?? ''} ${aw ?? ''}) and cannot be converted to a factor; if the self-check fails, write it as a percentage` : '' };
    },
    map: { how: 'config', file: path.join(cfgHome, 'ghostty', 'config'), line: `font-codepoint-map = ${RANGE}=Moker HUD`, restart: 'quit Ghostty completely and open it again' },
  },
  iterm2: {
    verified: true, present: () => MAC && exists('/Applications/iTerm.app'),
    font() {
      const out = sh('defaults', ['read', 'com.googlecode.iterm2']);
      const guid = /"Default Bookmark Guid" = "?([^";]+)"?;/.exec(out)?.[1];
      const blocks = out.split(/\n\s{8}\},?\n/).filter((x) => x.includes('"Normal Font"'));
      const prof = blocks.find((x) => guid && x.includes(guid)) || blocks[0] || '';
      const m = /"Normal Font" = "(.+?) ([\d.]+)";/.exec(prof), num = (k) => Number(new RegExp(`"${k}" = "?([\\d.]+)"?;`).exec(prof)?.[1] ?? 1);
      return { family: m?.[1], size: m ? Number(m[2]) : null, scaleH: num('Vertical Spacing'), scaleW: num('Horizontal Spacing'), note: 'read from the default profile; if the user works in another profile, its font is what counts' };
    },
    map: { how: 'gui', steps: 'In iTerm2: Settings → Profiles → Text. Tick "Use a different font for non-ASCII text", click Manage Special Exceptions and add an entry: code points U+e100 to U+e15f, font Moker HUD. (In a Chinese interface: 设置 → 配置文件 → 文本，勾选“为非 ASCII 字体文本使用不同的字体”，点“管理特殊例外”.) Step by step with a picture: docs/iterm2.md (Chinese: docs/iterm2.zh-CN.md).', restart: 'open a new iTerm2 window' },
  },
  kitty: {
    present: () => exists(path.join(cfgHome, 'kitty')),
    font() {
      const out = read(path.join(cfgHome, 'kitty', 'kitty.conf')), get = (k) => new RegExp(`^${k}\\s+(.+)$`, 'm').exec(out)?.[1]?.trim();
      const lh = get('adjust_line_height') || /^modify_font\s+cell_height\s+(\S+)/m.exec(out)?.[1], cw = get('adjust_column_width') || /^modify_font\s+cell_width\s+(\S+)/m.exec(out)?.[1];
      return { family: get('font_family'), size: Number(get('font_size')) || null, scaleH: pct(lh) ?? 1, scaleW: pct(cw) ?? 1, note: [lh, cw].some((v) => v && pct(v) == null) ? 'line height or column width is given in pixels and cannot be converted to a factor' : '' };
    },
    map: { how: 'config', file: path.join(cfgHome, 'kitty', 'kitty.conf'), line: `symbol_map ${RANGE} Moker HUD`, restart: 'quit kitty completely and open it again' },
  },
  wezterm: {
    present: () => exists(path.join(HOME, '.wezterm.lua')) || exists(path.join(cfgHome, 'wezterm')),
    font() {
      const out = read(path.join(HOME, '.wezterm.lua')) || read(path.join(cfgHome, 'wezterm', 'wezterm.lua'));
      return { family: /font(?:_with_fallback)?\s*\(?\s*\{?\s*(?:\{\s*family\s*=\s*)?['"]([^'"]+)['"]/.exec(out)?.[1], size: Number(/font_size\s*=\s*([\d.]+)/.exec(out)?.[1]) || null,
        scaleH: Number(/line_height\s*=\s*([\d.]+)/.exec(out)?.[1]) || 1, scaleW: Number(/cell_width\s*=\s*([\d.]+)/.exec(out)?.[1]) || 1, note: 'the configuration is a Lua program; this is a guess from common patterns, please verify' };
    },
    map: { how: 'config', file: '~/.wezterm.lua', line: `config.font = wezterm.font_with_fallback({ 'MAIN FONT', 'Moker HUD' })`, restart: 'takes effect when the file is saved' },
  },
  tabby: {
    present: () => exists(path.join(MAC ? path.join(HOME, 'Library', 'Application Support') : WIN ? (process.env.APPDATA || '') : cfgHome, 'tabby')),
    font() {
      const out = read(path.join(MAC ? path.join(HOME, 'Library', 'Application Support') : WIN ? (process.env.APPDATA || '') : cfgHome, 'tabby', 'config.yaml'));
      return { family: /^\s+font:\s*['"]?([^'"\n]+?)['"]?\s*$/m.exec(out)?.[1], size: Number(/^\s+fontSize:\s*([\d.]+)/m.exec(out)?.[1]) || null, scaleH: Number(/^\s+linePadding:\s*([\d.]+)/m.exec(out)?.[1]) ? 1 : 1, scaleW: 1, note: 'not verified' };
    },
    map: { how: 'gui', steps: 'In Tabby: Settings → Appearance → Fallback font, enter Moker HUD.', restart: 'open a new tab' },
  },
  alacritty: {
    present: () => exists(path.join(cfgHome, 'alacritty')),
    font() {
      const out = read(path.join(cfgHome, 'alacritty', 'alacritty.toml'));
      return { family: /\[font\.normal\][^[]*?family\s*=\s*"([^"]+)"/s.exec(out)?.[1], size: Number(/^\s*size\s*=\s*([\d.]+)/m.exec(out)?.[1]) || null, scaleH: 1, scaleW: 1, note: /\[font\.offset\]/.test(out) ? 'the configuration has font.offset (line spacing in pixels), which cannot be converted to a factor' : '' };
    },
    map: { how: 'none', steps: 'Alacritty cannot assign a font to a range of characters and relies on the system font fallback, which may or may not find Moker HUD. Use the standard-character drawing.' },
  },
  vscode: {
    present: () => false,
    font() {
      const dir = MAC ? path.join(HOME, 'Library', 'Application Support') : WIN ? (process.env.APPDATA || '') : cfgHome;
      const out = ['Code', 'Cursor', 'Code - Insiders'].map((n) => read(path.join(dir, n, 'User', 'settings.json'))).find(Boolean) || '';
      const fam = /"terminal\.integrated\.fontFamily"\s*:\s*"([^"]*)"/.exec(out)?.[1] || /"editor\.fontFamily"\s*:\s*"([^"]*)"/.exec(out)?.[1];
      return { family: fam?.split(',')[0].trim().replace(/^'|'$/g, ''), size: Number(/"terminal\.integrated\.fontSize"\s*:\s*([\d.]+)/.exec(out)?.[1]) || null,
        scaleH: Number(/"terminal\.integrated\.lineHeight"\s*:\s*([\d.]+)/.exec(out)?.[1]) || 1, scaleW: 1, note: '' };
    },
    map: { how: 'config', file: 'settings.json', line: `"terminal.integrated.fontFamily": "'MAIN FONT', 'Moker HUD'"`, restart: 'close and reopen the terminal panel' },
  },
  'windows-terminal': {
    present: () => false,
    font() {
      const base = path.join(process.env.LOCALAPPDATA || '', 'Packages');
      let out = '';
      try { for (const d of fs.readdirSync(base)) if (d.startsWith('Microsoft.WindowsTerminal')) out ||= read(path.join(base, d, 'LocalState', 'settings.json')); } catch {}
      return { family: /"face"\s*:\s*"([^"]+)"/.exec(out)?.[1]?.split(',')[0].trim(), size: Number(/"size"\s*:\s*([\d.]+)/.exec(out)?.[1]) || null, scaleH: Number(/"cellHeight"\s*:\s*"?([\d.]+)"?/.exec(out)?.[1]) || 1, scaleW: 1, note: '' };
    },
    map: { how: 'config', file: 'settings.json of Windows Terminal', line: `"font": { "face": "MAIN FONT, Moker HUD" }`, restart: 'takes effect when the file is saved' },
  },
  'apple-terminal': {
    present: () => false,
    font: () => ({ family: null, size: null, scaleH: 1, scaleW: 1, note: '' }),
    map: { how: 'none', steps: 'The built-in macOS Terminal cannot assign a font to a range of characters and has no 24-bit colour. Use another terminal, or the standard-character drawing (colours will be off).' },
  },
};

// 终端配置里要写的是挑中的那一份字体的名字
const mapFor = (name, family) => {
  const m = { ...TERMINALS[name].map };
  for (const k of ['line', 'steps']) if (m[k]) m[k] = m[k].replaceAll('Moker HUD', family);
  return m;
};
function probe() {
  const forced = opt('terminal');
  const direct = detectTerminal(), guessed = direct ?? detectTerminal(process.env, { guess: true });
  const byEnv = guessed && TERMINALS[guessed] ? [guessed] : [];
  const found = Object.keys(TERMINALS).filter((k) => TERMINALS[k].present());
  const name = forced && TERMINALS[forced] ? forced : byEnv[0] || (found.length === 1 ? found[0] : null);
  const out = {
    os: process.platform, node: process.version, repo: ROOT,
    terminal: name, terminalVerified: name ? !!TERMINALS[name].verified : false, detectedBy: forced ? 'option' : byEnv[0] ? 'environment' : name ? 'only one installed' : 'unknown',
    multiplexer: multiplexer(), candidates: [...new Set([...byEnv, ...found])],
    configured: readConfig()?.terminals ?? null, configFile: configFile(),
  };
  if (name) {
    const t = TERMINALS[name], cfg = t.font(), base = findFont(cfg.family);
    const cell = base ? cellOf(base, cfg.scaleW, cfg.scaleH) : null;
    out.font = { configured: cfg.family ?? null, size: cfg.size, file: base?.file ?? null, style: base?.style ?? null, scaleW: cfg.scaleW, scaleH: cfg.scaleH, note: cfg.note || null,
      cell: cell ? { w: +cell.w.toFixed(3), h: +cell.h.toFixed(3) } : null };
    // 量得出主字体就挑最接近的一份；找不到主字体的文件就用默认那一份
    const pick = cell ? pickVariant(VARIANTS, cell) : null, v = pick?.variant ?? DEFAULT_VARIANT, vc = cellOf(v.metrics);
    out.variant = { id: v.id, family: v.family, file: path.join(ROOT, 'font', v.file), madeFor: v.fonts, cell: { w: +vc.w.toFixed(3), h: +vc.h.toFixed(3) },
      fit: pick?.fit ?? 'unknown', distance: pick ? +pick.distance.toFixed(4) : null };
    out.map = mapFor(name, v.family);
  }
  // 给 agent 的结论：走哪条路
  out.route = !name ? 'ask-user-which-terminal' : out.map.how === 'none' ? 'standard-characters' : 'font';
  return out;
}

// ---------- 安装 ----------
function install(variant = DEFAULT_VARIANT, standard = false) {
  const dir = userFontDir(), src = path.join(ROOT, 'font', variant.file), dst = path.join(dir, path.basename(variant.file));
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(src, dst);
  if (!MAC && !WIN) sh('fc-cache', ['-f', dir]);
  console.error(`字体已安装 / font installed: ${dst} (${variant.family})`);
  for (const [from, to] of [[path.join(ROOT, 'claude', 'moker-claude-hud.mjs'), path.join(HOME, '.claude', 'moker-claude-hud.mjs')],
    [path.join(ROOT, 'agy', 'moker-agy-hud.mjs'), path.join(HOME, '.gemini', 'antigravity-cli', 'moker-agy-hud.mjs')]]) {
    if (!exists(path.dirname(to))) { console.error(`跳过（目录不存在）/ skipped, no such directory: ${to}`); continue; }
    try { const st = fs.lstatSync(to); if (st.isSymbolicLink()) fs.unlinkSync(to); else fs.renameSync(to, `${to}.bak`); } catch {}
    // Windows 上建链接需要额外的权限，改成写一个只有一行的转接文件；脚本要引用仓库里的 lib/core.mjs，所以不能直接复制
    if (WIN) fs.writeFileSync(to, `import ${JSON.stringify(pathToFileURL(from).href)};\n`);
    else fs.symlinkSync(from, to);
    console.error(`已接好 / linked: ${to} -> ${from}`);
  }
  installOmp(standard);
  return dst;
}

// 记下某个终端用不用自带字体（状态栏每次运行时按这份记录决定画法，见 lib/terminal.mjs）
function remember(terminal, family) {
  const config = readConfig() ?? { terminals: {} };
  if (family) config.terminals[terminal] = { family };
  else delete config.terminals[terminal];
  return writeConfig(config);
}

// omp（oh-my-pi）没有状态栏命令，moker-hud 在它那里是一个扩展：在 omp 的扩展目录里放一个转接文件，指向仓库里的扩展。
// 不用链接：omp 只认 .js / .ts 结尾的文件；用标准字符绘制时还要在加载之前设好 MOKER_HUD_FONT
function ompShim() { return path.join(HOME, '.omp', 'agent', 'extensions', 'moker-hud.js'); }
function installOmp(standard) {
  const dst = ompShim(), src = path.join(ROOT, 'omp', 'moker-omp-hud.mjs');
  if (!exists(path.join(HOME, '.omp', 'agent'))) { console.error(`跳过（目录不存在）/ skipped, no such directory: ${dst}`); return false; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  try { if (!/moker-omp-hud/.test(read(dst))) fs.renameSync(dst, `${dst}.bak`); } catch {}
  const url = JSON.stringify(pathToFileURL(src).href);
  fs.writeFileSync(dst, `// moker-hud for omp. Written by tools/setup.mjs; edit the file it points to, not this one.\n${
    standard ? `process.env.MOKER_HUD_FONT ??= '0';\nexport default (await import(${url})).default;\n` : `export { default } from ${url};\n`}`);
  console.error(`已接好 / linked: ${dst} -> ${src}`);
  return true;
}

// ---------- 一条命令做完能自动做的事 ----------
// 用户说了“帮我安装 / 适配”，就视为同意改安装所需的那几个文件：直接改，每个文件先备份，最后一次性说明改了什么。
// 只有一种情况不动手：用户已经设置了别的状态栏。输出是给 agent 读的 JSON。
function backup(file, list) {
  const bak = `${file}.moker-hud.bak`;
  if (exists(file) && !exists(bak)) { fs.copyFileSync(file, bak); list.push({ file, backup: bak }); }
}
function auto() {
  const p = probe(), done = [], backups = [], userMustDo = [], askUser = [], warnings = [];
  // 以前装在哪：状态栏脚本的链接（Windows 上是转接文件）指向的仓库
  const linked = path.join(HOME, '.claude', 'moker-claude-hud.mjs');
  let previous = null;
  try { previous = path.resolve(path.dirname(fs.realpathSync(linked)), '..'); } catch {}
  if (previous && WIN) previous = /file:\/\/\/?(.+?)\/claude\/moker-claude-hud\.mjs/.exec(read(linked))?.[1] ?? previous;
  const scenario = previous ? (path.resolve(previous) === ROOT ? 'update' : 'moved') : 'fresh';
  if (scenario === 'moved') warnings.push(`The status line was connected to another copy at ${previous}; it now points to this copy at ${ROOT}. The old copy can be deleted.`);

  // 1. 字体：量出主字体的字符格，装上最接近的那一份预制字体
  const useStandard = p.route === 'standard-characters', v = p.variant ? VARIANTS.find((x) => x.id === p.variant.id) : DEFAULT_VARIANT;
  if (p.route === 'ask-user-which-terminal') askUser.push(`Which terminal do you use? Found on this machine: ${p.candidates.join(', ') || 'none recognised'}. Then run: node tools/setup.mjs auto --terminal NAME`);
  if (useStandard) warnings.push(p.map.steps);
  const installed = install(v, false);
  if (useStandard || !p.terminal) done.push('Connected the status line scripts.');
  else {
    const made = `made for ${v.fonts.join(' / ')}`;
    if (p.variant.fit === 'unknown') { done.push(`Installed the default font (${v.family}, ${made}) to ${installed}.`); warnings.push(`Could not find the file of the terminal's main font (configured: ${p.font?.configured ?? 'unknown'}), so the default font was installed. If the self-check shows badges taller or shorter than the bars, tell the user which font the terminal really uses.`); }
    else done.push(`The terminal's main font is ${p.font.configured} (cell ${p.font.cell.w} × ${p.font.cell.h}). Installed ${v.family} (${made}, cell ${p.variant.cell.w} × ${p.variant.cell.h}, fit: ${p.variant.fit}) to ${installed}.`);
    if (p.variant.fit === 'approximate') warnings.push(`No prebuilt font is close to ${p.font.configured}; the nearest one is off by ${(p.variant.distance * 100).toFixed(1)}% of the font size. Badges may be slightly taller or shorter than the bars and the time line may sit a little off. If that bothers the user, switch this terminal to the standard-character drawing with: node tools/setup.mjs standard`);
  }

  // 2. 终端配置：只自动改“加一行就行”的文本配置。写进去的是挑中的那一份字体的名字
  if (p.terminal && !useStandard) {
    const m = p.map, simple = m.how === 'config' && ['ghostty', 'kitty'].includes(p.terminal);
    if (simple) {
      const cur = read(m.file), lines = cur.split('\n'), ours = (l) => /Moker HUD/.test(l) && /(font-codepoint-map|symbol_map)/.test(l) && !/^\s*#/.test(l);
      if (lines.filter(ours).length === 1 && lines.some((l) => l.trim() === m.line)) done.push(`${m.file} already tells ${p.terminal} to use ${v.family}.`);
      else {
        backup(m.file, backups);
        fs.mkdirSync(path.dirname(m.file), { recursive: true });
        fs.writeFileSync(m.file, `${lines.filter((l) => !ours(l)).join('\n').replace(/\n*$/, '')}\n${m.line}\n`); // 以前写的（别的字体名、旧的范围）换掉
        done.push(`Set "${m.line}" in ${m.file}.`);
      }
      userMustDo.push(`Restart the terminal: ${m.restart}.`);
    } else if (m.how === 'config') {
      userMustDo.push(`In ${m.file}, set: ${m.line.replace('MAIN FONT', p.font?.configured || 'MAIN FONT')} (${m.restart}). This terminal is not verified; the agent may edit the file for the user, keeping a backup.`);
    } else if (m.how === 'gui') userMustDo.push(`${m.steps} Then ${m.restart}.`);
    if (!p.terminalVerified) warnings.push(`${p.terminal} has not been verified with the bundled font. If the self-check fails, switch it to the standard-character drawing with: node tools/setup.mjs standard --terminal ${p.terminal}   Please report the result at https://github.com/mokeryes/moker-hud/issues with the output of "node tools/setup.mjs probe".`);
  }
  // 记下这个终端用哪种画法：状态栏每次运行时看这份记录，没记过的终端一律用标准字符
  if (p.terminal) { const file = remember(p.terminal, useStandard ? null : v.family); done.push(useStandard ? `Recorded in ${file} that ${p.terminal} uses the standard-character drawing.` : `Recorded in ${file} that ${p.terminal} uses the font ${v.family}. Other terminals get the standard-character drawing until they are set up the same way.`); }
  if (p.multiplexer) warnings.push(`Running inside ${p.multiplexer}: the status line cannot see which terminal is outside it, so there it uses the bundled font whenever any terminal has been set up for it. If the user also attaches from a terminal that cannot show the font, they will see boxes there; MOKER_HUD_FONT=0 before the status line command forces the standard-character drawing.`);

  // 3. Claude Code 的状态栏命令
  const claudeCmd = WIN ? 'node "%USERPROFILE%\\.claude\\moker-claude-hud.mjs"' : 'node "$HOME/.claude/moker-claude-hud.mjs"';
  const cs = path.join(HOME, '.claude', 'settings.json');
  if (exists(path.dirname(cs))) {
    let cfg = {}, ok = true;
    if (exists(cs)) { try { cfg = JSON.parse(read(cs)); } catch { ok = false; } }
    const cur = cfg?.statusLine?.command;
    if (!ok) askUser.push(`${cs} is not valid JSON, so it was left alone. Set statusLine there by hand: {"type":"command","command":${JSON.stringify(claudeCmd)},"padding":0,"refreshInterval":30}`);
    else if (cur && !/moker-claude-hud/.test(cur)) askUser.push(`Claude Code already has a different status line: ${JSON.stringify(cfg.statusLine)}. Replace it with moker-hud? If yes, set statusLine in ${cs} to {"type":"command","command":${JSON.stringify(claudeCmd)},"padding":0,"refreshInterval":30} and tell the user the old value so they can go back.`);
    // 已经是 moker-hud 了就不动：用户可能特意写了 node 的完整路径
    else if (cur && /moker-claude-hud/.test(cur) && !/MOKER_HUD_FONT=/.test(cur)) done.push('Claude Code already uses moker-hud as its status line.');
    else { backup(cs, backups); cfg.statusLine = { refreshInterval: 30, ...(cfg.statusLine || {}), type: 'command', command: claudeCmd, padding: 0 }; fs.writeFileSync(cs, `${JSON.stringify(cfg, null, 2)}\n`); done.push(`Set the Claude Code status line in ${cs}.`); }
  } else warnings.push('Claude Code does not seem to be installed (no ~/.claude directory); skipped its status line.');

  // 4. agy 的状态栏命令（它自己的 --install 会写好）
  const as = path.join(HOME, '.gemini', 'antigravity-cli', 'settings.json');
  if (exists(path.dirname(as))) {
    let cur = null, ok = true;
    if (exists(as)) { try { cur = JSON.parse(read(as))?.statusLine?.command ?? null; } catch { ok = false; } }
    if (!ok) askUser.push(`${as} is not valid JSON, so it was left alone.`);
    else if (cur && !/moker-agy-hud/.test(cur)) askUser.push(`Antigravity CLI already has a different status line command: ${cur}. Replace it with moker-hud? If yes, run: node "${path.join(HOME, '.gemini', 'antigravity-cli', 'moker-agy-hud.mjs')}" --install`);
    else if (cur && /moker-agy-hud/.test(cur)) done.push('Antigravity CLI already uses moker-hud as its status line.'); // 已经是了就不动，免得把用户写的 node 路径换掉
    else { backup(as, backups); if (sh(process.execPath, [path.join(HOME, '.gemini', 'antigravity-cli', 'moker-agy-hud.mjs'), '--install'])) done.push(`Set the Antigravity CLI status line in ${as}.`); else warnings.push('Could not set the Antigravity CLI status line; run its script with --install by hand.'); }
  }

  // 5. omp：扩展在 install() 里已经接好，下次启动 omp 就会加载
  if (exists(ompShim())) done.push(`Connected the omp (oh-my-pi) extension at ${ompShim()}. It loads the next time omp starts and draws below the input box; omp's own status line stays.`);

  if (!useStandard && p.terminal) userMustDo.push('After restarting, run in that terminal: node tools/setup.mjs check   and answer its one question. If the answer is no, tell the agent which group is wrong and what it looks like; the agent then runs: node tools/setup.mjs standard   which switches this terminal to the standard-character drawing.');
  console.log(JSON.stringify({ scenario, terminal: p.terminal, terminalVerified: p.terminalVerified, mainFont: p.font?.configured ?? null, font: useStandard || !p.variant ? null : { family: v.family, fit: p.variant.fit }, drawing: useStandard || !p.terminal ? 'standard characters' : 'bundled font',
    done, backups, userMustDo, askUser, warnings,
    summaryForAgent: 'Tell the user what was changed (done) and where the backups are. Pass on userMustDo word for word in the user\'s language. Ask the questions in askUser, if any, in one message. Do not judge the display yourself; only the user can see the terminal.' }, null, 2));
}

// ---------- 自检图样 ----------
async function check() {
  process.env.MOKER_HUD_FONT = '1';
  const core = await import(pathToFileURL(path.join(ROOT, 'lib', 'core.mjs')).href);
  const { fg, R, BARS, badge, usageBar, timeBar, chip, tachColor, isZh } = core;
  const zh = isZh(), T = (a, b) => (zh ? a : b), dim = fg(110, 125, 145), out = [];
  const q = (n, title, lines, ok) => out.push('', `\x1b[1m${n}. ${title}\x1b[0m`, '', ...lines, '', `${dim}${T('正确时', 'Correct when')}: ${ok}${R}`);
  q(1, T('用量条和时间线', 'Usage bar and time line'), [
    `  ${badge('h5', tachColor(1.2))}${usageBar(47, BARS.h5)}`, `   ${timeBar(62, BARS.h5)}`], T(
    '左边的徽章里能看清 5H 两个字，徽章和条等高、紧挨着；条是连续的一整根，格子之间没有竖缝；下面的细线紧贴着条，粗细均匀，分成几段、段与段之间有一个小缺口。',
    'the badge on the left clearly reads 5H, is as tall as the bar and touches it; the bar is one continuous strip with no vertical seams between cells; the thin line below hugs the bar, has an even thickness and is cut into segments with a small notch between them.'));
  q(2, T('三格宽的图标', 'Three-cell icons'), [
    `  ${fg(251, 146, 60)}\ue11c\ue11d\ue11e${R}   ${fg(66, 133, 244)}\ue146\ue147\ue148${R}   ${fg(52, 211, 153)}\ue149\ue14a\ue14b${R}   ${fg(226, 232, 240)}\ue14c\ue14d\ue14e${R}`], T(
    '从左到右是完整的放射状星形、四角星、六瓣绳结、被一道斜线穿过的圆环；每个图形中间没有竖缝，也没有左右错开。',
    'from left to right a complete starburst, a four-pointed star, a six-petalled knot and a ring crossed by a slash; none has a vertical seam or halves that are shifted against each other.'));
  q(3, T('上下两行的色块', 'Blocks in neighbouring rows'), [
    `  ${chip('cost', [181, 105, 43], [[fg(226, 232, 240), '1.23']])}${chip('branch', [56, 189, 248], [[fg(226, 232, 240), 'main']])}`,
    `  ${chip('tokens', [181, 105, 43], [[fg(226, 232, 240), '266K']])}${chip('both', [56, 189, 248], [[fg(226, 232, 240), 'feat/login']])}`], T(
    '每个色块里有一个镂空的图标（$、Σ、分支等），色块是完整的矩形；上下两行的色块之间有一条很细的缝，没有粘在一起，也没有互相压住。',
    'each block is a complete rectangle with an icon cut out of it ($, Σ, a branch, ...); a hairline gap separates the blocks of the two rows, which neither touch nor overlap.'));
  out.push('', `\x1b[1m${T('只需要回答一个问题：以上三组，是否都和各自下面的描述一致？', 'One question: do all three groups match the description under them?')}\x1b[0m`,
    `${dim}${T('不一致的话，说一下是哪一组、看到的是什么（方框或问号、有缝、错位、粗细不匀、上下重叠）。', 'If not, say which group and what you see instead (boxes or question marks, seams, shifted halves, uneven thickness, overlapping rows).')}${R}`, '');
  console.log(out.join('\n'));
}

// Codex 自己管理 TOML。仅显式调用 codex 子命令时注册，不替换用户选中的状态栏。
function installCodex() {
  const entry = path.join(ROOT, 'codex', 'moker-codex-hud.mjs');
  const feature = 'tui_extensions_statusline';
  const fail = message => { console.error(message); process.exitCode = 1; };
  if (!exists(entry) || !exists(path.join(ROOT, 'codex', 'render.mjs'))) {
    return fail('Codex 状态栏文件不完整 / Missing Codex HUD files.');
  }
  if (!sh('codex', ['features', 'list']).split('\n').some(line => line.split(/\s+/)[0] === feature)) {
    return fail('请检查 Codex CLI 及自定义状态栏支持 / Check Codex CLI and Custom status line support.');
  }
  // 查询结果可能包含其他服务的私密配置，不打印原始 JSON 或异常。
  let servers;
  try { servers = JSON.parse(sh('codex', ['mcp', 'list', '--json'])); } catch {}
  if (!Array.isArray(servers)) return fail('无法确认 MCP 配置，已停止 / Cannot verify MCP configuration.');
  const current = servers.find(s => s?.name === 'moker-hud');
  if (current) {
    const t = current.transport;
    if (!current.enabled || t?.type !== 'stdio' || !['node', process.execPath].includes(t.command)
        || t.args?.length !== 1 || t.args[0] !== entry) {
      return fail('同名服务已停用或指向其他命令，保留原配置 / Existing moker-hud server left unchanged.');
    }
  } else {
    try {
      execFileSync('codex', ['mcp', 'add', 'moker-hud', '--', 'node', entry], { stdio: 'inherit' });
    } catch { return fail('注册失败 / Could not register moker-hud.'); }
  }
  try {
    execFileSync('codex', ['features', 'enable', feature], { stdio: 'inherit' });
  } catch { return fail('已注册，请在 /experimental 启用 Custom status line / Registered. Enable Custom status line in /experimental.'); }
  console.log('重启 Codex / Restart Codex → /statusline → Choose a status line provider → Moker HUD');
}

if (cmd === 'probe') console.log(JSON.stringify(probe(), null, 2));
else if (cmd === 'codex') installCodex();
else if (cmd === 'install') install();
else if (cmd === 'standard') {
  const p = probe();
  if (!p.terminal) { console.error('认不出终端，请用 --terminal 指定 / cannot tell which terminal this is; pass --terminal'); process.exit(2); }
  console.log(`${p.terminal}: 改用标准字符画法 / now uses the standard-character drawing (${remember(p.terminal, null)})`);
}
else if (cmd === 'omp') { if (!installOmp(process.argv.includes('--standard'))) process.exitCode = 1; }
else if (cmd === 'logo') {
  // 彩蛋：换图标。图标在自带字体里，所以顺便把已经配置过的终端用的字体重新装一遍（旧版本装的字体里没有新图标）
  // core.mjs 在加载时就决定用不用自带字体，自检要先设好环境变量再加载它，所以这里用到时才加载
  const { ALT_LOGOS } = await import(pathToFileURL(path.join(ROOT, 'lib', 'core.mjs')).href);
  const [vendor, name] = rest.filter((x) => !x.startsWith('--'));
  const known = Object.entries(ALT_LOGOS).flatMap(([v, set]) => Object.keys(set).map((n) => `${v} ${n}`));
  if (!vendor || !name || (name !== 'default' && !ALT_LOGOS[vendor]?.[name])) {
    console.error(`用法 / usage: node tools/setup.mjs logo VENDOR NAME|default    可选 / available: ${known.join(', ')}`);
    process.exit(2);
  }
  const config = readConfig() ?? { terminals: {} };
  config.logos = { ...(config.logos || {}) };
  if (name === 'default') delete config.logos[vendor]; else config.logos[vendor] = name;
  const file = writeConfig(config);
  const dir = userFontDir(), families = new Set(Object.values(config.terminals).map((t) => t?.family).filter(Boolean));
  if (!families.size && exists(path.join(dir, 'MokerHud.ttf'))) families.add(DEFAULT_VARIANT.family);
  fs.mkdirSync(dir, { recursive: true });
  for (const v of VARIANTS.filter((x) => families.has(x.family))) fs.copyFileSync(path.join(ROOT, 'font', v.file), path.join(dir, path.basename(v.file)));
  if (!MAC && !WIN) sh('fc-cache', ['-f', dir]);
  console.log(JSON.stringify({ vendor, logo: name, recorded: file, fontsUpdated: [...families],
    userMustDo: ['Quit the terminal completely and open it again, so that it loads the updated font.'],
    note: 'It shows only where the bundled font is used; the standard-character drawing keeps its symbol.' }, null, 2));
}
else if (cmd === 'font') auto(); // 旧名字：以前是“按主字体重新生成”，现在挑预制字体，和 auto 是一回事
else if (cmd === 'auto') auto();
else if (cmd === 'check') await check();
else console.log('node tools/setup.mjs auto | probe | install | codex | omp | standard | logo | check   [--terminal ghostty|iterm2|kitty|wezterm|tabby|alacritty|vscode|windows-terminal|apple-terminal]');
