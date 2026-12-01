# moker-hud 安装说明

[English](INSTALL.md) · 简体中文

这份文档写给负责安装的 agent（人照着做也可以）。项目介绍和效果演示见 [README](README.zh-CN.md)。

## 从这里开始

用户让你安装 moker-hud，或者在换了终端、换了字体之后让它重新对上。这两件事是同一套做法。

1. **先看是不是已经装过。** 看 `~/.claude/moker-claude-hud.mjs`（或 `~/.gemini/antigravity-cli/moker-agy-hud.mjs`）。macOS 和 Linux 上它是一个链接，Windows 上是一个只有一行、里面写着路径的文件。如果它指向某个 moker-hud 目录，进到那个目录运行 `git pull`。如果没有，把项目克隆到一个可以长期放着的位置（状态栏之后一直要用这个目录）：

   ```sh
   git clone https://github.com/mokeryes/moker-hud.git
   ```

2. **在那个目录里运行一条命令：**

   ```sh
   node tools/setup.mjs auto
   ```

   它会认出终端和终端的字体，需要的话生成一份合适的字体并安装；终端的配置是普通文本文件时，把那一行加进去；再把 Claude Code 和 Antigravity CLI 的状态栏命令设好。它改的每个文件都会先备份成 `原文件名.moker-hud.bak`。

3. **读它输出的 JSON，照着办：**
   - `done` 和 `backups`：告诉用户改了什么、备份在哪。
   - `userMustDo`：只有用户能做的事，比如重启终端、在设置窗口里点的设置、自检。转告用户。
   - `askUser`：需要用户拿主意的问题。合在一条消息里问。
   - `warnings`：告诉用户。

