# Installing moker-hud

English · [简体中文](INSTALL.zh-CN.md)

This document is written for the agent doing the installation (a person can follow it too). For what the project is and how it looks, see the [README](README.md).

## Start here

**For Codex CLI (ChatGPT) alone**, follow only the [Codex CLI section](#codex-cli) for setup or adjustments. Skip the global `node tools/setup.mjs auto` command, which can change other hosts.

The user asked you to install moker-hud, or to make it fit after they changed their terminal or font. Both are the same procedure.

1. **Find out whether it is already installed.** Look at `~/.claude/moker-claude-hud.mjs` (or `~/.gemini/antigravity-cli/moker-agy-hud.mjs`). On macOS and Linux it is a link; on Windows it is a one-line file containing a path. If it points into a moker-hud directory, go to that directory and run `git pull`. If nothing is there, clone the project to a place where it can stay (the status line keeps using this directory):

   ```sh
   git clone https://github.com/mokeryes/moker-hud.git
   ```

2. **Run one command in that directory:**

   ```sh
   node tools/setup.mjs auto
   ```

   It detects the terminal and its main font, installs the prebuilt font that fits it, adds the line to the terminal's configuration where that is a plain config file, sets the status line command for Claude Code and Antigravity CLI, and records which terminal uses the font. Every file it changes is backed up first as `NAME.moker-hud.bak`.

3. **Read the JSON it prints and act on it:**
   - `done` and `backups`: tell the user what was changed and where the backups are.
   - `userMustDo`: things only the user can do, such as restarting the terminal, a setting in a settings window, and the self-check. Pass them on.
   - `askUser`: questions that need the user's decision. Ask them together, in one message.
   - `warnings`: tell the user.

4. **Self-check.** After the restart the user runs `node tools/setup.mjs check` in that terminal and answers its one question. If the answer is no, follow [step 5 below](#5-have-the-user-run-the-self-check).

That is all in the usual case. The rest of this document explains what `auto` does and what to do when it cannot finish.

## Rules for the agent

- **The request to install is the permission to change what installation needs**: the font directory, the terminal's configuration, and the status line setting of Claude Code and agy. Do not ask before each file. Change them, keep the backups, and report everything in one message afterwards, including how to undo it.
- **One exception: an existing status line that is not moker-hud.** `auto` leaves it alone and puts a question into `askUser`. Replace it only if the user says yes, and tell them the old value.
- **You cannot see the terminal.** Only the user can see whether the font works and the bars line up. Never decide for yourself that it "looks fine"; use the self-check.
- **Only the user can restart the terminal.** The font and the terminal configuration take effect after a restart.
- **Disturb the user as little as possible.** Collect what you need to ask or tell into as few messages as you can.

## Codex CLI

When signed in with ChatGPT, you can enable the experimental native status line described in the [Codex 0.177.3 guide](https://github.com/openai/codex/blob/rust-v0.177.3/codex-rs/skills/src/assets/samples/create-statusline/SKILL.md). Moker HUD shows the model, context usage, tokens and Git information, plus 5-hour and 7-day limits when available. Cost is optional. Codex supplies no output speed field, so the HUD omits speed. The bundled font is optional. Without it, the HUD uses standard characters.

**Preview once**　With Node.js 18+, run this from the repository root. The overrides apply only to this process and leave global settings intact.

```sh
codex --no-daemon --enable tui_extensions_statusline \
  -c 'mcp_servers.moker-hud.command="node"' \
  -c "mcp_servers.moker-hud.args=[\"$PWD/codex/moker-codex-hud.mjs\"]" \
  -c 'tui.status_line_provider={server="moker-hud",tool="moker_hud"}'
```

The default layout shows usage growing from the left and a thin track for time remaining extending from the right. Overlap shows how far cumulative usage exceeds an even pace. The track is omitted if Codex supplies no reset time. Use the normal full-screen TUI with space for three footer rows. With `--no-alt-screen` or a single-row footer, insert `--env MOKER_HUD_CODEX_LAYOUT=inline` before `-- node` in the registration command below for percentages and a countdown. For missing glyphs, add `--env MOKER_HUD_FONT=0` there.

[Interactive demo](https://mokeryes.github.io/moker-hud/?harness=codex&lang=en)

The expanded demo shows three worktrees branching from `main`. In the three-row Codex footer, `→` leads from a parent to the current branch and `↳` introduces child worktrees. `@prod-fix` identifies a worktree whose directory differs from its branch. Narrow terminals may clip the list.

**Persistent setup**

With Node.js 18+, run this from the root of a checkout you plan to keep. It registers the local MCP server and enables custom status lines in Codex only. It stops if an existing server of that name is disabled or runs a different command. It leaves fonts and other hosts untouched.

```sh
node tools/setup.mjs codex
```

Restart Codex, open a new session and select `/statusline` → **Choose a status line provider** → **Moker HUD**. Press **F2** for diagnostics if it is missing.

To set the environment variables above, use manual registration instead. Check `codex mcp get moker-hud` first. Only run the following if the name is unused, then restart Codex and select Moker HUD.

```sh
codex mcp add moker-hud -- node "$PWD/codex/moker-codex-hud.mjs"
codex features enable tui_extensions_statusline
```

**Revert or uninstall**

Switch back to the built-in status line in `/statusline`. To unregister the server too, verify that it still points to this script before running `codex mcp remove moker-hud`. For Codex alone, stop here.

## What it is

A status line for Claude Code and Antigravity CLI (agy). Both versions share one layout.

### The Claude Code and agy versions

```
[logo] Fable 5.2·M ━━[TMP]██   [CTX]context usage   [5H]5H usage      [7D]7D usage
 │                                                      5H time          7D time
 └─[$] 1.23 ─────────────────[Σ] 266K ─────────────[»] 62 t/s ──────────────────

[dir] project ━━[branch] main ●4 ↑1
                 ├─[branch+worktree] feat/login ●2 ↑5 ↓1  3m ago
                 └─[branch] hotfix/timeout ●1 ━━[worktree] prod-fix  2h ago
```

The model block (the first three rows):

- Each cell of a usage bar has 8 steps: every 1% of change moves the bar by at least 1/8 of a cell. Bars come in two sizes. Small: 13 cells for context, 15 for 5H, 14 for 7D. Medium: 20, 20 and 21 cells. The largest size that fits is used. In the two sizes, bar length divided by bar height is about the golden ratio to the 4th and 5th power, so that bars never look long and thin.
- The gap between units is fixed per size (5 cells for small, 8 for medium, about 0.382 of the bar length), and the row starts at the left. When the terminal is wider than the 109 columns the medium size needs, the bars do not grow; the extra width stays empty on the right.
- The reset time is a thin line in the top 1/8 of the row below the usage bar, with its right end under the bar's right end. If the line sits directly under the filled part of the bar, you are using quota faster than time is passing; a gap between the two means there is room to spare.
- The time line is cut into natural units: 5 segments for 5H (one hour each), 7 for 7D (one day each). Neighbouring segments alternate in colour with a notch between them, so the number of segments left is the number of hours or days left. To make every segment a whole number of cells, the 5H bar is always a multiple of 5 cells wide and the 7D bar a multiple of 7, which is why the three bars differ by a cell or two.
- At the left end of each bar is a small badge with vertical letters: CTX (context), 5H, 7D. The 5H and 7D badges work like a tachometer: the colour shows how fast quota is being used right now. Speed = recent rate of use ÷ the rate that would last exactly until the reset (5H looks at the last 10 minutes, 7D at the last 2 hours). Idle is dark teal, 1× is yellow-green, 2× and above is red.
- After the model name, a short line leads to a small square with a TMP badge. Its colour is how warm the prompt cache is: bright orange right after a reply, fading over time, bright yellow in the last 5 minutes, grey once it has expired. While the cache is valid the next message reads the context at one tenth of the price; after it expires the context is rewritten at full price. The cache belongs to the model and is lost when you switch models, which is why it is joined to the model. (agy does not report when the prompt cache expires, so the agy version does not show this square.)
- A line drops from the model icon, turns in the third row and runs to the right end of the first row. Three stat blocks sit on it, each under its unit in the first row: cost under the model, total tokens under the context bar, output speed under 5H.
  - Equivalent API cost: an estimate in US dollars at official list prices, not an actual bill. Claude Code supplies this number. agy does not, so the script computes it from the model and token counts of every reply in the session transcript, using the price table in `lib/core.mjs` (input, output and cache-read tokens; cache storage and web search fees are not included). Replies from models missing in the table are not priced; the amount then ends in `+`, meaning the real figure is higher. The table was filled in from the official pricing pages on 2026-11-30 and needs updating when models are added or prices change.
  - Total tokens: input + output + cache writes, without cache reads. The Claude Code version includes subagents.
  - Output speed: output tokens of the latest reply divided by the time it took, including the wait for the first token. Useful only for comparing faster and slower.
  - The last two are computed from the session transcript file, entirely on your machine, and cost no tokens. The transcript format is not a documented interface; when it cannot be read, `—` is shown.

The project block (after an empty row):

- The session name is not shown. Claude Code and agy display it themselves.
- The first row is a chain: the project name (always the repository name), branch after branch, and the worktree (only when you are in an additional worktree). Outside a git repository only the directory name is shown.
- The last branch is the current one, followed by `●N` (N files with uncommitted changes), `↑N` and `↓N`. If the branch has an upstream, ↑↓ are relative to it. Otherwise they are relative to the parent branch: how many commits this branch has added, and how many the parent has added since they diverged.
- When a branch and its worktree have the same name (or the worktree is named after the last part of the branch, like `feat/login` and `login`), they are merged into one block with both icons side by side.
- Each worktree dispatched from the current branch gets its own row under the current branch, with its state and how long ago its last commit was. At most 4 rows; beyond that the last row reads "… N more".
- Git does not record which branch a branch was created from, so the parent relation is inferred, and only among branches that are checked out in some worktree: if a worktree's directory lies inside another worktree's directory (for example `project/.claude/worktrees/x`), the outer one is the parent; the main directory's branch and branches with an upstream have no parent; any other branch takes the closest long-lived branch.

Other notes:

- The usage bars, badges and cache square in the first row are full row height, and the time line sits directly under the usage bar. With the bundled font, the icon blocks in the stats row and the project rows are slightly shorter than the row (1/12 off the top and the bottom) and text has no background, so a thin gap separates neighbouring rows.
- When the terminal is too narrow, the layout gives way in steps: the small bar size, then smaller gaps, then the 7D bar, the cache square and the 5H bar are dropped in that order. The stats row drops blocks from the end. The project row shortens the longest names one by one and, if that is not enough, leaves out the branches in the middle.
- The width a status line can actually use is 4 columns less than the terminal width; the script already allows for this. If lines end in an ellipsis or too much space is left on the right, put `MOKER_HUD_MARGIN=number` before the status line command.
- Only two pieces of text appear in the status line ("3m ago" and "… N more"). They are shown in Chinese or English depending on the system language: `MOKER_HUD_LANG=zh` or `en` sets it directly; otherwise `LC_ALL`, `LC_MESSAGES` and `LANG` are checked, and a value starting with `zh` means Chinese; on macOS, where a terminal's `LANG` is often English, the system's preferred language is checked as well; anything else gives English.
- The script keeps a few small state files in a `moker-hud` folder in the system's temporary directory (how far each transcript has been read, git results cached for 5 seconds, the usage history behind the tachometer, the system language cached for a day). Files not updated for 7 days are removed automatically, and deleting them by hand does no harm.

### What differs in the agy version

- Model icon: with the bundled font, Gemini models show the 3-cell Gemini logo (`U+E146–U+E148`) and Claude models the Claude logo; without the font they fall back to `✦` and `✳`.
- Prompt cache square (`TMP`): agy does not report the cache expiry time, so no `TMP` square follows the model.
- 5H / 7D limits: agy passes the remaining share of each limit in buckets per model family (`gemini*` / `3p*`). The script takes only the buckets of the current model's family and converts them to percent used.

### The omp version

omp (oh-my-pi) has no status line command, so there moker-hud is an omp extension (`omp/moker-omp-hud.mjs`). `auto` and `install` connect it by writing a one-line file, `~/.omp/agent/extensions/moker-hud.js`, that points at the extension; `node tools/setup.mjs omp` does only that step (add `--standard` for the standard-character drawing). It loads the next time omp starts.

- Place: the extension draws below the input box. omp's own status line stays where it is; an extension cannot replace it.
- Making moker-hud the only status display: the installer does not change omp's settings. If the user wants it, merge the lines below into `~/.omp/agent/config.yml` and restart omp. With no segments, omp's status line takes up no row (checked on omp 19.4.0); `preset: minimal` only shortens it. While a subagent or a background job is running, omp adds its own badge and the line comes back for that time.

  ```yaml
  statusLine:
    preset: custom
    leftSegments: []
    rightSegments: []
    showHookStatus: false
  ```
- Input box: the extension registers a composer shape named "Moker HUD" and switches to it: a rounded box in the colour of the model logo (green for GPT, white for Grok, red for MiniMax), lined up with the status line below, with no status line of omp's in it. The cursor in the box is the terminal's own cursor; the extension sets its colour to match (OSC 12) and gives it back when omp exits (OSC 112). It does not change the shape saved in the user's settings. To keep the user's own shape and cursor colour, start omp with `MOKER_HUD_COMPOSER=0`; the shape can then still be picked under Appearance → Composer Shape. The first start after an update may still draw omp's own box once.
- 5H / 7D limits: taken from omp's usage reports for the provider of the current model, so they appear only for subscription logins that report such windows. A ChatGPT subscription reports only the weekly limit, so only the 7D bar is shown. A Grok subscription (SuperGrok, X Premium) reports weekly credits, shown as the 7D bar; accounts that xAI bills by a monthly quota instead have no bar. With an API key there are no limit bars.
- MiniMax Coding Plan for mainland China (`minimax-code-cn`): such a login is an API key, and omp's own usage provider covers only the international plan ([can1357/oh-my-pi#12448](https://github.com/can1357/oh-my-pi/issues/12448)). The extension therefore registers a usage provider for `minimax-code-cn` itself, which reads the plan's 5-hour and 7-day windows from MiniMax (`/v1/token_plan/remains`); omp caches the report like a built-in one, so `omp usage` and `/usage` show it too. The registration goes away with the block in `omp/moker-omp-hud.mjs` once omp supports `minimax-code-cn`.
- Prompt cache square (`TMP`): not shown. omp does not give extensions the cache's lifetime or expiry time (checked on omp 19.4.0), and a ChatGPT login has no fixed cache lifetime, so there is nothing to count down.
- Cost, tokens and speed: cost and total tokens are omp's own session figures; speed is the output tokens of the last reply divided by the time from its first token to its end.
- Model icon: with the bundled font, GPT models show the 3-cell OpenAI logo (`U+E149–U+E14B`), Grok models the Grok logo (`U+E14C–U+E14E`) and MiniMax models the MiniMax logo (`U+E152–U+E154`); without it they fall back to `❂`, `◐` and `≈`.

## Where it works

The status line has two drawings. The full one uses a small font that ships with the project, for the badges, the time line, the logos and the icon blocks. The simplified one uses only standard characters. Which one is used is decided per terminal, each time the status line runs: a terminal that was set up for the font during installation gets the full drawing, every other terminal gets the simplified one. So one machine can have several terminals, each with the drawing it can show.

### Terminals

| Terminal | Status | Drawing |
|---|---|---|
| Ghostty (macOS) | Tested | Full |
| iTerm2 (macOS) | Tested | Full. The user makes one setting by hand: [docs/iterm2.md](docs/iterm2.md) |
| Terminal (macOS) | Tested | Simplified: it cannot assign a font to a range of characters |
| kitty | Not tested yet | |
| WezTerm | Not tested yet | |
| Tabby (Windows, with WSL) | Tested | Full. Set up by hand: [docs/tabby-wsl.md](docs/tabby-wsl.md) |
| VS Code terminal | Not tested yet | |
| Alacritty | Not tested yet | Simplified: it cannot assign a font to a range of characters |
| Windows Terminal | Not tested yet | |

Linux and Windows have not been tested at all. Inside tmux or another multiplexer the status line cannot see the terminal outside it; there it uses the full drawing whenever any terminal has been set up for it.

### Fonts

The glyphs have to fill the terminal's character cell, and the cell comes from the terminal's main font. The repository therefore carries one prebuilt font per cell shape, listed below. `tools/setup.mjs` measures the main font and installs the nearest one, so nothing has to be built on the user's machine. Each prebuilt font has its own name; that is how two terminals with different main fonts can each have the one that fits.

| Made for | Font name | Cell (width × height, in font sizes) |
|---|---|---|
| Maple Mono, JetBrains Mono | `Moker HUD` | 0.600 × 1.320 |
| Monaco | `Moker HUD Monaco` | 0.600 × 1.333 |
| Menlo, DejaVu Sans Mono, Hack | `Moker HUD Menlo` | 0.602 × 1.164 |
| SF Mono | `Moker HUD SF Mono` | 0.618 × 1.178 |
| Fira Code | `Moker HUD Fira Code` | 0.615 × 1.231 |
| Fira Code (Google Fonts build) | `Moker HUD Fira Code GF` | 0.600 × 1.312 |
| Fira Mono | `Moker HUD Fira Mono` | 0.600 × 1.200 |
| Cascadia Code, Cascadia Mono | `Moker HUD Cascadia` | 0.586 × 1.162 |
| Source Code Pro | `Moker HUD Source Code Pro` | 0.600 × 1.257 |
| IBM Plex Mono | `Moker HUD IBM Plex Mono` | 0.600 × 1.300 |
| Roboto Mono | `Moker HUD Roboto Mono` | 0.600 × 1.319 |
| Iosevka | `Moker HUD Iosevka` | 0.500 × 1.250 |
| Ubuntu Mono | `Moker HUD Ubuntu Mono` | 0.500 × 1.000 |
| Inconsolata | `Moker HUD Inconsolata` | 0.500 × 1.049 |
| Courier New, Cousine | `Moker HUD Courier New` | 0.600 × 1.133 |
| Google Sans Code | `Moker HUD Google Sans Code` | 0.600 × 1.252 |
| Geist Mono | `Moker HUD Geist Mono` | 0.600 × 1.300 |
| Meslo LG S | `Moker HUD Meslo LG S` | 0.602 × 1.262 |
| Meslo LG M | `Moker HUD Meslo LG M` | 0.602 × 1.359 |
| Meslo LG L | `Moker HUD Meslo LG L` | 0.602 × 1.555 |
| Commit Mono | `Moker HUD Commit Mono` | 0.600 × 1.100 |
| Victor Mono | `Moker HUD Victor Mono` | 0.600 × 1.350 |
| Monaspace Neon, Monaspace Argon | `Moker HUD Monaspace` | 0.620 × 1.200 |
| Noto Sans Mono | `Moker HUD Noto Sans Mono` | 0.600 × 1.362 |
| OpenMono, OpenMono Nerd | `Moker HUD OpenMono` | 0.600 × 1.250 |

The numbers are in `font/metrics.json`. A main font that is not listed gets the nearest entry; the installer says how far off it is (`fit`: `exact`, `close`, or `approximate`). With an approximate fit the badges may be slightly taller or shorter than the bars. The same font name can have different cells in different releases (Fira Code is listed twice for that reason), which is why the installer measures the file instead of going by the name. So far the first row has been checked by eye in both tested terminals, and Ubuntu Mono in iTerm2.

Also required: Node.js 18 or later and a terminal with 24-bit colour. The simplified drawing needs a Nerd Font for the icons before the project and branch names.

## Steps by hand

`node tools/setup.mjs auto` does steps 1 to 4 below in one go. Follow them one by one only when `auto` could not finish or the user wants to see each step. The tool runs on macOS, Linux and Windows.

### 1. Get the project and probe the environment

```sh
git clone https://github.com/mokeryes/moker-hud.git
cd moker-hud
node tools/setup.mjs probe
```

`probe` prints JSON. The fields that matter:

| Field | Meaning |
|---|---|
| `terminal` | Which terminal this is, or `null` if it cannot tell. Inside a multiplexer it is a guess from what the environment still shows: confirm it with the user, and pass `--terminal NAME` if it is wrong (names: `ghostty iterm2 kitty wezterm tabby alacritty vscode windows-terminal apple-terminal`). `candidates` lists the terminals found on the machine |
| `font` | The terminal's main font as configured, the font file found for it, its cell, and the line-height and letter-spacing factors. Read `font.note`: some settings cannot be read reliably |
| `variant` | The prebuilt font chosen for that cell: its name, file, and `fit`. `fit: "unknown"` means the main font's file was not found and the default was chosen |
| `map` | How this terminal is told to use that font for the range `U+E100-U+E15F`: a config line (`how: "config"`), steps in the settings window (`"gui"`), or not possible (`"none"`) |
| `configured` | The terminals already set up for the font on this machine (from `configFile`) |
| `route` | What to do next, see below |

### 2. Follow the route

| `route` | What to do |
|---|---|
| `ask-user-which-terminal` | Ask the user, then run `auto --terminal NAME` |
| `font` | `node tools/setup.mjs auto` installs the chosen font and records the terminal |
| `standard-characters` | `node tools/setup.mjs auto` connects the scripts and records that this terminal uses the simplified drawing |

`auto` copies the chosen font to the user's font directory and connects the scripts to `~/.claude/moker-claude-hud.mjs` and `~/.gemini/antigravity-cli/moker-agy-hud.mjs`. A missing target directory is skipped; an existing regular file of the same name is renamed to `.bak`. On macOS and Linux these are links, on Windows one-line files that import the script. Either way the scripts import `lib/core.mjs` from the repository, so the cloned directory must not be deleted or moved afterwards. It also writes which terminal uses which font to `~/.config/moker-hud/terminals.json`; the status line reads that file each time it runs.

### 3. Make the terminal use the bundled font

Use what `probe` printed under `map` (it already contains the right font name; "Moker HUD" below stands for it), then have the user restart as `map.restart` says. `auto` does this by itself for Ghostty and kitty.

- **Ghostty**: `font-codepoint-map = U+E100-U+E15F=Moker HUD` in `~/.config/ghostty/config`, then quit Ghostty completely and open it again.
- **iTerm2**: this is set in the settings window, so the user has to do it. Settings → Profiles → Text: tick "Use a different font for non-ASCII text", then Manage Special Exceptions: add an entry from `U+E100` to `U+E15F` with the font Moker HUD. Point the user to [docs/iterm2.md](docs/iterm2.md), which shows the dialog, and tell them the font name.
- **kitty** (not tested): `symbol_map U+E100-U+E15F Moker HUD` in `kitty.conf`, then restart kitty.
- **WezTerm** (not tested): `config.font = wezterm.font_with_fallback({ 'Main Font', 'Moker HUD' })`.
- **Tabby** (not tested): Settings → Appearance → Fallback font.
- **VS Code terminal** (not tested): `"terminal.integrated.fontFamily": "'Main Font', 'Moker HUD'"`.
- **Windows Terminal** (not tested): `"font": { "face": "Main Font, Moker HUD" }`.

For a terminal marked "not tested", say so to the user before changing its configuration, and rely on step 5 to judge the result.

### 4. Set the status line command

Claude Code: set `statusLine` in `~/.claude/settings.json` and leave the other fields as they are. On Windows write the path with `%USERPROFILE%`.

```json
{
  "statusLine": {
    "type": "command",
    "command": "node \"$HOME/.claude/moker-claude-hud.mjs\"",
    "padding": 0
  }
}
```

Adding `"refreshInterval": 30` (in seconds) is recommended. Without it the status line is redrawn only when something happens in the conversation, so while idle the time line does not move and the cache square does not change colour.

agy: run the command below once. It writes `statusLine` into `~/.gemini/antigravity-cli/settings.json`.

```sh
node ~/.gemini/antigravity-cli/moker-agy-hud.mjs --install
```

It writes the full path of the current node binary. With a node whose path contains its version number, as with Homebrew, run the command again after upgrading node.

### 5. Have the user run the self-check

After the terminal was restarted, ask the user to run this **in that terminal** and to tell you, group by group, whether what they see matches the description under it:

```sh
node tools/setup.mjs check
```

| What the user reports | Cause | What to do |
|---|---|---|
| Boxes or question marks | The terminal is not using the font for these characters | Check step 3 and that the terminal was really restarted |
| Badges a little taller or shorter than the bars, a time line that sits slightly off | The prebuilt font is only close to the main font's cell (`fit` was `approximate`), or the user changed line height or letter spacing | Tell the user it is a small mismatch. If it bothers them: `node tools/setup.mjs standard` |
| Seams, halves of an icon shifted, rows overlapping | This terminal scales or positions these glyphs in its own way | `node tools/setup.mjs standard` and tell the user why |

`node tools/setup.mjs standard [--terminal NAME]` switches that terminal to the simplified drawing; running `auto` again switches it back.

`node tools/demo.mjs` shows more cases (it draws the Claude Code version with typical values, in both drawings) if the user wants to see the whole status line before using it.

If the terminal was one marked "not tested", ask the user to report the result, working or not, at https://github.com/mokeryes/moker-hud/issues with the terminal, its version, the main font and the output of `probe`. That is how the table at the top gets longer.

## Easter egg

Do this only when the user asks for it by name: they say "奶龙" or "Nailong". Do not offer it otherwise.

```sh
node tools/setup.mjs logo gemini nailong
```

Gemini models then show a small yellow figure instead of the Gemini logo. The command records the choice in `~/.config/moker-hud/terminals.json` and reinstalls the fonts of the terminals already set up; the user has to quit the terminal completely and open it again. It shows only in the full drawing. `node tools/setup.mjs logo gemini default` brings the Gemini logo back.

## When the user changes the terminal font

The font size does not matter. A different font family, line height or letter spacing does: the cell changes. Run

```sh
node tools/setup.mjs auto
```

again in that terminal. It measures the new main font, installs the prebuilt font nearest to it and puts its name into the terminal's configuration. Then restart the terminal and repeat the self-check.

## Adding a font to the list

For maintainers; users never need this. `font/build_font.py` generates the fonts from `font/metrics.json` and needs [uv](https://docs.astral.sh/uv/), or Python with `fonttools` and `skia-pathops`.

```sh
uv run --with fonttools --with skia-pathops python3 font/build_font.py --base MainFont-Regular.ttf --print-metrics
uv run --with fonttools --with skia-pathops python3 font/build_font.py --all
```

The first command prints the numbers to put into a new entry of `font/metrics.json`; the second rebuilds every font.

## Without the bundled font

In a terminal that was not set up for the font, the status line draws with standard characters by itself: blocks are full row height and text has a dark background; the body of the time line is half a row high and only the cell at its end is full height, with the same precision; segments are told apart by alternating colours only, without notches; badges are not shown; the model icon is a symbol (`✳` for Claude, `✦` for Gemini, `❂` for GPT, `◐` for Grok, `≈` for MiniMax), and the other icons are Nerd Font symbols.

To force one drawing regardless of the terminal, put `MOKER_HUD_FONT=0` (standard characters) or `MOKER_HUD_FONT=1` (bundled font) before the status line command.

## Uninstalling

For Codex alone, use the removal instructions under [Codex CLI](#codex-cli) and skip the steps below.

- Set `statusLine` in the Claude Code / agy settings back to its previous value, or remove it.
- Delete the two links: `~/.claude/moker-claude-hud.mjs` and `~/.gemini/antigravity-cli/moker-agy-hud.mjs`.
- omp: delete `~/.omp/agent/extensions/moker-hud.js`.
- Delete the fonts whose file names start with `MokerHud`, remove the `font-codepoint-map` line from the terminal configuration, and delete `~/.config/moker-hud`.
- Files changed by `auto` have a backup next to them named `NAME.moker-hud.bak`, taken before the first change.

## Files

| Path | Contents |
|---|---|
| `claude/moker-claude-hud.mjs` | Status line script for Claude Code |
| `agy/moker-agy-hud.mjs` | Status line script for agy |
| `omp/moker-omp-hud.mjs` | Extension for omp (oh-my-pi) |
| `lib/core.mjs` | Shared core: the whole layout, how blocks and bars are drawn, model names, git and branch relations, transcript statistics |
| `font/MokerHud.ttf` | The built font (68 custom glyphs, U+E110–U+E154: time line, badges, Claude, Gemini, OpenAI, Grok and MiniMax logos, the easter egg, short blocks and icon blocks) |
| `font/metrics.json` | Cell metrics of common terminal fonts, one entry per prebuilt font |
| `font/prebuilt/` | The prebuilt fonts for main fonts other than Maple Mono / JetBrains Mono |
| `font/build_font.py` | Font build script (for maintainers) |
| `lib/terminal.mjs` | Which terminal this is, whether it uses the font, and which prebuilt font fits a cell |
| `font/letters.json` | Outlines of the badge letters and icons (taken from Maple Mono NF CN ExtraBold) |
| `font/claude-logo.svg`, `font/gemini-logo.svg`, `font/openai-logo.svg`, `font/grok-logo.svg` | Outlines of the Claude, Gemini, OpenAI and Grok logos (the first three from Simple Icons, Grok from LobeHub Icons) |
| `font/extract_letters.py` | Script that extracts letter and icon outlines from the open-source font |
| `font/OFL.txt` | License of the font |
| `tools/setup.mjs` | Install and adaptation tool: `probe`, `install`, `font`, `check` |
| `tools/install.sh` | Shortcut for `node tools/setup.mjs install` |
| `tools/demo.mjs` | Shows how the status line really looks in the terminal |
| `tools/make_demo_gif.py` | Generates the animation in the README |
| `tests/` | Automated tests: `node --test tests/`; after an intended change in appearance, update the snapshots with `UPDATE_SNAPSHOTS=1 node --test tests/` |
| `docs/index.html` | The live demo page |
| `docs/demo.gif` | The animation in the README |

Code comments and the output of `tools/demo.mjs` are in Chinese.

## License

- Code: [MIT](LICENSE).
- Font (`font/MokerHud.ttf` and `font/letters.json`): [SIL Open Font License 1.1](font/OFL.txt). The outlines of the badge letters and of the icons in the icon blocks come from the NF edition of [Maple Mono](https://github.com/subframe7536/maple-font) (some of the icons are from the Nerd Fonts symbols it includes). Maple Mono is licensed under OFL 1.1, and fonts derived from it must keep the same license.
- The outlines of the Claude, Gemini and OpenAI logos come from [Simple Icons](https://simpleicons.org) (CC0; the OpenAI one from version 13); the Grok outline comes from [LobeHub Icons](https://github.com/lobehub/lobe-icons) (MIT); the outline of the easter egg (`font/nailong-logo.svg`) was traced from the figure in the Google Antigravity logo. The logos themselves are trademarks of Anthropic, Google, OpenAI and xAI and are used here only to show which company the current model belongs to. This project is not affiliated with any of these companies.
