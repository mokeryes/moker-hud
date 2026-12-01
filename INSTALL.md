# Installing moker-hud

English · [简体中文](INSTALL.zh-CN.md)

This document is written for the agent doing the installation (a person can follow it too). For what the project is and how it looks, see the [README](README.md).

## Start here

The user asked you to install moker-hud, or to make it fit after they changed their terminal or font. Both are the same procedure.

1. **Find out whether it is already installed.** Look at `~/.claude/moker-claude-hud.mjs` (or `~/.gemini/antigravity-cli/moker-agy-hud.mjs`). On macOS and Linux it is a link; on Windows it is a one-line file containing a path. If it points into a moker-hud directory, go to that directory and run `git pull`. If nothing is there, clone the project to a place where it can stay (the status line keeps using this directory):

   ```sh
   git clone https://github.com/mokeryes/moker-hud.git
   ```

2. **Run one command in that directory:**

   ```sh
   node tools/setup.mjs auto
   ```

   It detects the terminal and its font, builds a fitted font if needed, installs it, adds the line to the terminal's configuration where that is a plain config file, and sets the status line command for Claude Code and Antigravity CLI. Every file it changes is backed up first as `NAME.moker-hud.bak`.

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
- Input box: the extension registers a composer shape named "Moker HUD" and switches to it: a rounded box in the colour of the model logo (green for GPT, white for Grok), lined up with the status line below, with no status line of omp's in it. The cursor in the box is the terminal's own cursor; the extension sets its colour to match (OSC 12) and gives it back when omp exits (OSC 112). It does not change the shape saved in the user's settings. To keep the user's own shape and cursor colour, start omp with `MOKER_HUD_COMPOSER=0`; the shape can then still be picked under Appearance → Composer Shape. The first start after an update may still draw omp's own box once.
- 5H / 7D limits: taken from omp's usage reports for the provider of the current model, so they appear only for subscription logins that report such windows. A ChatGPT subscription reports only the weekly limit, so only the 7D bar is shown. A Grok subscription (SuperGrok, X Premium) reports weekly credits, shown as the 7D bar; accounts that xAI bills by a monthly quota instead have no bar. With an API key there are no limit bars.
- Prompt cache square (`TMP`): not shown. omp does not give extensions the cache's lifetime or expiry time (checked on omp 19.4.0), and a ChatGPT login has no fixed cache lifetime, so there is nothing to count down.
- Cost, tokens and speed: cost and total tokens are omp's own session figures; speed is the output tokens of the last reply divided by the time from its first token to its end.
- Model icon: with the bundled font, GPT models show the 3-cell OpenAI logo (`U+E149–U+E14B`) and Grok models the Grok logo (`U+E14C–U+E14E`); without it they fall back to `❂` and `◐`.

## Where it works

The bundled font only looks right when its glyphs fill the terminal's character cell exactly. That depends on the terminal, on the terminal's main font, and on any line-height or letter-spacing adjustment. So installation is an adaptation to the user's setup, not a fixed recipe.