4. **自检。** 重启之后，用户在那个终端里运行 `node tools/setup.mjs check`，回答它最后的一个问题。回答“否”的话，按[下面的第 5 步](#5-请用户做自检)处理。

通常到这里就结束了。这份文档后面的内容，是解释 `auto` 做了什么，以及它做不完时该怎么办。

## 给 agent 的约定

- **用户说了“安装”，就是同意修改安装所需的那几处**：字体目录、终端的配置、Claude Code 和 agy 的状态栏设置。不要每改一个文件问一次。直接改，留好备份，改完在一条消息里把改了什么、怎么恢复都说清楚。
- **只有一种情况例外：用户已经设置了别的状态栏。** `auto` 不会动它，而是在 `askUser` 里放一个问题。用户同意了才替换，并把原来的值告诉用户。
- **你看不到终端画面。** 字体是否生效、条是否对齐，只有用户能看到。不要自己判断“显示正常”，用自检来确认。
- **重启终端只能由用户来做。** 字体和终端配置都要重启终端后才生效。
- **尽量少打扰用户。** 要问的、要说的，尽量合并成最少的几条消息。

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

### omp 版

omp（oh-my-pi）没有状态栏命令，所以在它那里 moker-hud 是一个 omp 扩展（`omp/moker-omp-hud.mjs`）。`auto` 和 `install` 会把它接好：在 `~/.omp/agent/extensions/moker-hud.js` 写一个只有一行、指向这个扩展的文件；只做这一步用 `node tools/setup.mjs omp`（加 `--standard` 改用标准字符绘制）。下次启动 omp 时生效。

- 位置：扩展画在输入框下方。omp 自带的状态栏还在原处，扩展不能替换它。
- 只留 moker-hud 一处状态显示：安装器不改 omp 的设置。用户想要的话，把下面几行合并进 `~/.omp/agent/config.yml`，重启 omp。一个段都没有时，omp 的状态栏不占行（在 omp 19.4.0 上确认过）；`preset: minimal` 只是让它变短。有子代理或后台任务在跑时，omp 会自己加上徽章，这段时间里那一行会重新出现。

  ```yaml
  statusLine:
    preset: custom
    leftSegments: []
    rightSegments: []
    showHookStatus: false
  ```
- 输入框：扩展注册了一个叫“Moker HUD”的输入框样式并切换过去：一圈圆角边框，颜色和模型图标一致（GPT 是绿色，Grok 是白色），左边和下面的状态栏对齐，里面不带 omp 的状态栏。输入框里的光标是终端自己的光标，扩展把它的颜色设成一样的（OSC 12），omp 退出时还给终端（OSC 112）。它不改用户设置里保存的样式。想保留自己的样式和光标颜色，用 `MOKER_HUD_COMPOSER=0` 启动 omp；这时仍然可以在 Appearance → Composer Shape 里选它。更新之后第一次启动，可能还会先画一次 omp 自带的边框。
- 5H / 7D 额度：取自 omp 对当前模型所在服务商的用量报告，所以只有会报告这两个窗口的订阅登录才有。ChatGPT 订阅只报告周额度，所以只显示 7D 这一根。Grok 订阅（SuperGrok、X Premium）报告的是每周的额度，也画成 7D 这一根；xAI 按月度配额计费的账号没有额度条。用 API key 时没有额度条。
- 提示缓存方块（`TMP`）：不显示。omp 没有把缓存的寿命和到期时间提供给扩展（在 omp 19.4.0 上确认过），而且用 ChatGPT 登录时缓存没有固定的寿命，没有可以倒计时的东西。
- 花费、token 和速度：花费和 token 总数是 omp 自己的会话统计；速度是最近一条回复的输出 token 数，除以从第一个 token 到结束的用时。
- 模型图标：装了自带字体时，GPT 模型显示 3 格宽的 OpenAI logo（`U+E149–U+E14B`），Grok 模型显示 Grok logo（`U+E14C–U+E14E`）；没装字体时分别是 `❂` 和 `◐`。

## 适用范围

自带字体里的字符要正好铺满终端的字符格才好看。这取决于终端、终端的主字体，以及有没有调过行距和字距。所以安装是针对用户环境的一次适配，不是一套固定的步骤。

| 终端 | 状态 |
|---|---|
| Ghostty（macOS） | 已验证 |
| iTerm2（macOS） | 已验证 |
| kitty、WezTerm、VS Code 终端、Windows Terminal | 未验证。下面的做法是按各终端的文档写的 |
| Alacritty、macOS 自带的终端 | 不能给某一段字符指定字体，用[标准字符画法](#不用自带字体) |

Linux 和 Windows 完全没有测试过。仓库里自带的字体是按 Maple Mono 做的；JetBrains Mono 的字符格碰巧和它一样，可以直接用。其他主字体需要重新生成，`tools/setup.mjs` 会代劳。

还需要：Node.js 18 以上；支持 24 位真彩色的终端。重新生成字体需要 [uv](https://docs.astral.sh/uv/)，或者装了 `fonttools` 和 `skia-pathops` 的 Python。不用自带字体的画法需要一个 Nerd Font（项目名、分支前的图标）。

## 手动的步骤

`node tools/setup.mjs auto` 一次做完下面的第 1 到第 4 步。只有在 `auto` 做不完、或者用户想一步步看的时候，才照下面逐步来。这个工具在 macOS、Linux、Windows 上都能运行。

### 1. 取得项目并探测环境

```sh
git clone https://github.com/mokeryes/moker-hud.git
cd moker-hud
node tools/setup.mjs probe
```

`probe` 输出一段 JSON，要看的字段：

| 字段 | 含义 |
|---|---|
| `terminal` | 当前是哪个终端，认不出来是 `null`。在 tmux 这类复用器里，外层的终端经常认不出来：问用户用的是哪个终端，再运行 `probe --terminal 名称`（名称：`ghostty iterm2 kitty wezterm alacritty vscode windows-terminal apple-terminal`）。`candidates` 是这台机器上找到的终端 |
| `font` | 终端配置的主字体、找到的字体文件、行距和字距的倍数。注意看 `font.note`：有些设置读不准 |
| `match` | 已安装的（或仓库自带的）Moker HUD 字体和这个字符格是否对得上 |
| `map` | 这个终端怎样把 `U+E100-U+E15F` 这段字符交给 Moker HUD：加一行配置（`how: "config"`）、在设置窗口里操作（`"gui"`），或者做不到（`"none"`） |
| `route` | 下一步走哪条路，见下表 |

### 2. 按 route 走

| `route` | 做法 |
|---|---|
| `ask-user-which-terminal` | 问用户，然后带上 `--terminal` 重新探测 |
| `bundled-font-as-is` | `node tools/setup.mjs install` |
| `rebuild-font` | `node tools/setup.mjs font`（探测时用了 `--terminal` 的话这里也带上）。它按终端现在的主字体和行距生成字体并安装 |
| `rebuild-font-needs-python` | 告诉用户生成合适的字体需要 uv（或 Python），问是否安装。不装就用标准字符画法 |
| `cannot-read-terminal-font` | 问用户主字体的名称或文件。有文件的话：`uv run --with fonttools --with skia-pathops python3 font/build_font.py --base 文件 --out /tmp/MokerHud.ttf`，把生成的文件覆盖到已安装的 `MokerHud.ttf`。用户也说不清的话，用标准字符画法 |
| `standard-characters` | `node tools/setup.mjs install` 接好脚本，然后按[不用自带字体](#不用自带字体)处理 |

`install` 把字体复制到用户的字体目录，并把两份状态栏脚本接到 `~/.claude/moker-claude-hud.mjs` 和 `~/.gemini/antigravity-cli/moker-agy-hud.mjs`。目标目录不存在就跳过；已有的同名普通文件会改名为 `.bak`。macOS 和 Linux 上是链接，Windows 上是只有一行的转接文件。两种情况下脚本都要引用仓库里的 `lib/core.mjs`，所以克隆下来的目录之后不能删除或移动。

### 3. 让终端使用自带字体

按 `probe` 输出的 `map` 来做，然后请用户按 `map.restart` 重启。

- **Ghostty**：在 `~/.config/ghostty/config` 里加一行 `font-codepoint-map = U+E100-U+E15F=Moker HUD`，然后完全退出并重开 Ghostty。（从旧版本升级：这个范围原来到 `U+E11F` 为止。）
- **iTerm2**：要在设置窗口里操作，只能由用户来做。设置 → 配置文件 → 文本 → 管理特殊例外：加一条，起始 `U+E100`，结束 `U+E15F`，字体选 Moker HUD。
- **kitty**（未验证）：在 `kitty.conf` 里加 `symbol_map U+E100-U+E15F Moker HUD`，重启 kitty。
- **WezTerm**（未验证）：`config.font = wezterm.font_with_fallback({ '主字体', 'Moker HUD' })`。
- **VS Code 终端**（未验证）：`"terminal.integrated.fontFamily": "'主字体', 'Moker HUD'"`。
- **Windows Terminal**（未验证）：`"font": { "face": "主字体, Moker HUD" }`。

标着“未验证”的终端，改配置之前要先告诉用户这一点，效果以第 5 步的自检为准。

### 4. 设置状态栏命令

Claude Code：在 `~/.claude/settings.json` 里设置 `statusLine`，其他字段保持不变。Windows 上路径用 `%USERPROFILE%` 写。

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

### 5. 请用户做自检

终端重启之后，请用户**在那个终端里**运行下面的命令，并逐组告诉你看到的和每组下面的描述是否一致：

```sh
node tools/setup.mjs check
```

| 用户的反馈 | 原因 | 处理 |
|---|---|---|
| 方框或问号 | 终端没有把这段字符交给 Moker HUD | 检查第 3 步，确认终端真的重启过 |
| 格子之间有缝、图标的两半错开、时间线粗细不匀、上下两行重叠 | 字体和终端的字符格对不上 | `node tools/setup.mjs font`，重启，再自检。如果 `probe` 的 `font.note` 提到按像素调的行距，请用户改成百分比或者去掉 |
| 两轮之后还不对 | 这个终端对回退字体有自己的缩放或定位方式 | 改用[标准字符画法](#不用自带字体)，并告诉用户原因 |

用户想在正式使用前看看整条状态栏的话，`node tools/demo.mjs` 会用几组典型数值把两种画法各画一遍（画的是 Claude Code 版）。

如果是标着“未验证”的终端，请用户把结果（成功或失败都要）反馈到 https://github.com/mokeryes/moker-hud/issues ，写上终端和版本、主字体，以及 `probe` 的输出。上面那张表就是这样变长的。

## 用户换了终端字体之后

字号没有影响。换了字体家族、行距或字距就有影响：字符格变了，自带字体就对不上了。重新运行

```sh
node tools/setup.mjs auto
```

（它会重新生成字体；换的是终端的话，也会把新终端配置好），然后重启终端，再做一遍自检。随时可以用 `node tools/setup.mjs probe` 看已安装的字体还对不对得上（`match`）。

## 手动重新生成字体

`tools/setup.mjs font` 是对生成脚本的一层包装。自己调用的话，把 `--base` 指向终端主字体的常规字重文件；`--scale-height` 和 `--scale-width` 是终端的行距和字距倍数（没调过是 1）：

```sh
uv run --with fonttools --with skia-pathops python3 font/build_font.py --base ~/Library/Fonts/主字体-Regular.ttf --out /tmp/MokerHud.ttf
```

不带 `--out` 会覆盖仓库里的 `font/MokerHud.ttf`，那是按 Maple Mono 做的默认版本。

## 不用自带字体

脚本检测不到字体时会自动改用标准字符：色块是整行高的，文字有深色底；时间线的线身是半行高，只有端点那一格是全高的，精度不变；分段只靠颜色交替，没有缺口；徽章不显示；模型图标是 `✳`（Claude）或 `✦`（Gemini），其他图标用 Nerd Font 里的符号。

字体已经装了但终端用不了时，可以用环境变量强制：在状态栏命令前面加上 `MOKER_HUD_FONT=0`。反过来，`MOKER_HUD_FONT=1` 强制使用自带字体。

## 卸载

- 把 Claude Code / agy 设置里的 `statusLine` 改回原来的值或删掉。
- 删除两个链接：`~/.claude/moker-claude-hud.mjs` 和 `~/.gemini/antigravity-cli/moker-agy-hud.mjs`。
- omp：删除 `~/.omp/agent/extensions/moker-hud.js`。
- 删除字体 `MokerHud.ttf`，去掉终端配置里的 `font-codepoint-map` 那一行。
- `auto` 改过的文件旁边都有一份第一次改动前的备份，名字是 `原文件名.moker-hud.bak`。

## 目录

| 路径 | 内容 |
|---|---|
| `claude/moker-claude-hud.mjs` | Claude Code 的状态栏脚本 |
| `agy/moker-agy-hud.mjs` | agy 的状态栏脚本 |
| `omp/moker-omp-hud.mjs` | omp（oh-my-pi）的扩展 |
| `lib/core.mjs` | 共用核心模块：整套排版、各种色块和条的画法、模型名、git 和分支关系、会话记录统计 |
| `font/MokerHud.ttf` | 字体成品（62 个自定义字符，U+E110–U+E14E：时间线、徽章、Claude、Gemini、OpenAI 和 Grok 的 logo、矮色块和图标块） |
| `font/build_font.py` | 字体生成脚本 |
| `font/letters.json` | 徽章字母和图标的轮廓（取自 Maple Mono NF CN ExtraBold） |
| `font/claude-logo.svg`、`font/gemini-logo.svg`、`font/openai-logo.svg`、`font/grok-logo.svg` | Claude、Gemini、OpenAI 和 Grok logo 的轮廓（前三个取自 Simple Icons，Grok 取自 LobeHub Icons） |
| `font/extract_letters.py` | 从开源字体里提取字母和图标轮廓的脚本 |
| `font/OFL.txt` | 字体部分的许可证 |
| `tools/setup.mjs` | 安装与适配工具：`probe`、`install`、`font`、`check` |
| `tools/install.sh` | 等同于 `node tools/setup.mjs install` |
| `tools/demo.mjs` | 在终端里检查状态栏的实际显示 |
| `tools/make_demo_gif.py` | 生成 README 里的动图 |
| `tests/` | 自动测试：`node --test tests/`；有意改了外观后用 `UPDATE_SNAPSHOTS=1 node --test tests/` 更新快照 |
| `docs/index.html` | 在线演示页面 |
| `docs/demo.gif` | README 里的动图 |

## 许可证

- 代码：[MIT](LICENSE)。
- 字体（`font/MokerHud.ttf` 和 `font/letters.json`）：[SIL Open Font License 1.1](font/OFL.txt)。徽章里的字母和图标块里的图标，轮廓取自 [Maple Mono](https://github.com/subframe7536/maple-font) 的 NF 版本（其中几个图标来自它自带的 Nerd Fonts 符号），它按 OFL 1.1 授权，由它派生的字体必须沿用同一许可证。
- Claude、Gemini 和 OpenAI logo 的轮廓取自 [Simple Icons](https://simpleicons.org)（CC0；OpenAI 的取自第 13 版）；Grok logo 的轮廓取自 [LobeHub Icons](https://github.com/lobehub/lobe-icons)（MIT）。logo 本身分别是 Anthropic、Google、OpenAI 和 xAI 的商标，这里只用来标示当前模型属于哪一家；本项目和这几家公司没有关联。
