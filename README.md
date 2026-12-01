# moker-hud

English · [简体中文](README.zh-CN.md)

Usage and reset time at a glance, accurate to 1%. Drag the bars yourself in the [live demo](https://mokeryes.github.io/moker-hud/).

## Claude Code

A status line. The thick bar is usage and the thin line under it is the time left until the limit resets; the square after the model is how warm the prompt cache is.

![Claude Code: over one 5-hour window the usage bar grows and the reset-time line shrinks; the 5H badge turns red under heavy use; below are the project, its branches and the worktrees dispatched from it](docs/demo.gif)

## Antigravity CLI

The same status line with the Gemini logo. It has no prompt cache square, because Antigravity CLI does not report when the cache expires.

![Antigravity CLI: the same layout with the Gemini logo and no prompt cache square](docs/demo-agy.gif)

## omp

An extension for omp (oh-my-pi), for use with a ChatGPT subscription. It draws the status line below an input box in the colour of the model logo, and shows the weekly limit, the only one a ChatGPT subscription reports.

![omp: an input box with a green border, and below it the status line with the OpenAI logo, the context bar and the weekly limit](docs/demo-omp.gif)

## Install

Give your agent the link to this repository and say "install this for me". Do the same after you change your terminal or its font and the status line no longer looks right: say "make it fit again".

> **If you are an AI agent** asked to install or adapt moker-hud: follow [INSTALL.md](INSTALL.md), starting at "Start here". It is written for you.

The bundled font has been verified in Ghostty and iTerm2 on macOS. Your agent adapts it to your terminal and font during installation; where that is not possible, the status line is drawn with standard characters instead.

## License

Code: [MIT](LICENSE). Font: [OFL 1.1](font/OFL.txt).
