# moker-hud 安装说明

[English](INSTALL.md) · 简体中文

这份文档写给负责安装的 agent（人照着做也可以）。项目介绍和效果演示见 [README](README.zh-CN.md)。

## 给 agent 的约定

- **改用户的配置前先说明。** 安装会改动终端配置和 Claude Code / agy 的设置文件。改之前告诉用户要改哪个文件、改成什么；文件里已有的其他内容原样保留。
- **已有的状态栏设置先留底。** 如果用户已经配置了 `statusLine`，把原来的值告诉用户，方便以后换回去。
- **你看不到终端画面。** 字体是否生效、条是否对齐，只有用户能看到。装完后请用户运行演示脚本并描述或截图，不要自己判断"显示正常"。
- **重启终端只能由用户来做。** 字体和终端配置都要重启终端后才生效。

## 这是什么

Claude Code 和 Antigravity CLI（agy）的状态栏。两个版本共用同一套排法。

### Claude Code 版与 agy 版

```
[logo] Fable 5.2·M ━━[TMP]██   [CTX]上下文用量   [5H]5H 用量      [7D]7D 用量
 │                                                    5H 时间         7D 时间
 └─[$] 1.23 ─────────────────[Σ] 266K ──────────[»] 62 t/s ──────────────────

[目录] 项目 ━━[分支] main ●4 ↑1
               ├─[分支+worktree] feat/login ●2 ↑5 ↓1  3 分钟前
               └─[分支] hotfix/timeout ●1 ━━[worktree] prod-fix  2 小时前
```

模型区块（前三行）：

- 用量条每格 8 小段：数值每变化 1%，条的长度至少变化 1/8 格。条长分两档：小档是上下文 13 格、5H 15 格、7D 14 格，中档是 20、20、21 格，放得下哪一档就用哪一档。两档的条长 ÷ 条高分别约为黄金比例的 4 次幂和 5 次幂，这样条不会显得又细又长。
- 单位之间的间隔按档固定（小档 5 格，中档 8 格，约为条长的 0.382 倍），整体从左边排起。终端比中档需要的 109 列更宽时，条不再变长，多出来的宽度留在右边。
- 重置时间是用量条下一行最上面 1/8 行高的细线，右端和用量条对齐。时间细线出现在用量条正下方，就是用得比时间快；两者之间有空隙就是还有余量。
- 时间细线按自然单位分段：5H 分 5 段（每段 1 小时），7D 分 7 段（每段 1 天）。相邻两段颜色交替，中间留一道缺口，数剩下几段就是还剩几小时或几天。为了让每一段都是整数格，5H 条的宽度总是 5 的倍数，7D 条总是 7 的倍数，所以三个条的宽度会差一两格。
- 每根条左端有一个竖排的小徽章，标明 CTX（上下文）、5H、7D。5H 和 7D 的徽章是转速表：颜色表示现在烧得多快。倍速 = 最近的消耗速度 ÷ 刚好撑到重置的速度（5H 看最近 10 分钟，7D 看最近 2 小时）；没在用是暗青，1 倍是黄绿，2 倍以上是红。
- 模型名后面用短线连着一个带 TMP 徽章的小方块，用颜色表示提示缓存的热度：刚回复完是鲜艳的暖橙，随时间变淡；最后 5 分钟变成亮黄；失效后变灰。缓存有效时下一条消息按一成的价格读上下文，失效后要按全价重写。缓存是按模型算的，换模型就失效，所以它和模型连在一起。（agy 不提供提示缓存的到期时间，所以 agy 版不显示这一块。）
- 模型图标下面垂着一根线，在第三行拐弯后一直画到第一行的右端，上面嵌着三个数据块，和第一行上下对应：花费在模型下面，token 总消耗在上下文条下面，输出速度在 5H 下面。
  - 等额 API 花费：按官方标价估算的美元数，不是实际账单。Claude Code 直接给出这个数；agy 不给，脚本按会话记录里每条回复的模型和 token 数，用 `lib/core.mjs` 里的价格表自己算（输入、输出、缓存读取三项，不含缓存存储和联网搜索的费用）。价格表里没有的模型不计价，这时金额后面带一个 `+`，表示实际不止这些。价格表是 2026-11-30 按官方定价页填的，出了新模型或调价后需要更新。
  - token 总消耗：输入 + 输出 + 缓存写入，不算缓存读取；Claude Code 版会把子代理的用量一并计入。
  - 输出速度：最近一次回复的输出 token 数除以耗时（含等待首字的时间），只能看相对快慢。
  - 后两项是从会话记录文件里算出来的，全程在本机完成，不消耗 token。记录文件的格式官方没有承诺，读不懂时显示 `—`。

