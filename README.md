# moker-hud

Claude Code 和 Antigravity CLI（agy）的两行状态栏，进度条精确到 1%。

```
✳ Fable·M │  hud-dev │ [CTX]上下文 │ [5H]5H 用量 │ [7D]7D 用量
 项目名 │ ⧉ worktree │ ⎇ 分支● ↑2     │     5H 时间 │     7D 时间
```

**[在线演示](https://mokeryes.github.io/moker-hud/)**：拖动滑块或点"播放"，在浏览器里看进度条的效果。

- **每 1% 都看得见**：每根条 13 格，每格 8 小段，数值每变化 1%，条的长度至少变化 1/8 格。
- **用量和重置时间上下紧贴**：用量条占满一整行的高度，带等高的深色背景；重置时间是下一行最上面 1/8 行高的细线。
- **一眼看出是否超速**：时间细线出现在用量条正下方就是超速；两者之间有空隙就是还有余量。
- **标签**：每根条左端有一个竖排的小徽章，标明 CTX（上下文）、5H、7D。
- **颜色**：用量条越接近上限越鲜艳；5H 的时间线是紫色，7D 是金色。
- **其余信息**：模型和思考强度、会话名、项目名、worktree、分支（改动标记、领先和落后的提交数）。

## 适用范围

**目前只在 macOS + Ghostty + Maple Mono NF CN 字体这一种环境下实际验证过。** 其他环境可能需要调整：

- **终端主字体不同**：用量条用标准字符画，任何字体下都正常。重置时间的细线和标签徽章用的是项目自带字体里的 11 个自定义字符，它们要正好铺满终端的字符格，所以字体尺寸必须和终端主字体一致。仓库里的 `font/MokerHud.ttf` 是按 Maple Mono NF CN 生成的；用别的主字体时，细线可能粗细不匀、徽章可能和条不等高，需要[重新生成字体](#重新生成字体)。
- **其他终端**：需要终端支持把指定的字符编号交给指定字体显示。Ghostty 的写法见下文；其他终端没有测试过。
- **Linux**：安装脚本会把字体装到 `~/.local/share/fonts`，但没有测试过。
- **不想装字体**：可以不装。脚本检测不到字体时，时间线会自动改用标准字符（线身半行高，只有端点那一格是全高的，精度不变），标签徽章不显示。

另外需要：Node.js 18 以上；支持 24 位真彩色的终端；一个 Nerd Font（项目名和会话名前的图标）。

## 安装

```sh
git clone https://github.com/mokeryes/moker-hud.git
cd moker-hud
sh tools/install.sh
```

安装脚本会安装字体，并把两份脚本链接到 `~/.claude/` 和 `~/.gemini/antigravity-cli/`。之后还有两步要手动做。

### 1. 让终端使用自定义字体

Ghostty：在 `~/.config/ghostty/config` 里加一行，然后完全退出并重开 Ghostty。

```
font-codepoint-map = U+E100-U+E11F=Moker HUD
```

### 2. 设置状态栏命令

Claude Code：在 `~/.claude/settings.json` 里加上

```json
{
  "statusLine": {
    "type": "command",
    "command": "node \"$HOME/.claude/moker-claude-hud.mjs\"",
    "padding": 0
  }
}
```

想让时间线在空闲时也自己走，可以再加一项 `"refreshInterval": 60`（单位是秒）。

agy：运行一次下面的命令，它会自动写好 agy 的设置。

```sh
node ~/.gemini/antigravity-cli/moker-agy-hud.mjs --install
```

### 检查效果

```sh
node tools/demo.mjs
```

它会用几组典型数值，把"自定义字体"和"标准字符"两种画法各画一遍。如果自定义字体那一组的时间线和徽章显示成方框问号，说明终端没有找到字体；如果时间线粗细不匀、格子之间有缝、或徽章和条不等高，说明字体尺寸和终端主字体不一致。

可以用环境变量强制切换画法：`MOKER_HUD_FONT=0` 用标准字符，`MOKER_HUD_FONT=1` 用自定义字体。

## 重新生成字体

需要 [uv](https://docs.astral.sh/uv/)（或自行安装 Python 的 `fonttools`）。把 `--base` 指向你终端主字体的文件：

```sh
uv run --with fonttools python3 font/build_font.py --base ~/Library/Fonts/你的主字体.ttf
sh tools/install.sh
```

然后重启终端。

## 目录

| 路径 | 内容 |
|---|---|
| `claude/moker-claude-hud.mjs` | Claude Code 的状态栏脚本 |
| `agy/moker-agy-hud.mjs` | agy 的状态栏脚本 |
| `font/MokerHud.ttf` | 字体成品（时间线和标签徽章用的 11 个自定义字符，U+E110–U+E11A） |
| `font/build_font.py` | 字体生成脚本 |
| `font/letters.json` | 徽章字母的轮廓（取自 Maple Mono ExtraBold） |
| `font/extract_letters.py` | 从开源字体里提取字母轮廓的脚本 |
| `font/OFL.txt` | 字体部分的许可证 |
| `tools/install.sh` | 安装字体并链接两份脚本 |
| `tools/demo.mjs` | 在终端里检查进度条的实际显示 |
| `docs/index.html` | 在线演示页面 |

## 许可证

- 代码：[MIT](LICENSE)。
- 字体（`font/MokerHud.ttf` 和 `font/letters.json`）：[SIL Open Font License 1.1](font/OFL.txt)。徽章里的字母轮廓取自 [Maple Mono](https://github.com/subframe7536/maple-font)，它按 OFL 1.1 授权，由它派生的字体必须沿用同一许可证。
