#!/usr/bin/env python3
"""生成 README 里的动图 docs/demo.gif：用无界面 Chrome 逐帧截取演示页面，再拼成 GIF。

用法：
    uv run --with pillow python3 tools/make_demo_gif.py

演示的是一个 5 小时窗口：先慢后快，中途用得很猛（5H 的徽章随之变红），再慢下来，最后窗口重置。
"""
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "docs" / "index.html").as_uri()
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
WIDTH, HEIGHT, SCALE = 960, 318, 1.5
FRAMES, FRAME_MS = 80, 110


def piecewise(t, points):
    for (t0, v0), (t1, v1) in zip(points, points[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return points[-1][1]


USAGE = [(0, 0), (0.25, 10), (0.55, 66), (0.8, 75), (1, 88)]  # (时间比例, 5H 已用百分比)


def recent_speed(t):
    """这一刻的消耗速度：每过 1% 的时间用掉百分之几。转速表徽章的颜色由它决定。"""
    for (t0, v0), (t1, v1) in zip(USAGE, USAGE[1:]):
        if t <= t1:
            return (v1 - v0) / ((t1 - t0) * 100)
    return 0


def scene(t):
    """t：窗口已经过去的比例，0..1"""
    u5 = piecewise(t, USAGE)
    cache = 62 * (1 - (t * 3) % 1) - 2  # 提示缓存：一个窗口里从回满到失效走三轮
    return dict(ctx=18 + (u5 * 3.2) % 70, u5=u5, r5=100 * (1 - t), u7=30 + u5 * 0.12, r7=60 - 3 * t, cache=cache, recent=recent_speed(t))


def shoot(job):
    index, values, tmp = job
    out = Path(tmp) / f"f{index:03d}.png"
    query = "&".join(f"{k}={v:.2f}" for k, v in values.items())
    subprocess.run([
        CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
        f"--user-data-dir={tmp}/profile{index}", f"--force-device-scale-factor={SCALE}",
        f"--window-size={WIDTH},{HEIGHT}", f"--screenshot={out}", f"{PAGE}?shot=1&lang=en&{query}",
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return out


def main():
    if not Path(CHROME).exists():
        sys.exit("需要 Google Chrome")
    values = [scene(i / (FRAMES - 1)) for i in range(FRAMES)]
    durations = [FRAME_MS] * FRAMES
    durations[-1] = 1400                                   # 窗口结束前停一下
    values.append(dict(values[-1], u5=0, r5=100, cache=60, recent=0))  # 窗口重置
    durations.append(1200)
    with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(6) as pool:
        files = list(pool.map(shoot, [(i, v, tmp) for i, v in enumerate(values)]))
        frames = [Image.open(f).convert("RGB") for f in files]
        # 所有帧共用一张调色板，避免逐帧抖动
        palette = frames[len(frames) // 2].quantize(colors=255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    out = ROOT / "docs" / "demo.gif"
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=durations, loop=0, optimize=False, disposal=1)
    print(f"已生成 {out}：{len(frames)} 帧，{frames[0].size}，{out.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
