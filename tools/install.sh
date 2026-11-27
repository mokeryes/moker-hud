#!/bin/sh
# 安装 moker-hud：字体装进 ~/Library/Fonts，两份状态栏脚本链接到各自工具的配置目录。
# 已存在的同名普通文件会先改名为 .bak，不会被删除。
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)

mkdir -p "$HOME/Library/Fonts"
cp "$ROOT/font/MokerHud.ttf" "$HOME/Library/Fonts/MokerHud.ttf"
echo "字体已安装：$HOME/Library/Fonts/MokerHud.ttf"

link() { # link <源文件> <目标路径>
  [ -d "$(dirname "$2")" ] || { echo "跳过（目录不存在）：$2"; return; }
  if [ -e "$2" ] && [ ! -L "$2" ]; then mv "$2" "$2.bak"; fi
  ln -sfn "$1" "$2"
  echo "已链接：$2 -> $1"
}
link "$ROOT/claude/moker-claude-hud.mjs" "$HOME/.claude/moker-claude-hud.mjs"
link "$ROOT/agy/moker-agy-hud.mjs" "$HOME/.gemini/antigravity-cli/moker-agy-hud.mjs"

cat <<'TIP'

还需要手动做的：
  1. Ghostty 配置里加一行（让这 32 个码位固定用 Moker HUD 字体）：
       font-codepoint-map = U+E100-U+E11F=Moker HUD
     然后重启 Ghostty。
  2. Claude Code 的 ~/.claude/settings.json 里 statusLine.command 指向：
       "/opt/homebrew/bin/node" "$HOME/.claude/moker-claude-hud.mjs"
  3. agy 的 ~/.gemini/antigravity-cli/settings.json 里 statusLine.command 指向 moker-agy-hud.mjs。
TIP
