# moker-hud

[English](README.md) · 简体中文

给编程 agent 用的状态栏：用量和重置时间一眼看清，精确到 1%。

## 效果

粗条从左向右显示已用额度，细线从右向左显示距离重置还有多少时间。两条重叠，说明用量已经超过按时间均匀分配的额度。下方的会话统计和 Git 信息因宿主而异。

[MokerHud 在线演示](https://mokeryes.github.io/moker-hud/)。

**Codex CLI** · [交互演示](https://mokeryes.github.io/moker-hud/?harness=codex&lang=zh)

![Codex CLI：周额度用量增长，重置时间线缩短，双轨重叠时 7D 徽章变红，最后窗口重置](docs/demo-codex.gif)

示例中，前两天用掉了 64% 的周额度，时间只过去约 29%，两条轨道重叠了约 35% 的条长。随后用量增长放缓，重叠区逐渐缩小。

演示把从 `main` 派出的三个 Worktree 展开成树。Codex 实际页脚只有三行，底行用 `→` 连接父分支和当前分支，用 `↳` 引出子 Worktree。`@prod-fix` 表示目录名与分支名不同。终端较窄时，列表末尾可能被截断。

<details>
<summary>在 Codex CLI 中试用（不改全局配置）</summary>

在仓库根目录运行以下命令。使用 Node.js 18+ 和支持自定义状态栏的 Codex CLI，保持默认全屏模式以显示双轨。

```sh
codex --no-daemon --enable tui_extensions_statusline \
  -c 'mcp_servers.moker-hud.command="node"' \
  -c "mcp_servers.moker-hud.args=[\"$PWD/codex/moker-codex-hud.mjs\"]" \
  -c 'tui.status_line_provider={server="moker-hud",tool="moker_hud"}'
```

</details>

**Claude Code**

![Claude Code：一个 5 小时窗口里，用量条增长、重置时间线缩短，用得猛时 5H 的徽章变红；下面是项目、分支和派出去的 worktree](docs/demo.gif)

**Antigravity CLI**

![Antigravity CLI：同样的排法，Gemini 图标，没有提示缓存方块](docs/demo-agy.gif)

**omp，ChatGPT 订阅**

![omp 加 ChatGPT：绿色边框的输入框，下面是带 OpenAI 图标的状态栏、上下文条和周额度](docs/demo-omp.gif)

**omp，Grok 订阅**

![omp 加 Grok：同样的排法，白色边框的输入框和 Grok 图标](docs/demo-omp-grok.gif)

## 为什么要适配字体

moker-hud 里的模型 logo、重置时间线、上下文 / 5H / 7D 徽章和图标块都是自己设计的字符，放在一个专用的字体里，终端要配上这个字体才能显示它们。

这些字符必须正好铺满终端的字符格，而字符格的大小由终端的主字体决定，每种字体都不一样。

为了安装方便，本项目提前做好了一些搭配使用的字体文件。

## Harness 适配

| Harness | 账号 | 形式 | 显示的额度 |
|---|---|---|---|
| Codex CLI | ChatGPT | 实验性原生状态栏 | 5 小时、7 天（按可用数据展示） |
| Claude Code | Claude 订阅 | 状态栏 | 5 小时、7 天、提示缓存 |
| Antigravity CLI | Google AI 订阅 | 状态栏 | 5 小时、7 天 |
| omp（oh-my-pi） | ChatGPT 订阅 | 扩展，带一个和模型图标同色的输入框 | 周额度 |
| omp（oh-my-pi） | Grok 订阅 | 扩展，带一个和模型图标同色的输入框 | 周额度 |
| omp（oh-my-pi） | MiniMax 编程套餐（中国大陆） | 扩展，带一个和模型图标同色的输入框 | 5 小时、7 天 |

## 终端适配

✅ 测试过，效果好；❌ 测试过，效果不好；留空是还没测。

| 终端 | 测试 | 说明 |
|---|---|---|
| Ghostty（macOS） | ✅ | |
| iTerm2（macOS） | ✅ | 有一项设置要手动做：[在 iTerm2 里配置](docs/iterm2.zh-CN.md) |
| 终端（macOS 自带） | ❌ | 不能给字符指定字体，只能用简化画法, 易出现乱码 |
| kitty | | |
| WezTerm | | |
| Tabby（Windows，WSL） | ✅ | 配置方法：[在 Tabby 加 WSL 里配置](docs/tabby-wsl.zh-CN.md) |
| VS Code 终端 | | |
| Alacritty | | |
| Windows Terminal | | |

## 字体

不同的终端字体需要搭配相应的 moker-hud 字体使用.

| 终端的主字体 | moker-hud 字体 |
|---|---|
| Maple Mono、JetBrains Mono | `Moker HUD` |
| Monaco | `Moker HUD Monaco` |
| Menlo、DejaVu Sans Mono、Hack | `Moker HUD Menlo` |
| SF Mono | `Moker HUD SF Mono` |
| Fira Code | `Moker HUD Fira Code` |
| Fira Code（Google Fonts 上的版本） | `Moker HUD Fira Code GF` |
| Fira Mono | `Moker HUD Fira Mono` |
| Cascadia Code、Cascadia Mono | `Moker HUD Cascadia` |
| Source Code Pro | `Moker HUD Source Code Pro` |
| IBM Plex Mono | `Moker HUD IBM Plex Mono` |
| Roboto Mono | `Moker HUD Roboto Mono` |
| Iosevka | `Moker HUD Iosevka` |
| Ubuntu Mono | `Moker HUD Ubuntu Mono` |
| Inconsolata | `Moker HUD Inconsolata` |
| Courier New、Cousine | `Moker HUD Courier New` |
| Google Sans Code | `Moker HUD Google Sans Code` |
| Geist Mono | `Moker HUD Geist Mono` |
| Meslo LG S | `Moker HUD Meslo LG S` |
| Meslo LG M | `Moker HUD Meslo LG M` |
| Meslo LG L | `Moker HUD Meslo LG L` |
| Commit Mono | `Moker HUD Commit Mono` |
| Victor Mono | `Moker HUD Victor Mono` |
| Monaspace Neon、Monaspace Argon | `Moker HUD Monaspace` |
| Noto Sans Mono | `Moker HUD Noto Sans Mono` |
| OpenMono、OpenMono Nerd | `Moker HUD OpenMono` |

## 安装

**仅为 Codex CLI（ChatGPT）安装时**，在仓库根目录运行 `node tools/setup.mjs codex`，再按 [Codex 独立接入指南](INSTALL.zh-CN.md#codex-cli) 选择 Moker HUD，跳过全局 `auto`。无需安装专用字体也可使用标准字符模式。

把这个仓库的链接发给你的 agent，说一句“帮我安装”。以后换了终端或终端的字体、状态栏显示不对了，也是同样的做法：说一句“帮我重新适配”。

> **如果你是被要求安装或适配 moker-hud 的 AI agent**：按 [INSTALL.zh-CN.md](INSTALL.zh-CN.md) 做，从“从这里开始”读起。那份文档是写给你的。

需要 Node.js 18 或更高版本，以及支持 24 位真彩色的终端。你的机器上不需要生成任何东西。

## 许可证

代码 [MIT](LICENSE)，字体 [OFL 1.1](font/OFL.txt)。
