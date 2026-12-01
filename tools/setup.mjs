#!/usr/bin/env node
// moker-hud 的安装与适配工具（只用 Node，不依赖 shell，macOS / Linux / Windows 都能跑）。
//
//   node tools/setup.mjs auto [--terminal 名称]     一条命令做完能自动做的事，输出一份给 agent 读的清单（做了什么、备份在哪、还要用户做什么）
//   node tools/setup.mjs probe [--terminal 名称]    探测环境，输出 JSON：系统、终端、主字体和它的字符格、已装的 Moker HUD 字体是否对得上
//   node tools/setup.mjs install                    安装字体，并把状态栏脚本接到 Claude Code / agy 的配置目录、把扩展接到 omp 的扩展目录
//   node tools/setup.mjs omp [--standard]           只把扩展接到 omp（oh-my-pi）的扩展目录；--standard 用标准字符绘制
//   node tools/setup.mjs font [--terminal 名称]     按终端现在的主字体和行距重新生成字体并安装（换了终端字体之后再跑一次）
//   node tools/setup.mjs check                      画出自检图样，每一组下面写着正确时应该看到什么
//
// 终端名称：ghostty iterm2 kitty wezterm alacritty vscode windows-terminal apple-terminal。
// 在 tmux 这类复用器里认不出外层终端时，用 --terminal 指定。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir(), WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const FONT_SRC = path.join(ROOT, 'font', 'MokerHud.ttf');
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
      upm, ascent, descent, lineGap, advance, cell: { w: advance / upm, h: (ascent - descent + lineGap) / upm } };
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
    verified: true, env: () => !!process.env.GHOSTTY_RESOURCES_DIR || process.env.TERM_PROGRAM === 'ghostty', present: () => exists(path.join(cfgHome, 'ghostty')) || !!sh('ghostty', ['+version']),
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
    verified: true, env: () => process.env.TERM_PROGRAM === 'iTerm.app' || !!process.env.ITERM_SESSION_ID, present: () => MAC && exists('/Applications/iTerm.app'),
    font() {
      const out = sh('defaults', ['read', 'com.googlecode.iterm2']);
      const guid = /"Default Bookmark Guid" = "?([^";]+)"?;/.exec(out)?.[1];
      const blocks = out.split(/\n\s{8}\},?\n/).filter((x) => x.includes('"Normal Font"'));
      const prof = blocks.find((x) => guid && x.includes(guid)) || blocks[0] || '';
      const m = /"Normal Font" = "(.+?) ([\d.]+)";/.exec(prof), num = (k) => Number(new RegExp(`"${k}" = "?([\\d.]+)"?;`).exec(prof)?.[1] ?? 1);
      return { family: m?.[1], size: m ? Number(m[2]) : null, scaleH: num('Vertical Spacing'), scaleW: num('Horizontal Spacing'), note: 'read from the default profile; if the user works in another profile, its font is what counts' };
    },
    map: { how: 'gui', steps: 'In iTerm2: Settings → Profiles → Text → Manage Special Exceptions. Add an entry from U+E100 to U+E15F with the font Moker HUD. (In a Chinese interface: 设置 → 配置文件 → 文本 → 管理特殊例外.)', restart: 'open a new iTerm2 window' },
  },
  kitty: {
    env: () => !!process.env.KITTY_WINDOW_ID, present: () => exists(path.join(cfgHome, 'kitty')),
    font() {
      const out = read(path.join(cfgHome, 'kitty', 'kitty.conf')), get = (k) => new RegExp(`^${k}\\s+(.+)$`, 'm').exec(out)?.[1]?.trim();
      const lh = get('adjust_line_height') || /^modify_font\s+cell_height\s+(\S+)/m.exec(out)?.[1], cw = get('adjust_column_width') || /^modify_font\s+cell_width\s+(\S+)/m.exec(out)?.[1];
      return { family: get('font_family'), size: Number(get('font_size')) || null, scaleH: pct(lh) ?? 1, scaleW: pct(cw) ?? 1, note: [lh, cw].some((v) => v && pct(v) == null) ? 'line height or column width is given in pixels and cannot be converted to a factor' : '' };
    },
    map: { how: 'config', file: path.join(cfgHome, 'kitty', 'kitty.conf'), line: `symbol_map ${RANGE} Moker HUD`, restart: 'quit kitty completely and open it again' },
  },
  wezterm: {
    env: () => process.env.TERM_PROGRAM === 'WezTerm' || !!process.env.WEZTERM_EXECUTABLE, present: () => exists(path.join(HOME, '.wezterm.lua')) || exists(path.join(cfgHome, 'wezterm')),
    font() {
      const out = read(path.join(HOME, '.wezterm.lua')) || read(path.join(cfgHome, 'wezterm', 'wezterm.lua'));
      return { family: /font(?:_with_fallback)?\s*\(?\s*\{?\s*(?:\{\s*family\s*=\s*)?['"]([^'"]+)['"]/.exec(out)?.[1], size: Number(/font_size\s*=\s*([\d.]+)/.exec(out)?.[1]) || null,
        scaleH: Number(/line_height\s*=\s*([\d.]+)/.exec(out)?.[1]) || 1, scaleW: Number(/cell_width\s*=\s*([\d.]+)/.exec(out)?.[1]) || 1, note: 'the configuration is a Lua program; this is a guess from common patterns, please verify' };
    },
    map: { how: 'config', file: '~/.wezterm.lua', line: `config.font = wezterm.font_with_fallback({ 'MAIN FONT', 'Moker HUD' })`, restart: 'takes effect when the file is saved' },
  },
  alacritty: {
    env: () => !!process.env.ALACRITTY_WINDOW_ID || !!process.env.ALACRITTY_SOCKET, present: () => exists(path.join(cfgHome, 'alacritty')),
    font() {
      const out = read(path.join(cfgHome, 'alacritty', 'alacritty.toml'));
      return { family: /\[font\.normal\][^[]*?family\s*=\s*"([^"]+)"/s.exec(out)?.[1], size: Number(/^\s*size\s*=\s*([\d.]+)/m.exec(out)?.[1]) || null, scaleH: 1, scaleW: 1, note: /\[font\.offset\]/.test(out) ? 'the configuration has font.offset (line spacing in pixels), which cannot be converted to a factor' : '' };
    },
    map: { how: 'none', steps: 'Alacritty cannot assign a font to a range of characters and relies on the system font fallback, which may or may not find Moker HUD. Use the standard-character drawing.' },
  },
  vscode: {
    env: () => process.env.TERM_PROGRAM === 'vscode', present: () => false,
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
    env: () => !!process.env.WT_SESSION, present: () => false,
    font() {
      const base = path.join(process.env.LOCALAPPDATA || '', 'Packages');
      let out = '';
      try { for (const d of fs.readdirSync(base)) if (d.startsWith('Microsoft.WindowsTerminal')) out ||= read(path.join(base, d, 'LocalState', 'settings.json')); } catch {}
      return { family: /"face"\s*:\s*"([^"]+)"/.exec(out)?.[1]?.split(',')[0].trim(), size: Number(/"size"\s*:\s*([\d.]+)/.exec(out)?.[1]) || null, scaleH: Number(/"cellHeight"\s*:\s*"?([\d.]+)"?/.exec(out)?.[1]) || 1, scaleW: 1, note: '' };
    },
    map: { how: 'config', file: 'settings.json of Windows Terminal', line: `"font": { "face": "MAIN FONT, Moker HUD" }`, restart: 'takes effect when the file is saved' },
  },
  'apple-terminal': {
    env: () => process.env.TERM_PROGRAM === 'Apple_Terminal', present: () => false,
    font: () => ({ family: null, size: null, scaleH: 1, scaleW: 1, note: '' }),
    map: { how: 'none', steps: 'The built-in macOS Terminal cannot assign a font to a range of characters and has no 24-bit colour. Use another terminal, or the standard-character drawing (colours will be off).' },
  },
};

function probe() {
  const forced = opt('terminal');
  const byEnv = Object.keys(TERMINALS).filter((k) => TERMINALS[k].env());
  const found = Object.keys(TERMINALS).filter((k) => TERMINALS[k].present());
  const mux = process.env.TMUX ? 'tmux' : process.env.STY ? 'screen' : process.env.ZELLIJ ? 'zellij' : (process.env.TERM_PROGRAM || '').toLowerCase() === 'herdr' ? 'herdr' : '';
  const name = forced && TERMINALS[forced] ? forced : byEnv[0] || (found.length === 1 ? found[0] : null);
  const out = {
    os: process.platform, node: process.version, repo: ROOT,
    terminal: name, terminalVerified: name ? !!TERMINALS[name].verified : false, detectedBy: forced ? 'option' : byEnv[0] ? 'environment' : name ? 'only one installed' : 'unknown',
    multiplexer: mux || null, candidates: [...new Set([...byEnv, ...found])],
    python: ['uv', 'python3', 'python'].find((x) => sh(x, ['--version'])) || null,
  };
  const hudFile = path.join(userFontDir(), 'MokerHud.ttf'), hud = readFont(hudFile), shipped = readFont(FONT_SRC);
  out.hudFont = { installed: !!hud, file: hudFile, cell: (hud || shipped)?.cell ?? null };
  if (name) {
    const t = TERMINALS[name], cfg = t.font(), base = findFont(cfg.family);
    out.font = { configured: cfg.family ?? null, size: cfg.size, file: base?.file ?? null, style: base?.style ?? null, scaleW: cfg.scaleW, scaleH: cfg.scaleH, note: cfg.note || null,
      cell: base ? { w: base.cell.w * cfg.scaleW, h: base.cell.h * cfg.scaleH } : null };
    out.map = t.map;
    const a = out.font.cell, b = out.hudFont.cell;
    out.match = a && b ? Math.abs(a.w / b.w - 1) < 0.005 && Math.abs(a.h / b.h - 1) < 0.005 : null;
  }
  // 给 agent 的结论：走哪条路
  out.route = !name ? 'ask-user-which-terminal'
    : out.map.how === 'none' ? 'standard-characters'
      : out.match === true ? 'bundled-font-as-is'
        : out.font?.file ? (out.python ? 'rebuild-font' : 'rebuild-font-needs-python')
          : 'cannot-read-terminal-font';
  return out;
}

// ---------- 安装 ----------
function install(fontFile = FONT_SRC, standard = false) {
  const dir = userFontDir();
  fs.mkdirSync(dir, { recursive: true });
  if (fontFile) fs.copyFileSync(fontFile, path.join(dir, 'MokerHud.ttf')); // null：已经装着一份对得上的，不去覆盖
  if (!MAC && !WIN) sh('fc-cache', ['-f', dir]);
  if (fontFile) console.error(`字体已安装 / font installed: ${path.join(dir, 'MokerHud.ttf')}`);
  for (const [src, dst] of [[path.join(ROOT, 'claude', 'moker-claude-hud.mjs'), path.join(HOME, '.claude', 'moker-claude-hud.mjs')],
    [path.join(ROOT, 'agy', 'moker-agy-hud.mjs'), path.join(HOME, '.gemini', 'antigravity-cli', 'moker-agy-hud.mjs')]]) {
    if (!exists(path.dirname(dst))) { console.error(`跳过（目录不存在）/ skipped, no such directory: ${dst}`); continue; }
    try { const st = fs.lstatSync(dst); if (st.isSymbolicLink()) fs.unlinkSync(dst); else fs.renameSync(dst, `${dst}.bak`); } catch {}
    // Windows 上建链接需要额外的权限，改成写一个只有一行的转接文件；脚本要引用仓库里的 lib/core.mjs，所以不能直接复制
    if (WIN) fs.writeFileSync(dst, `import ${JSON.stringify(pathToFileURL(src).href)};\n`);
    else fs.symlinkSync(src, dst);
    console.error(`已接好 / linked: ${dst} -> ${src}`);
  }
  installOmp(standard);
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

// ---------- 按终端现在的字体重新生成 ----------
// 生成到临时文件：仓库里那一份是按 Maple Mono 做的默认版本，不去改它。成功返回文件路径，失败抛出原因
function buildFont(p, quiet) {
  if (!p.font?.file) throw new Error(`cannot find the font file of the terminal's main font (configured: ${p.font?.configured ?? 'nothing'})`);
  const built = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'moker-hud-font-')), 'MokerHud.ttf');
  const args = [path.join(ROOT, 'font', 'build_font.py'), '--out', built, '--base', p.font.file, '--scale-width', String(p.font.scaleW), '--scale-height', String(p.font.scaleH)];
  const run = p.python === 'uv' ? ['uv', ['run', '--quiet', '--with', 'fonttools', '--with', 'skia-pathops', 'python3', ...args]] : p.python ? [p.python, args] : null;
  if (!run) throw new Error('needs uv, or Python with fonttools and skia-pathops');
  try { execFileSync(run[0], run[1], { stdio: quiet ? 'ignore' : 'inherit', timeout: 300000 }); } catch { throw new Error('the font build script failed'); }
  if (!exists(built)) throw new Error('the font build script produced no file');
  return built;
}
function rebuild() {
  const p = probe();
  if (!p.terminal) { console.error('认不出终端，请用 --terminal 指定 / cannot tell which terminal this is; pass --terminal'); process.exit(2); }
  let built;
  try { built = buildFont(p); } catch (e) { console.error(`字体生成失败 / font build failed: ${e.message}`); process.exit(1); }
  console.log(`主字体 / main font: ${p.font.configured} (${p.font.file})，行距 × ${p.font.scaleH}，字距 × ${p.font.scaleW}`);
  install(built);
  console.log(`\n下一步 / next: ${p.map.restart ?? ''}; node tools/setup.mjs check`);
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

  // 1. 字体
  let fontRoute = p.route, fontFile = FONT_SRC, useStandard = false;
  if (p.route === 'rebuild-font') {
    try { fontFile = buildFont(p, true); done.push(`Built the font for ${p.font.configured} (line height × ${p.font.scaleH}, letter spacing × ${p.font.scaleW}).`); }
    catch (e) { fontRoute = 'rebuild-failed'; warnings.push(`Could not build a fitted font: ${e.message}. Installed the default font (made for Maple Mono / JetBrains Mono), which will show seams with this main font.`); askUser.push('Building a fitted font failed. Use the standard-character drawing instead? (Otherwise fix the cause above and run this command again.)'); }
  } else if (p.route === 'rebuild-font-needs-python') {
    askUser.push('A font fitted to your terminal font needs uv (https://docs.astral.sh/uv/) or Python with fonttools and skia-pathops. Install uv and run this command again, or use the standard-character drawing?');
  } else if (p.route === 'cannot-read-terminal-font') {
    askUser.push(`Could not find the file of the terminal's main font (configured: ${p.font?.configured ?? 'unknown'}). Which font file does the terminal use? Then follow "Rebuilding the font by hand" in INSTALL.md. Or use the standard-character drawing.`);
  } else if (p.route === 'ask-user-which-terminal') {
    askUser.push(`Which terminal do you use? Found on this machine: ${p.candidates.join(', ') || 'none recognised'}. Then run: node tools/setup.mjs auto --terminal NAME`);
  } else if (p.route === 'standard-characters') { useStandard = true; warnings.push(p.map.steps); }
  // 已经装着一份、而且和终端的字符格对得上（可能是上次按用户的字体生成的）：留着，不用默认版本去覆盖
  const keep = p.route === 'bundled-font-as-is' && p.hudFont.installed;
  install(keep ? null : fontFile, useStandard);
  done.push(keep ? 'The installed font already fits the terminal; kept it. Connected the status line scripts.' : `Installed the font to ${path.join(userFontDir(), 'MokerHud.ttf')} and connected the status line scripts.`);

  // 2. 终端配置：只自动改“加一行就行”的文本配置
  if (p.terminal && !useStandard) {
    const m = p.map, simple = m.how === 'config' && ['ghostty', 'kitty'].includes(p.terminal);
    if (simple) {
      const cur = read(m.file), has = cur.split('\n').some((l) => !/^\s*#/.test(l) && /Moker HUD/.test(l) && /E15F/i.test(l));
      if (has) done.push(`${m.file} already tells ${p.terminal} to use Moker HUD.`);
      else {
        backup(m.file, backups);
        const kept = cur.split('\n').filter((l) => !(/Moker HUD/.test(l) && /(font-codepoint-map|symbol_map)/.test(l) && !/^\s*#/.test(l))); // 旧版本写的范围不够，换掉
        fs.mkdirSync(path.dirname(m.file), { recursive: true });
        fs.writeFileSync(m.file, `${kept.join('\n').replace(/\n*$/, '')}\n${m.line}\n`);
        done.push(`Added "${m.line}" to ${m.file}.`);
      }
      userMustDo.push(`Restart the terminal: ${m.restart}.`);
    } else if (m.how === 'config') {
      userMustDo.push(`In ${m.file}, set: ${m.line.replace('MAIN FONT', p.font?.configured || 'MAIN FONT')} (${m.restart}). This terminal is not verified; the agent may edit the file for the user, keeping a backup.`);
    } else if (m.how === 'gui') userMustDo.push(`${m.steps} Then ${m.restart}.`);
    if (!p.terminalVerified) warnings.push(`${p.terminal} has not been verified with the bundled font. If the self-check fails twice, use the standard-character drawing. Please report the result at https://github.com/mokeryes/moker-hud/issues with the output of "node tools/setup.mjs probe".`);
  }

  // 3. Claude Code 的状态栏命令
  const prefix = useStandard && !WIN ? 'MOKER_HUD_FONT=0 ' : '';
  const claudeCmd = WIN ? 'node "%USERPROFILE%\\.claude\\moker-claude-hud.mjs"' : `${prefix}node "$HOME/.claude/moker-claude-hud.mjs"`;
  const cs = path.join(HOME, '.claude', 'settings.json');
  if (exists(path.dirname(cs))) {
    let cfg = {}, ok = true;
    if (exists(cs)) { try { cfg = JSON.parse(read(cs)); } catch { ok = false; } }
    const cur = cfg?.statusLine?.command;
    if (!ok) askUser.push(`${cs} is not valid JSON, so it was left alone. Set statusLine there by hand: {"type":"command","command":${JSON.stringify(claudeCmd)},"padding":0,"refreshInterval":30}`);
    else if (cur && !/moker-claude-hud/.test(cur)) askUser.push(`Claude Code already has a different status line: ${JSON.stringify(cfg.statusLine)}. Replace it with moker-hud? If yes, set statusLine in ${cs} to {"type":"command","command":${JSON.stringify(claudeCmd)},"padding":0,"refreshInterval":30} and tell the user the old value so they can go back.`);
    else if (cur === claudeCmd) done.push('Claude Code already uses moker-hud as its status line.');
    else { backup(cs, backups); cfg.statusLine = { refreshInterval: 30, ...(cfg.statusLine || {}), type: 'command', command: claudeCmd, padding: 0 }; fs.writeFileSync(cs, `${JSON.stringify(cfg, null, 2)}\n`); done.push(`Set the Claude Code status line in ${cs}.`); }
  } else warnings.push('Claude Code does not seem to be installed (no ~/.claude directory); skipped its status line.');
  if (useStandard && WIN) userMustDo.push('On Windows, set the environment variable MOKER_HUD_FONT=0 for your user account so that the status line uses standard characters.');

  // 4. agy 的状态栏命令（它自己的 --install 会写好）
  const as = path.join(HOME, '.gemini', 'antigravity-cli', 'settings.json');
  if (exists(path.dirname(as))) {
    let cur = null, ok = true;
    if (exists(as)) { try { cur = JSON.parse(read(as))?.statusLine?.command ?? null; } catch { ok = false; } }
    if (!ok) askUser.push(`${as} is not valid JSON, so it was left alone.`);
    else if (cur && !/moker-agy-hud/.test(cur)) askUser.push(`Antigravity CLI already has a different status line command: ${cur}. Replace it with moker-hud? If yes, run: node "${path.join(HOME, '.gemini', 'antigravity-cli', 'moker-agy-hud.mjs')}" --install`);
    else { backup(as, backups); if (sh(process.execPath, [path.join(HOME, '.gemini', 'antigravity-cli', 'moker-agy-hud.mjs'), '--install'])) done.push(`Set the Antigravity CLI status line in ${as}.`); else warnings.push('Could not set the Antigravity CLI status line; run its script with --install by hand.'); }
  }

  // 5. omp：扩展在 install() 里已经接好，下次启动 omp 就会加载
  if (exists(ompShim())) done.push(`Connected the omp (oh-my-pi) extension at ${ompShim()}. It loads the next time omp starts and draws below the input box; omp's own status line stays.`);

  if (!useStandard && p.terminal) userMustDo.push('After restarting, run in that terminal: node tools/setup.mjs check   and answer its one question. If the answer is no, run: node tools/setup.mjs font   restart, and check once more. If it is still no, use the standard-character drawing (put MOKER_HUD_FONT=0 before the status line command).');
  console.log(JSON.stringify({ scenario, terminal: p.terminal, terminalVerified: p.terminalVerified, mainFont: p.font?.configured ?? null, fontRoute, drawing: useStandard ? 'standard characters' : 'bundled font',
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

if (cmd === 'probe') console.log(JSON.stringify(probe(), null, 2));
else if (cmd === 'install') install();
else if (cmd === 'omp') { if (!installOmp(process.argv.includes('--standard'))) process.exitCode = 1; }
else if (cmd === 'font') rebuild();
else if (cmd === 'auto') auto();
else if (cmd === 'check') await check();
else console.log('node tools/setup.mjs auto | probe | install | omp | font | check   [--terminal ghostty|iterm2|kitty|wezterm|alacritty|vscode|windows-terminal|apple-terminal]');
