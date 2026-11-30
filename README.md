# moker-hud

English · [简体中文](README.zh-CN.md)

A status line for Claude Code and Antigravity CLI. Usage and reset time at a glance, accurate to 1%.

![moker-hud demo: over one 5-hour window the usage bar grows and the reset-time line shrinks; the 5H badge turns red under heavy use; below are the project, its branches and the worktrees dispatched from it](docs/demo.gif)

The top block is the model. The thick bar is usage; the thin line under it is the time left until the limit resets. When the bar reaches over the line, you are using quota faster than time is passing. The line is cut into segments: one hour each for 5H, one day each for 7D, so counting the segments tells you how long is left. The 5H and 7D badges work like a tachometer: the redder the badge, the faster you are burning quota right now. The colour of the TMP square is how warm the prompt cache is. Under the model hang the session's cost, total tokens and output speed, each lined up with the bar above it.

The bottom block is the project: project, branch after branch, and worktree in one chain, with the number of uncommitted files and the commits ahead and behind. Each worktree dispatched from the current branch gets its own row, so you can see how every one of them is doing without switching to it.

The picture shows the Claude Code version. The Antigravity CLI version uses the same layout with the Gemini logo as the model icon. It has no TMP square, because Antigravity CLI does not report when the prompt cache expires.

To try it yourself, open the [live demo](https://mokeryes.github.io/moker-hud/).

## Install

Send this to your agent:

```
Install moker-hud by following https://github.com/mokeryes/moker-hud/blob/main/INSTALL.md
```

## License

Code: [MIT](LICENSE). Font: [OFL 1.1](font/OFL.txt).