| Terminal | Status |
|---|---|
| Ghostty (macOS) | Verified |
| iTerm2 (macOS) | Verified |
| kitty, WezTerm, VS Code terminal, Windows Terminal | Not verified. The steps below follow each terminal's documentation |
| Alacritty, macOS Terminal | Cannot assign a font to a range of characters. Use the [standard-character drawing](#without-the-bundled-font) |

Linux and Windows have not been tested at all. The font shipped in the repository is built for Maple Mono; JetBrains Mono happens to have the same cell and works with it unchanged. Any other main font needs a rebuild, which `tools/setup.mjs` does for you.

Also required: Node.js 18 or later and a terminal with 24-bit colour. Rebuilding the font needs [uv](https://docs.astral.sh/uv/), or Python with `fonttools` and `skia-pathops`. The drawing without the bundled font needs a Nerd Font (for the icons before the project and branch names).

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
| `terminal` | Which terminal this is, or `null` if it cannot tell. Inside tmux or another multiplexer the outer terminal is often hidden: ask the user which terminal they use and run `probe --terminal NAME` (names: `ghostty iterm2 kitty wezterm alacritty vscode windows-terminal apple-terminal`). `candidates` lists the terminals found on the machine |
| `font` | The terminal's main font as configured, the font file found for it, and the line-height and letter-spacing factors. Read `font.note`: some settings cannot be read reliably |
| `match` | Whether the installed (or shipped) Moker HUD font fits that cell |
| `map` | How this terminal is told to use Moker HUD for the range `U+E100-U+E15F`: a config line (`how: "config"`), steps in the settings window (`"gui"`), or not possible (`"none"`) |
| `route` | What to do next, see below |

### 2. Follow the route

| `route` | What to do |
|---|---|
| `ask-user-which-terminal` | Ask the user, then probe again with `--terminal` |
| `bundled-font-as-is` | `node tools/setup.mjs install` |
| `rebuild-font` | `node tools/setup.mjs font` (add `--terminal NAME` if you passed it to `probe`). It builds the font for the terminal's current main font and spacing and installs it |
| `rebuild-font-needs-python` | Tell the user that uv (or Python) is needed for a fitted font and ask whether to install it. If not, use the standard-character drawing |
| `cannot-read-terminal-font` | Ask the user for the main font's name or file. With a file: `uv run --with fonttools --with skia-pathops python3 font/build_font.py --base FILE --out /tmp/MokerHud.ttf`, then copy the result over the installed `MokerHud.ttf`. If the user cannot tell, use the standard-character drawing |
| `standard-characters` | `node tools/setup.mjs install` for the scripts, then follow [Without the bundled font](#without-the-bundled-font) |

`install` copies the font to the user's font directory and connects the two scripts to `~/.claude/moker-claude-hud.mjs` and `~/.gemini/antigravity-cli/moker-agy-hud.mjs`. A missing target directory is skipped; an existing regular file of the same name is renamed to `.bak`. On macOS and Linux these are links, on Windows one-line files that import the script. Either way both scripts import `lib/core.mjs` from the repository, so the cloned directory must not be deleted or moved afterwards.

### 3. Make the terminal use the bundled font

Use what `probe` printed under `map`, then have the user restart as `map.restart` says.

- **Ghostty**: add `font-codepoint-map = U+E100-U+E15F=Moker HUD` to `~/.config/ghostty/config`, then quit Ghostty completely and open it again. (Upgrading from an old version: the range used to end at `U+E11F`.)
- **iTerm2**: this is set in the settings window, so the user has to do it. Settings → Profiles → Text → Manage Special Exceptions: add an entry from `U+E100` to `U+E15F` with the font Moker HUD.
- **kitty** (not verified): add `symbol_map U+E100-U+E15F Moker HUD` to `kitty.conf` and restart kitty.
- **WezTerm** (not verified): `config.font = wezterm.font_with_fallback({ 'Main Font', 'Moker HUD' })`.
- **VS Code terminal** (not verified): `"terminal.integrated.fontFamily": "'Main Font', 'Moker HUD'"`.
- **Windows Terminal** (not verified): `"font": { "face": "Main Font, Moker HUD" }`.

For a terminal marked "not verified", say so to the user before changing its configuration, and rely on step 5 to judge the result.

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
| Boxes or question marks | The terminal is not using Moker HUD for these characters | Check step 3 and that the terminal was really restarted |
| Seams between cells, halves of an icon shifted, a time line of uneven thickness, rows overlapping | The font does not fit the terminal's cell | `node tools/setup.mjs font`, restart, check again. If `probe` showed a `font.note` about pixel-based spacing, ask the user to express it as a percentage or remove it |
| Still wrong after two rounds | This terminal scales or positions fallback glyphs in its own way | Use the [standard-character drawing](#without-the-bundled-font) and tell the user why |

`node tools/demo.mjs` shows more cases (it draws the Claude Code version with typical values, in both drawings) if the user wants to see the whole status line before using it.

If the terminal was one marked "not verified", ask the user to report the result, working or not, at https://github.com/mokeryes/moker-hud/issues with the terminal, its version, the main font and the output of `probe`. That is how the table at the top gets longer.

## When the user changes the terminal font

The font size does not matter. A different font family, line height or letter spacing does: the cell changes and the bundled glyphs no longer fit. Run

```sh
node tools/setup.mjs auto
```

again (it rebuilds the font and, for a new terminal, sets up that terminal too), restart the terminal and repeat the self-check. `node tools/setup.mjs probe` tells you at any time whether the installed font still fits (`match`).

## Rebuilding the font by hand

`tools/setup.mjs font` is a wrapper around the build script. To call it yourself, point `--base` at the regular-weight file of the terminal's main font; `--scale-height` and `--scale-width` are the terminal's line-height and letter-spacing factors (1 when untouched):

```sh
uv run --with fonttools --with skia-pathops python3 font/build_font.py --base ~/Library/Fonts/MainFont-Regular.ttf --out /tmp/MokerHud.ttf
```

Without `--out` it overwrites `font/MokerHud.ttf` in the repository, which is the default build for Maple Mono.

## Without the bundled font

When the script cannot find the font it switches to standard characters by itself: blocks are full row height and text has a dark background; the body of the time line is half a row high and only the cell at its end is full height, with the same precision; segments are told apart by alternating colours only, without notches; badges are not shown; the model icon is `✳` (Claude) or `✦` (Gemini), and the other icons are Nerd Font symbols.

If the font is installed but the terminal cannot use it, force this with an environment variable: put `MOKER_HUD_FONT=0` before the status line command. `MOKER_HUD_FONT=1` forces the bundled font instead.

## Uninstalling

- Set `statusLine` in the Claude Code / agy settings back to its previous value, or remove it.
- Delete the two links: `~/.claude/moker-claude-hud.mjs` and `~/.gemini/antigravity-cli/moker-agy-hud.mjs`.
- omp: delete `~/.omp/agent/extensions/moker-hud.js`.
- Delete the font `MokerHud.ttf` and remove the `font-codepoint-map` line from the terminal configuration.
- Files changed by `auto` have a backup next to them named `NAME.moker-hud.bak`, taken before the first change.

## Files

| Path | Contents |
|---|---|
| `claude/moker-claude-hud.mjs` | Status line script for Claude Code |
| `agy/moker-agy-hud.mjs` | Status line script for agy |
| `omp/moker-omp-hud.mjs` | Extension for omp (oh-my-pi) |
| `lib/core.mjs` | Shared core: the whole layout, how blocks and bars are drawn, model names, git and branch relations, transcript statistics |
| `font/MokerHud.ttf` | The built font (62 custom glyphs, U+E110–U+E14E: time line, badges, Claude, Gemini, OpenAI and Grok logos, short blocks and icon blocks) |
| `font/build_font.py` | Font build script |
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
- The outlines of the Claude, Gemini and OpenAI logos come from [Simple Icons](https://simpleicons.org) (CC0; the OpenAI one from version 13); the Grok outline comes from [LobeHub Icons](https://github.com/lobehub/lobe-icons) (MIT). The logos themselves are trademarks of Anthropic, Google, OpenAI and xAI and are used here only to show which company the current model belongs to. This project is not affiliated with any of these companies.
