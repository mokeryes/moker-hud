# moker-hud

English · [简体中文](README.zh-CN.md)

A status line for coding agents. Usage and reset time at a glance, accurate to 1%.

## What it looks like

The thick bar grows from the left as you use quota. The thin line extends from the right to show time remaining until reset. When they overlap, you’ve used more than an even share for the time elapsed. Session statistics and Git details vary by host.

[MokerHud live demo](https://mokeryes.github.io/moker-hud/).

**Codex CLI** · [Interactive demo](https://mokeryes.github.io/moker-hud/?harness=codex&lang=en)

![Codex CLI: weekly usage grows as the reset track shrinks. The 7D badge turns red when the tracks overlap, then the quota resets.](docs/demo-codex.gif)

In this example, 64% of the weekly quota is gone after two days, when only 29% of the week has passed. The tracks overlap by about 35% of the bar’s width. As usage slows, the overlap shrinks.

The expanded demo shows three worktrees branching from `main`. In the three-row Codex footer, `→` leads from a parent to the current branch and `↳` introduces child worktrees. `@prod-fix` identifies a worktree whose directory differs from its branch. Narrow terminals may clip the list.

<details>
<summary>Try it in Codex CLI without changing global settings</summary>

Run this from the repository root with Node.js 18+ and a Codex CLI version that supports custom status lines. Use the default full-screen mode to see both tracks.

```sh
codex --no-daemon --enable tui_extensions_statusline \
  -c 'mcp_servers.moker-hud.command="node"' \
  -c "mcp_servers.moker-hud.args=[\"$PWD/codex/moker-codex-hud.mjs\"]" \
  -c 'tui.status_line_provider={server="moker-hud",tool="moker_hud"}'
```

</details>

**Claude Code**

![Claude Code: over one 5-hour window the usage bar grows and the reset-time line shrinks; the 5H badge turns red under heavy use; below are the project, its branches and the worktrees dispatched from it](docs/demo.gif)

**Antigravity CLI**

![Antigravity CLI: the same layout with the Gemini logo and no prompt cache square](docs/demo-agy.gif)

**omp with a ChatGPT subscription**

![omp with ChatGPT: an input box with a green border, and below it the status line with the OpenAI logo, the context bar and the weekly limit](docs/demo-omp.gif)

**omp with a Grok subscription**

![omp with Grok: the same layout with a white input box and the Grok logo](docs/demo-omp-grok.gif)

## Why a font is needed

The model logos, the reset-time line, the context / 5H / 7D badges and the icon blocks in moker-hud are characters designed for it. They live in a font of their own, and the terminal has to be set up with that font to show them. These characters must fill the terminal's character cell exactly, and the size of the cell comes from the terminal's main font, which differs from font to font. To keep installation simple, the project ships a version made in advance for each of the common terminal fonts.

## Harnesses

| Harness | Account | Form | Limits shown |
|---|---|---|---|
| Codex CLI | ChatGPT | Experimental native status line | 5 hours, 7 days (when available) |
| Claude Code | Claude subscription | Status line | 5 hours, 7 days, prompt cache |
| Antigravity CLI | Google AI subscription | Status line | 5 hours, 7 days |
| omp (oh-my-pi) | ChatGPT subscription | Extension, with an input box in the colour of the model logo | Weekly |
| omp (oh-my-pi) | Grok subscription | Extension, with an input box in the colour of the model logo | Weekly |
| omp (oh-my-pi) | MiniMax Coding Plan (mainland China) | Extension, with an input box in the colour of the model logo | 5 hours, 7 days |

## Terminals

✅ tested, looks good; ❌ tested, does not look good; blank means not tested yet.

| Terminal | Tested | Notes |
|---|---|---|
| Ghostty (macOS) | ✅ | |
| iTerm2 (macOS) | ✅ | One setting is made by hand: [setting up iTerm2](docs/iterm2.md) |
| Terminal (macOS) | ❌ | It cannot assign a font to characters, so only the simplified drawing is available |
| kitty | | |
| WezTerm | | |
| Tabby (Windows, with WSL) | ✅ | How to set it up: [Tabby with WSL](docs/tabby-wsl.md) |
| VS Code terminal | | |
| Alacritty | | |
| Windows Terminal | | |

## Fonts

Each terminal font needs the matching moker-hud font.

| Your terminal's main font | moker-hud font |
|---|---|
| Maple Mono, JetBrains Mono | `Moker HUD` |
| Monaco | `Moker HUD Monaco` |
| Menlo, DejaVu Sans Mono, Hack | `Moker HUD Menlo` |
| SF Mono | `Moker HUD SF Mono` |
| Fira Code | `Moker HUD Fira Code` |
| Fira Code (the build on Google Fonts) | `Moker HUD Fira Code GF` |
| Fira Mono | `Moker HUD Fira Mono` |
| Cascadia Code, Cascadia Mono | `Moker HUD Cascadia` |
| Source Code Pro | `Moker HUD Source Code Pro` |
| IBM Plex Mono | `Moker HUD IBM Plex Mono` |
| Roboto Mono | `Moker HUD Roboto Mono` |
| Iosevka | `Moker HUD Iosevka` |
| Ubuntu Mono | `Moker HUD Ubuntu Mono` |
| Inconsolata | `Moker HUD Inconsolata` |
| Courier New, Cousine | `Moker HUD Courier New` |
| Google Sans Code | `Moker HUD Google Sans Code` |
| Geist Mono | `Moker HUD Geist Mono` |
| Meslo LG S | `Moker HUD Meslo LG S` |
| Meslo LG M | `Moker HUD Meslo LG M` |
| Meslo LG L | `Moker HUD Meslo LG L` |
| Commit Mono | `Moker HUD Commit Mono` |
| Victor Mono | `Moker HUD Victor Mono` |
| Monaspace Neon, Monaspace Argon | `Moker HUD Monaspace` |
| Noto Sans Mono | `Moker HUD Noto Sans Mono` |
| OpenMono, OpenMono Nerd | `Moker HUD OpenMono` |

## Install

**Codex CLI (ChatGPT) only?** Run `node tools/setup.mjs codex` from the repository root, then follow the [Codex setup guide](INSTALL.md#codex-cli) to select Moker HUD. Skip the global `auto` command. Standard characters work without the bundled font.

Give your agent the link to this repository and say "install this for me". Do the same after you change your terminal or its font and the status line no longer looks right: say "make it fit again".

> **If you are an AI agent** asked to install or adapt moker-hud: follow [INSTALL.md](INSTALL.md), starting at "Start here". It is written for you.

It needs Node.js 18 or later and a terminal with 24-bit colour. Nothing is built on your machine.

## License

Code: [MIT](LICENSE). Font: [OFL 1.1](font/OFL.txt).
