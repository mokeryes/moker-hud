#!/bin/sh
# 安装 moker-hud：安装字体，并把两份状态栏脚本链接到各自工具的配置目录。
# 已存在的同名普通文件会先改名为 .bak，不会被删除。
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)

case "$(uname -s)" in
  Darwin) FONT_DIR="$HOME/Library/Fonts" ;;
  *)      FONT_DIR="$HOME/.local/share/fonts" ;;
esac
mkdir -p "$FONT_DIR"
cp "$ROOT/font/MokerHud.ttf" "$FONT_DIR/MokerHud.ttf"
command -v fc-cache >/dev/null 2>&1 && fc-cache -f "$FONT_DIR" >/dev/null 2>&1 || true
echo "字体已安装：$FONT_DIR/MokerHud.ttf"

link() { # link <源文件> <目标路径>
  [ -d "$(dirname "$2")" ] || { echo "跳过（目录不存在）：$2"; return; }
  if [ -e "$2" ] && [ ! -L "$2" ]; then mv "$2" "$2.bak"; fi
  ln -sfn "$1" "$2"
  echo "已链接：$2 -> $1"
}
link "$ROOT/claude/moker-claude-hud.mjs" "$HOME/.claude/moker-claude-hud.mjs"
link "$ROOT/agy/moker-agy-hud.mjs" "$HOME/.gemini/antigravity-cli/moker-agy-hud.mjs"

cat <<'TIP'

还需要手动做两件事，详见 README 的"安装"一节：
  1. 让终端把 U+E100–U+E11F 这段字符交给 Moker HUD 字体显示，然后重启终端。
  2. 在 Claude Code / agy 的设置里把状态栏命令指向上面链接好的脚本。
TIP