项目区块（空一行之后）：

- 会话名不显示，Claude Code 和 agy 自己会把它显示在界面上。
- 第一行是一条链：项目名（始终是仓库名）、一层层的分支、worktree（在额外的 worktree 里才有）。不是 git 仓库时只有目录名。
- 最后一个分支是当前分支，后面是 `●N`（N 个文件有改动还没提交）、`↑N`、`↓N`。分支有远端时，↑↓ 是相对远端的；没有远端时，是相对上一层分支的：多了几个提交、上一层在分叉之后又前进了几个提交。
- 分支和 worktree 同名（或者 worktree 名等于分支名最后一段，如 `feat/login` 和 `login`）时合成一块，图标块里并排放两个图标。
- 从当前分支派出去的 worktree 一行一个，挂在当前分支下面，各自带着状态和最近一次提交距今多久；最多 4 行，再多就写“还有 N 个”。
- git 不记录一个分支是从哪个分支分出来的，所以上下层关系是推断的，而且只在“正在某个 worktree 里被检出”的分支里找：worktree 的目录在另一个 worktree 的目录里面（比如 `项目/.claude/worktrees/x`），外面那个就是上一层；主目录的分支和有远端的分支没有上一层；其余的取最接近的长期分支。

其他：

- 第一行的用量条、徽章和缓存方块是整行高，时间线紧贴在用量条下面。装了自带字体时，数据行和项目行的图标块比行高矮一点（上下各缩 1/12），文字后面没有底色，所以上下两行之间有一条缝，不会粘在一起。
- 终端太窄放不下时会自动让步：先用小档，再把间隔缩小，然后依次收起 7D 条、缓存方块、5H 条；数据块那一行从后往前去掉数据块；项目行把最长的名称逐个截短，还放不下就省略中间的分支。
- 状态栏实际能用的宽度比终端列数少 4 列，脚本已经留出来了。如果行尾出现省略号或右边空得太多，在状态栏命令前加 `MOKER_HUD_MARGIN=数字` 调整。
- 状态栏里只有两处文字（“3 分钟前”和“还有 N 个”），按系统语言显示中文或英文。判断顺序：`MOKER_HUD_LANG=zh` 或 `en` 直接指定；否则看 `LC_ALL`、`LC_MESSAGES`、`LANG`，以 `zh` 开头就是中文；macOS 上终端的 `LANG` 常常是英文，所以还会看系统的首选语言；都不是就用英文。
- 脚本会在系统临时目录的 `moker-hud` 文件夹里放几个小的状态文件（记录文件的读取进度、缓存 5 秒的 git 结果、算转速用的用量历史、缓存一天的系统语言）。超过 7 天没更新的会自动删除，手动删掉也没关系。

### agy 版的差异

- 模型图标：装了自带字体时，Gemini 模型显示 3 格宽的 Gemini logo（`U+E146–U+E148`），Claude 模型显示 Claude logo；没装字体时分别退回 `✦` 和 `✳`。
- 提示缓存方块（`TMP`）：agy 不提供缓存到期时间，所以模型块后面不显示 `TMP` 方块。
- 5H / 7D 额度：agy 按模型家族分桶传入剩余额度比例（`gemini*` / `3p*`），脚本自动只取当前模型家族的桶并换算为已用百分比。

