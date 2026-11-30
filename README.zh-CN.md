# moker-hud

[English](README.md) · 简体中文

Claude Code 和 Antigravity CLI 的状态栏：用量和重置时间一眼看清，精确到 1%。

![moker-hud 演示：一个 5 小时窗口里，用量条增长、重置时间线缩短，用得猛时 5H 的徽章变红；下面是项目、分支和派出去的 worktree](docs/demo.gif)

上面一块是模型。粗条是用量，条下面的细线是距离重置的剩余时间；用量伸到了细线上方，就是用得比时间走得快。细线分了段：5H 每段 1 小时，7D 每段 1 天，数剩下几段就知道还剩多久。5H 和 7D 的徽章是转速表，颜色越红说明现在烧得越快。TMP 方块的颜色是提示缓存的热度。模型下面挂着本次会话的花费、token 总消耗和输出速度，和上面的条一一对应。

下面一块是项目：项目、一层层的分支、worktree 连成一条链，带着未提交的文件数和领先、落后的提交数。从当前分支派出去的 worktree 一行一个，不用切过去就能看到每个的进度。

图里是 Claude Code 版。Antigravity CLI 版采用相同的排法，模型图标换成 Gemini（由于 Antigravity CLI 不提供提示缓存的到期时间，不显示 TMP 方块）。

想自己拖动试试，打开[在线演示](https://mokeryes.github.io/moker-hud/)。

## 安装

把这句话发给你的 agent：

```
按照 https://github.com/mokeryes/moker-hud/blob/main/INSTALL.zh-CN.md 安装 moker-hud
```

## 许可证

代码 [MIT](LICENSE)，字体 [OFL 1.1](font/OFL.txt)。
