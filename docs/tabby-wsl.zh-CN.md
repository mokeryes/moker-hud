# 在 Tabby 加 WSL 里配置

[English](tabby-wsl.md) · 简体中文

harness 跑在 WSL 里，画字的是 Windows 上的 Tabby，所以字体要装在 Windows 这边。在 Tabby 1.0.238 上走通过。

1. **接好脚本。** 在 WSL 里进到 moker-hud 目录，运行 `node tools/setup.mjs install`。

2. **在 Windows 上安装字体。** 按 Tabby 的主字体，在 [README 的字体表](../README.zh-CN.md#字体)里找到对应的 moker-hud 字体，文件在 `font/` 或 `font/prebuilt/` 下。把它复制到 Windows，双击，点“安装”：

   ```sh
   cp font/prebuilt/MokerHud-FiraCode.ttf /mnt/c/Users/你的用户名/Downloads/
   ```

3. **设置 Tabby。** 设置 → 配置文件，在 `terminal:` 下面加上（字体名换成你装的那一份）：

   ```yaml
   terminal:
     fallbackFont: Moker HUD Fira Code
     environment:
       MOKER_HUD_FONT: '1'
       WSLENV: MOKER_HUD_FONT/u
   ```

   `MOKER_HUD_FONT=1` 告诉状态栏用自带字体，`WSLENV` 把它传进 WSL。已经有 `WSLENV` 的话，用冒号接在后面。

4. **完全退出 Tabby 再打开。** 想确认对齐，在里面运行 `node tools/setup.mjs check`。

Tabby 算字符格时不计字体的行间距。Monaco、Iosevka、Monaspace 的行间距不是 0，它们的预制字体在 Tabby 里会偏高一点；其余字体不受影响。
