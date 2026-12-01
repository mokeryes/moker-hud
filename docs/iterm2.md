# Setting up iTerm2

English · [简体中文](iterm2.zh-CN.md)

iTerm2 is told in its settings window which font to use for moker-hud's characters, so this part is done by hand. It takes a minute. Do it again whenever you change iTerm2's main font.

## Steps

1. **Choose the main font.** In iTerm2: Settings → Profiles → Text → Font. Skip this if you are keeping the font you have.

2. **Install the matching moker-hud font.** In an iTerm2 window, in the moker-hud directory, run

   ```sh
   node tools/setup.mjs auto
   ```

   It measures the main font and installs the moker-hud font made for it. The output names that font under `done`, for example `Moker HUD Ubuntu Mono`. Remember the name; you need it in the next step. (If you asked an agent to install moker-hud, it ran this for you and tells you the name.)

3. **Tell iTerm2 to use it.** Settings → Profiles → Text:
   - Tick **Use a different font for non-ASCII text**.
   - Click **Manage Special Exceptions…** and add an entry (the **+** button):
     - **Use code points** `U+e100` **to** `U+e15f`
     - **Font:** the name from step 2
   - Confirm with **OK**.

   ![The special exception dialog in iTerm2: code points U+e100 to U+e15f, font Moker HUD Ubuntu Mono](iterm2-special-exception.png)

4. **Done.** Open a new iTerm2 window. To make sure everything lines up, run `node tools/setup.mjs check` there and compare what you see with the description under each group.

## Notes

- Ticking "Use a different font for non-ASCII text" also shows a second font setting, used for all other non-ASCII characters such as Chinese text. Set it to the same font as the main font if you do not want those to change.
- The settings belong to one profile. If you use several profiles, repeat step 3 in each. `auto` reads the main font of the default profile.
- After changing the main font, start again at step 2 and replace the font in the existing exception. An exception that still names the old moker-hud font makes badges a little taller or shorter than the bars.
- If the characters show up as boxes or question marks, the exception is missing or names a font that is not installed. Check the range and the font name in step 3.
