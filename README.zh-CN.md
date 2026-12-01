# moker-hud

[English](README.md) · 简体中文

用量和重置时间一眼看清，精确到 1%。想自己拖动试试，打开[在线演示](https://mokeryes.github.io/moker-hud/)。

## Claude Code

状态栏。粗条是用量，条下面的细线是距离重置的剩余时间；模型后面的方块是提示缓存的热度。

![Claude Code：一个 5 小时窗口里，用量条增长、重置时间线缩短，用得猛时 5H 的徽章变红；下面是项目、分支和派出去的 worktree](docs/demo.gif)

## Antigravity CLI

同一套状态栏，模型图标换成 Gemini。不显示提示缓存方块，因为 Antigravity CLI 不提供缓存的到期时间。

![Antigravity CLI：同样的排法，Gemini 图标，没有提示缓存方块](docs/demo-agy.gif)

## omp

omp（oh-my-pi）的扩展，配合 ChatGPT 或 Grok 订阅使用。状态栏画在输入框下方，输入框的颜色和模型图标一致；额度只显示周额度，这两种订阅报告的都是这一项。

![omp：绿色边框的输入框，下面是带 OpenAI 图标的状态栏、上下文条和周额度](docs/demo-omp.gif)

## 安装

把这个仓库的链接发给你的 agent，说一句“帮我安装”。以后换了终端或终端的字体、状态栏显示不对了，也是同样的做法：说一句“帮我重新适配”。

> **如果你是被要求安装或适配 moker-hud 的 AI agent**：按 [INSTALL.zh-CN.md](INSTALL.zh-CN.md) 做，从“从这里开始”读起。那份文档是写给你的。

自带字体的效果在 macOS 的 Ghostty 和 iTerm2 上验证过。安装时 agent 会按你的终端和字体做适配；做不到的环境改用标准字符画法。

## 许可证

代码 [MIT](LICENSE)，字体 [OFL 1.1](font/OFL.txt)。