## 适用范围

**只在 macOS + Ghostty + Maple Mono NF CN 字体这一种环境下实际验证过。** 安装前先确认用户的环境，其他情况按下面处理：

| 情况 | 处理 |
|---|---|
| 终端主字体不是 Maple Mono NF CN | 安装后[重新生成字体](#重新生成字体)。自带字体里的字符要正好铺满终端的字符格，尺寸必须和主字体一致，否则细线粗细不匀、色块之间有缝或互相重叠 |
| 终端不是 Ghostty | 需要终端支持"把指定的字符编号交给指定字体显示"。没有测试过其他终端；如果做不到，用[标准字符画法](#不用自带字体) |
| Linux | 安装脚本会把字体装到 `~/.local/share/fonts`，没有测试过 |
| 用户不想装字体 | 用[标准字符画法](#不用自带字体) |

还需要：Node.js 18 以上；支持 24 位真彩色的终端。不用自带字体的画法还需要一个 Nerd Font（项目名、分支前的图标）。

## 安装步骤

### 1. 取得项目并运行安装脚本

```sh
git clone https://github.com/mokeryes/moker-hud.git
cd moker-hud
sh tools/install.sh
```

脚本做两件事：

- 把 `font/MokerHud.ttf` 复制到字体目录（macOS 是 `~/Library/Fonts`，其他系统是 `~/.local/share/fonts`）。
- 把两份状态栏脚本链接到 `~/.claude/moker-claude-hud.mjs` 和 `~/.gemini/antigravity-cli/moker-agy-hud.mjs`。目标目录不存在就跳过；已有的同名普通文件会改名为 `.bak`，不会被删除。

因为是链接，而且两份状态栏脚本都要引用仓库里的 `lib/core.mjs`，克隆下来的目录之后不能删除或移动。

### 2. 让终端使用自带字体

Ghostty：在 `~/.config/ghostty/config` 里加一行。

```
font-codepoint-map = U+E100-U+E15F=Moker HUD
```

从旧版本升级的话，这一行原来写的是 `U+E100-U+E11F`，要改成上面的范围，否则新增的字符会显示成方框。

然后请用户**完全退出并重开 Ghostty**。

### 3. 设置状态栏命令

Claude Code：在 `~/.claude/settings.json` 里设置 `statusLine`，其他字段保持不变。

```json
{
  "statusLine": {
    "type": "command",
    "command": "node \"$HOME/.claude/moker-claude-hud.mjs\"",
    "padding": 0
  }
}
```

建议加上 `"refreshInterval": 30`（单位是秒）：不加的话状态栏只在对话有动静时重画，空闲时时间线不会走，缓存方块也不会变色。

agy：运行一次下面的命令，它会写好 `~/.gemini/antigravity-cli/settings.json` 里的 `statusLine`。

```sh
node ~/.gemini/antigravity-cli/moker-agy-hud.mjs --install
```

它写入的是当前 node 的完整路径。用 Homebrew 这类带版本号路径的 node 时，升级 node 后需要重新运行一次。

### 4. 请用户检查效果

```sh
node tools/demo.mjs
```

它会用几组典型数值，把"自带字体"和"标准字符"两种画法各画一遍（画的是 Claude Code 版，项目区块用的是这个仓库本身）。请用户看"自带字体"那一组：

| 用户看到的 | 原因 | 处理 |
|---|---|---|
| 条、徽章、图标是方框问号 | 终端没有找到字体，或者字符编号的范围没有覆盖到 | 检查第 2 步的配置（范围要到 `U+E15F`），确认终端已重启 |
| 时间线粗细不匀，或格子之间有缝 | 字体尺寸和终端主字体不一致 | [重新生成字体](#重新生成字体) |
| 图标块或 logo 的三格之间有缝、错位 | 同上 | 同上 |
| 上下两行的色块粘在一起或互相重叠 | 同上 | 同上 |

## 重新生成字体

需要 [uv](https://docs.astral.sh/uv/)（或自行安装 Python 的 `fonttools` 和 `skia-pathops`）。先找到终端主字体的文件，Ghostty 可以这样查主字体的名字：

```sh
ghostty +show-config | grep '^font-family'
```

然后把 `--base` 指向那个字体的常规字重文件：

```sh
uv run --with fonttools --with skia-pathops python3 font/build_font.py --base ~/Library/Fonts/主字体-Regular.ttf
sh tools/install.sh
```

最后请用户重启终端。

## 不用自带字体

脚本检测不到字体时会自动改用标准字符：色块是整行高的，文字有深色底；时间线的线身是半行高，只有端点那一格是全高的，精度不变；分段只靠颜色交替，没有缺口；徽章不显示；模型图标是 `✳`（Claude）或 `✦`（Gemini），其他图标用 Nerd Font 里的符号。

字体已经装了但终端用不了时，可以用环境变量强制：在状态栏命令前面加上 `MOKER_HUD_FONT=0`。反过来，`MOKER_HUD_FONT=1` 强制使用自带字体。

## 卸载

- 把 Claude Code / agy 设置里的 `statusLine` 改回原来的值或删掉。
- 删除两个链接：`~/.claude/moker-claude-hud.mjs` 和 `~/.gemini/antigravity-cli/moker-agy-hud.mjs`。
- 删除字体 `MokerHud.ttf`，去掉终端配置里的 `font-codepoint-map` 那一行。

## 目录

| 路径 | 内容 |
|---|---|
| `claude/moker-claude-hud.mjs` | Claude Code 的状态栏脚本 |
| `agy/moker-agy-hud.mjs` | agy 的状态栏脚本 |
| `lib/core.mjs` | 共用核心模块：整套排版、各种色块和条的画法、模型名、git 和分支关系、会话记录统计 |
| `font/MokerHud.ttf` | 字体成品（56 个自定义字符，U+E110–U+E148：时间线、徽章、Claude 和 Gemini 的 logo、矮色块和图标块） |
| `font/build_font.py` | 字体生成脚本 |
| `font/letters.json` | 徽章字母和图标的轮廓（取自 Maple Mono NF CN ExtraBold） |
| `font/claude-logo.svg`、`font/gemini-logo.svg` | Claude 和 Gemini logo 的轮廓（取自 Simple Icons） |
| `font/extract_letters.py` | 从开源字体里提取字母和图标轮廓的脚本 |
| `font/OFL.txt` | 字体部分的许可证 |
| `tools/install.sh` | 安装字体并链接两份脚本 |
| `tools/demo.mjs` | 在终端里检查状态栏的实际显示 |
| `tools/make_demo_gif.py` | 生成 README 里的动图 |
| `tests/` | 自动测试：`node --test tests/`；有意改了外观后用 `UPDATE_SNAPSHOTS=1 node --test tests/` 更新快照 |
| `docs/index.html` | 在线演示页面 |
| `docs/demo.gif` | README 里的动图 |

## 许可证

- 代码：[MIT](LICENSE)。
- 字体（`font/MokerHud.ttf` 和 `font/letters.json`）：[SIL Open Font License 1.1](font/OFL.txt)。徽章里的字母和图标块里的图标，轮廓取自 [Maple Mono](https://github.com/subframe7536/maple-font) 的 NF 版本（其中几个图标来自它自带的 Nerd Fonts 符号），它按 OFL 1.1 授权，由它派生的字体必须沿用同一许可证。
- Claude 和 Gemini logo 的轮廓取自 [Simple Icons](https://simpleicons.org)（CC0）。logo 本身分别是 Anthropic 和 Google 的商标，这里只用来标示当前模型属于哪一家；本项目和这两家公司没有关联。
