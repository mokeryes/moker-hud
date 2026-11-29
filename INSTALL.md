# moker-hud 安装说明

这份文档写给负责安装的 agent（人照着做也可以）。项目介绍和效果演示见 [README](README.md)。

## 给 agent 的约定

- **改用户的配置前先说明。** 安装会改动终端配置和 Claude Code / agy 的设置文件。改之前告诉用户要改哪个文件、改成什么；文件里已有的其他内容原样保留。
- **已有的状态栏设置先留底。** 如果用户已经配置了 `statusLine`，把原来的值告诉用户，方便以后换回去。
- **你看不到终端画面。** 字体是否生效、条是否对齐，只有用户能看到。装完后请用户运行演示脚本并描述或截图，不要自己判断"显示正常"。
- **重启终端只能由用户来做。** 字体和终端配置都要重启终端后才生效。

## 这是什么

Claude Code 和 Antigravity CLI（agy）的两行状态栏：

```
✳ Fable 5.2·M │  hud-dev │ [CTX]上下文 │ [5H]5H 用量 │ [7D]7D 用量
 项目名 │ ⧉ worktree │ ⎇ 分支● ↑2         │     5H 时间 │     7D 时间
━━▪ $1.23 · 266K tok · 62 t/s ▪━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

- 每格 8 小段：数值每变化 1%，条的长度至少变化 1/8 格。上下文条 13 格，5H 条 15 格，7D 条 14 格。
- 用量条占满一整行的高度，带等高的深色背景；重置时间是下一行最上面 1/8 行高的细线。
- 时间细线出现在用量条正下方就是超速；两者之间有空隙就是还有余量。
- 超速时这根条的徽章变成红色，第三行横线的右侧显示按目前的平均速度多久用完（只有 Claude Code 版有）。窗口刚开始的 5% 时间里不判定。
- 时间细线按自然单位分段：5H 分 5 段（每段 1 小时），7D 分 7 段（每段 1 天）。相邻两段颜色交替，中间留一道缺口，数剩下几段就是还剩几小时或几天。
- 每根条左端有一个竖排的小徽章，标明 CTX（上下文）、5H、7D。
- 上下文条前面有一个带 TMP 徽章的小方块，用颜色表示提示缓存的热度（只有 Claude Code 版有）：刚回复完是鲜艳的暖橙，随时间变淡；最后 5 分钟变成亮黄；失效后变灰。缓存有效时下一条消息按一成的价格读上下文，失效后要按全价重写。
- 其余信息：模型和思考强度、会话名、项目名、worktree、分支（改动标记、领先和落后的提交数）。
- 终端太窄放不下时会自动让步（只有 Claude Code 版）：先把会话名、分支名、worktree 名截短，再隐藏会话名和 worktree，然后依次收起 7D 条、缓存方块、5H 条，最后只剩模型名和上下文条。条的宽度不变。第三行横线里的数据也会从后往前逐项去掉。
- 第三行是一条占满终端宽度的横线（只有 Claude Code 版有），里面嵌着本次会话的三项数据：
  - 等额 API 花费：Claude Code 按官方标价估算的美元数，不是实际账单。
  - token 总消耗：输入 + 输出 + 缓存写入，不算缓存读取；子代理的用量一并计入。
  - 输出速度：最近一次回复的输出 token 数除以耗时（含等待首字的时间），只能看相对快慢。
  - 后两项是从会话记录文件里算出来的，全程在本机完成，不消耗 token。记录文件的格式官方没有承诺，读不懂时这两项不显示。
- 脚本会在系统临时目录的 `moker-hud` 文件夹里放几个小的状态文件（记录文件的读取进度、缓存 5 秒的 git 结果）。超过 7 天没更新的会自动删除，手动删掉也没关系。

## 适用范围

**只在 macOS + Ghostty + Maple Mono NF CN 字体这一种环境下实际验证过。** 安装前先确认用户的环境，其他情况按下面处理：

| 情况 | 处理 |
|---|---|
| 终端主字体不是 Maple Mono NF CN | 安装后[重新生成字体](#重新生成字体)。用量条用标准字符画，不受影响；时间细线和徽章用自带字体，尺寸要和主字体一致，否则细线粗细不匀、徽章和条不等高 |
| 终端不是 Ghostty | 需要终端支持"把指定的字符编号交给指定字体显示"。没有测试过其他终端；如果做不到，用[标准字符画法](#不用自带字体) |
| Linux | 安装脚本会把字体装到 `~/.local/share/fonts`，没有测试过 |
| 用户不想装字体 | 用[标准字符画法](#不用自带字体) |

还需要：Node.js 18 以上；支持 24 位真彩色的终端；一个 Nerd Font（项目名和会话名前的图标）。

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

因为是链接，而且 Claude Code 版的脚本还要引用仓库里的 `lib/core.mjs`，克隆下来的目录之后不能删除或移动。

### 2. 让终端使用自带字体

Ghostty：在 `~/.config/ghostty/config` 里加一行。

```
font-codepoint-map = U+E100-U+E11F=Moker HUD
```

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

它会用几组典型数值，把"自带字体"和"标准字符"两种画法各画一遍。请用户看"自带字体"那一组：

| 用户看到的 | 原因 | 处理 |
|---|---|---|
| 时间线和徽章是方框问号 | 终端没有找到字体 | 检查第 2 步的配置，确认终端已重启 |
| 时间线粗细不匀，或格子之间有缝 | 字体尺寸和终端主字体不一致 | [重新生成字体](#重新生成字体) |
| 徽章比用量条高或矮 | 同上 | 同上 |

## 重新生成字体

需要 [uv](https://docs.astral.sh/uv/)（或自行安装 Python 的 `fonttools`）。先找到终端主字体的文件，Ghostty 可以这样查主字体的名字：

```sh
ghostty +show-config | grep '^font-family'
```

然后把 `--base` 指向那个字体的常规字重文件：

```sh
uv run --with fonttools python3 font/build_font.py --base ~/Library/Fonts/主字体-Regular.ttf
sh tools/install.sh
```

最后请用户重启终端。

## 不用自带字体

脚本检测不到字体时会自动改用标准字符：时间线的线身是半行高，只有端点那一格是全高的，精度不变；分段只靠颜色交替，没有缺口；徽章不显示。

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
| `lib/core.mjs` | 共用模块：进度条、模型名、git、会话记录统计（Claude Code 版引用） |
| `font/MokerHud.ttf` | 字体成品（时间线和标签徽章用的 12 个自定义字符，U+E110–U+E11B） |
| `font/build_font.py` | 字体生成脚本 |
| `font/letters.json` | 徽章字母的轮廓（取自 Maple Mono ExtraBold） |
| `font/extract_letters.py` | 从开源字体里提取字母轮廓的脚本 |
| `font/OFL.txt` | 字体部分的许可证 |
| `tools/install.sh` | 安装字体并链接两份脚本 |
| `tools/demo.mjs` | 在终端里检查进度条的实际显示 |
| `tools/make_demo_gif.py` | 生成 README 里的动图 |
| `tests/` | 自动测试：`node --test tests/`；有意改了外观后用 `UPDATE_SNAPSHOTS=1 node --test tests/` 更新快照 |
| `docs/index.html` | 在线演示页面 |
| `docs/demo.gif` | README 里的动图 |

## 许可证

- 代码：[MIT](LICENSE)。
- 字体（`font/MokerHud.ttf` 和 `font/letters.json`）：[SIL Open Font License 1.1](font/OFL.txt)。徽章里的字母轮廓取自 [Maple Mono](https://github.com/subframe7536/maple-font)，它按 OFL 1.1 授权，由它派生的字体必须沿用同一许可证。
