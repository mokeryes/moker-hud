# Setting up Tabby with WSL

English · [简体中文](tabby-wsl.zh-CN.md)

The harness runs in WSL and Tabby on Windows draws the text, so the font goes on the Windows side. Worked through on Tabby 1.0.238.

1. **Connect the scripts.** In WSL, in the moker-hud directory, run `node tools/setup.mjs install`.

2. **Install the font on Windows.** Look up Tabby's main font in the [font table of the README](../README.md#fonts) to find the matching moker-hud font; its file is under `font/` or `font/prebuilt/`. Copy it to Windows, double-click it and choose Install:

   ```sh
   cp font/prebuilt/MokerHud-FiraCode.ttf /mnt/c/Users/YOUR_NAME/Downloads/
   ```

3. **Set up Tabby.** Settings → Config file, and under `terminal:` add (with the name of the font you installed):

   ```yaml
   terminal:
     fallbackFont: Moker HUD Fira Code
     environment:
       MOKER_HUD_FONT: '1'
       WSLENV: MOKER_HUD_FONT/u
   ```

   `MOKER_HUD_FONT=1` tells the status line to use the bundled font, and `WSLENV` passes it into WSL. If you already have a `WSLENV`, append to it with a colon.

4. **Quit Tabby completely and open it again.** To check the alignment, run `node tools/setup.mjs check` in it.

Tabby leaves a font's line gap out of the character cell. Monaco, Iosevka and Monaspace have a line gap, so their prebuilt fonts sit a little too tall in Tabby; other fonts are not affected.
