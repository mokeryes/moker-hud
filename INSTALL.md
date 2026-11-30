# Installing moker-hud

English · [简体中文](INSTALL.zh-CN.md)

This document is written for the agent doing the installation (a person can follow it too). For what the project is and how it looks, see the [README](README.md).

## Rules for the agent

- **Say what you will change before you change the user's configuration.** Installation edits the terminal's configuration and the settings files of Claude Code and agy. Tell the user which file you are about to change and what it will contain; leave everything else in those files as it is.
- **Keep a record of an existing status line.** If the user already has a `statusLine`, tell them its current value so they can go back to it later.
- **You cannot see the terminal.** Only the user can see whether the font works and the bars line up. After installing, ask the user to run the demo script and describe or screenshot the result. Do not decide for yourself that it "looks fine".
- **Only the user can restart the terminal.** The font and the terminal configuration take effect after a restart.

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

## Where it works

**It has only been verified on macOS with Ghostty and the Maple Mono NF CN font.** Check the user's setup before installing, and handle other cases as follows:

| Case | What to do |
|---|---|
| The terminal's main font is not Maple Mono NF CN | [Rebuild the font](#rebuilding-the-font) after installing. The bundled glyphs must fill the terminal's character cell exactly, so their size has to match the main font; otherwise thin lines vary in thickness and blocks show gaps or overlap |
| The terminal is not Ghostty | The terminal must be able to render given code points with a given font. No other terminal has been tested; if it cannot do this, use the [standard-character drawing](#without-the-bundled-font) |
| Linux | The install script puts the font in `~/.local/share/fonts`. Not tested |
| The user does not want to install a font | Use the [standard-character drawing](#without-the-bundled-font) |

Also required: Node.js 18 or later and a terminal with 24-bit colour. The drawing without the bundled font also needs a Nerd Font (for the icons before the project and branch names).

## Steps

### 1. Get the project and run the install script

```sh
git clone https://github.com/mokeryes/moker-hud.git
cd moker-hud
sh tools/install.sh
```

The script does two things:

- It copies `font/MokerHud.ttf` to the font directory (`~/Library/Fonts` on macOS, `~/.local/share/fonts` elsewhere).
- It links the two status line scripts to `~/.claude/moker-claude-hud.mjs` and `~/.gemini/antigravity-cli/moker-agy-hud.mjs`. A missing target directory is skipped; an existing regular file of the same name is renamed to `.bak`, not deleted.

Because these are links, and both scripts import `lib/core.mjs` from the repository, the cloned directory must not be deleted or moved afterwards.

### 2. Make the terminal use the bundled font

Ghostty: add one line to `~/.config/ghostty/config`.

```
font-codepoint-map = U+E100-U+E15F=Moker HUD
```

If you are upgrading from an older version, this line used to read `U+E100-U+E11F`. Change it to the range above, or the newer glyphs will show as boxes.

Then ask the user to **quit Ghostty completely and open it again**.

### 3. Set the status line command

Claude Code: set `statusLine` in `~/.claude/settings.json` and leave the other fields as they are.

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

### 4. Ask the user to check the result

```sh
node tools/demo.mjs
```

It draws a few typical sets of values twice, once with the bundled font and once with standard characters (it draws the Claude Code version, and the project block is this repository itself). Ask the user to look at the bundled-font group:

| What the user sees | Cause | What to do |
|---|---|---|
| Bars, badges and icons are boxes with question marks | The terminal did not find the font, or the code point range does not cover the glyphs | Check the configuration from step 2 (the range must reach `U+E15F`) and make sure the terminal was restarted |
| The time line varies in thickness, or there are gaps between cells | The font's size does not match the terminal's main font | [Rebuild the font](#rebuilding-the-font) |
| The three cells of an icon block or logo show gaps or do not line up | Same as above | Same as above |
| Blocks in neighbouring rows touch or overlap | Same as above | Same as above |

## Rebuilding the font

You need [uv](https://docs.astral.sh/uv/) (or install the Python packages `fonttools` and `skia-pathops` yourself). First find the file of the terminal's main font. In Ghostty the font's name can be found like this:

```sh
ghostty +show-config | grep '^font-family'
```

Then point `--base` at the regular-weight file of that font:

```sh
uv run --with fonttools --with skia-pathops python3 font/build_font.py --base ~/Library/Fonts/MainFont-Regular.ttf
sh tools/install.sh
```

Finally ask the user to restart the terminal.

## Without the bundled font

When the script cannot find the font it switches to standard characters by itself: blocks are full row height and text has a dark background; the body of the time line is half a row high and only the cell at its end is full height, with the same precision; segments are told apart by alternating colours only, without notches; badges are not shown; the model icon is `✳` (Claude) or `✦` (Gemini), and the other icons are Nerd Font symbols.

If the font is installed but the terminal cannot use it, force this with an environment variable: put `MOKER_HUD_FONT=0` before the status line command. `MOKER_HUD_FONT=1` forces the bundled font instead.

## Uninstalling

- Set `statusLine` in the Claude Code / agy settings back to its previous value, or remove it.
- Delete the two links: `~/.claude/moker-claude-hud.mjs` and `~/.gemini/antigravity-cli/moker-agy-hud.mjs`.
- Delete the font `MokerHud.ttf` and remove the `font-codepoint-map` line from the terminal configuration.

## Files

| Path | Contents |
|---|---|
| `claude/moker-claude-hud.mjs` | Status line script for Claude Code |
| `agy/moker-agy-hud.mjs` | Status line script for agy |
| `lib/core.mjs` | Shared core: the whole layout, how blocks and bars are drawn, model names, git and branch relations, transcript statistics |
| `font/MokerHud.ttf` | The built font (56 custom glyphs, U+E110–U+E148: time line, badges, Claude and Gemini logos, short blocks and icon blocks) |
| `font/build_font.py` | Font build script |
| `font/letters.json` | Outlines of the badge letters and icons (taken from Maple Mono NF CN ExtraBold) |
| `font/claude-logo.svg`, `font/gemini-logo.svg` | Outlines of the Claude and Gemini logos (from Simple Icons) |
| `font/extract_letters.py` | Script that extracts letter and icon outlines from the open-source font |
| `font/OFL.txt` | License of the font |
| `tools/install.sh` | Installs the font and links the two scripts |
| `tools/demo.mjs` | Shows how the status line really looks in the terminal |
| `tools/make_demo_gif.py` | Generates the animation in the README |
| `tests/` | Automated tests: `node --test tests/`; after an intended change in appearance, update the snapshots with `UPDATE_SNAPSHOTS=1 node --test tests/` |
| `docs/index.html` | The live demo page |
| `docs/demo.gif` | The animation in the README |

Code comments and the output of `tools/demo.mjs` are in Chinese.

## License

- Code: [MIT](LICENSE).
- Font (`font/MokerHud.ttf` and `font/letters.json`): [SIL Open Font License 1.1](font/OFL.txt). The outlines of the badge letters and of the icons in the icon blocks come from the NF edition of [Maple Mono](https://github.com/subframe7536/maple-font) (some of the icons are from the Nerd Fonts symbols it includes). Maple Mono is licensed under OFL 1.1, and fonts derived from it must keep the same license.
- The outlines of the Claude and Gemini logos come from [Simple Icons](https://simpleicons.org) (CC0). The logos themselves are trademarks of Anthropic and Google and are used here only to show which company the current model belongs to. This project is not affiliated with either company.
