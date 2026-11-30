#!/bin/sh
# 安装 moker-hud：安装字体，并把两份状态栏脚本接到各自工具的配置目录。实际的工作在 tools/setup.mjs 里。
exec node "$(cd "$(dirname "$0")" && pwd)/setup.mjs" install
