# moker-hud

Claude Code 和 Antigravity CLI（agy）的两行状态栏，带精确到 1% 的进度条。

```
✳ Fable·M │  hud-dev │ 上下文 │ 5H 用量 │ 7D 用量
 项目名 │ ⧉ worktree │ ⎇ 分支● ↑2 │ 5H 时间 │ 7D 时间
```

- 每根条 13 格，每格 8 小段：数值每变化 1%，条的长度至少变化 1/8 格。
- 一行高度 8 等分：用量条占下 7/8，重置时间是下一行最上面 1/8 的细线，上下紧贴。
- 时间细线出现在用量条正下方 = 超速；两者之间有空隙 = 还有余量。
- 5H 的时间线是紫色，7D 是金色；用量条越接近上限颜色越鲜艳。

## 目录

| 路径 | 内容 |
|---|---|
| `claude/moker-claude-hud.mjs` | Claude Code 的状态栏脚本 |
| `agy/moker-agy-hud.mjs` | agy 的状态栏脚本 |
| `font/build_font.py` | 生成字体 `font/MokerHud.ttf`（16 个自定义字符，U+E100–U+E117） |
| `tools/install.sh` | 安装字体并把两份脚本链接到配置目录 |
| `tools/demo.mjs` | 在终端里检查进度条的实际显示 |

## 安装

```sh
sh tools/install.sh
```

然后按脚本最后的提示，在 Ghostty 配置里加一行 `font-codepoint-map` 并重启。

没装字体的机器上，脚本会自动退回标准字符（条身半高，前沿那一格全高）。
也可以用环境变量强制切换：`MOKER_HUD_FONT=0` 用标准字符，`MOKER_HUD_FONT=1` 用自定义字体。

## 重新生成字体

字符要正好铺满终端的字符格，所以字体度量必须和终端主字体一致。换了主字体后重新生成：

```sh
uv run --with fonttools python3 font/build_font.py --base ~/Library/Fonts/你的主字体.ttf
sh tools/install.sh
```
