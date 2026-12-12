#!/usr/bin/env python3
"""生成 README 里的动图：用无界面 Chrome 逐帧截取演示页面，再拼成 GIF。每个版本一张：
docs/demo-codex.gif（Codex CLI）、docs/demo.gif（Claude Code）、docs/demo-agy.gif（Antigravity CLI）、docs/demo-omp.gif（omp，ChatGPT 订阅）、docs/demo-omp-grok.gif（omp，Grok 订阅）。

用法：
    uv run --with pillow python3 tools/make_demo_gif.py [claude] [codex] [agy] [omp] [grok]     不写就全部生成

演示的是一个额度窗口：先慢后快，中途用得很猛（徽章随之变红），再慢下来，最后窗口重置。
Claude Code 和 agy 版演示的是 5 小时窗口；Codex 和 omp 版以周额度为例，演示的是 7 天窗口。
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
WIDTH, HEIGHT, SCALE = 960, 640, 1.5  # 截得高一些，拼图前把下面的空白裁掉
OUT = {"codex": "demo-codex.gif", "claude": "demo.gif", "agy": "demo-agy.gif", "omp": "demo-omp.gif", "grok": "demo-omp-grok.gif"}
WEEKLY = ("codex", "omp", "grok")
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


def scene(t, harness):
    """t：窗口已经过去的比例，0..1"""
    u = piecewise(t, USAGE)
    if harness == "codex":
        # 第二天用到 64%，随后放缓，让时间线逐渐追上用量。
        u = piecewise(t, [(0, 0), (0.12, 5), (2 / 7, 64), (0.8, 74), (1, 88)])
    ctx = 18 + (u * 3.2) % 70
    if harness in WEEKLY:  # 只有周额度：这一根条走完整个窗口
        return dict(ctx=ctx, u7=u, r7=100 * (1 - t), recent=recent_speed(t))
    cache = 62 * (1 - (t * 3) % 1) - 2  # 提示缓存：一个窗口里从回满到失效走三轮
    return dict(ctx=ctx, u5=u, r5=100 * (1 - t), u7=30 + u * 0.12, r7=60 - 3 * t, cache=cache, recent=recent_speed(t))


def shoot(job):
    index, values, tmp, harness = job
    out = Path(tmp) / f"f{index:03d}.png"
    query = "&".join(f"{k}={v:.2f}" for k, v in values.items())
    subprocess.run([
        CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
        f"--user-data-dir={tmp}/profile{index}", f"--force-device-scale-factor={SCALE}",
        f"--window-size={WIDTH},{HEIGHT}", f"--screenshot={out}", f"{PAGE}?shot=1&lang=en&harness={harness}&{query}",
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return out


def content_height(frame):
    """内容的下边缘：从下往上找到第一行和页面背景不一样的地方，再留一点边"""
    w, h = frame.size
    bg = frame.getpixel((2, h - 2))
    px = frame.load()
    for y in range(h - 1, -1, -1):
        if any(px[x, y] != bg for x in range(0, w, 4)):
            return min(h, y + 1 + round(14 * SCALE))
    return h


def build(harness):
    reset = dict(u7=0, r7=100, recent=0) if harness in WEEKLY else dict(u5=0, r5=100, cache=60, recent=0)
    values = [scene(i / (FRAMES - 1), harness) for i in range(FRAMES)]
    durations = [FRAME_MS] * FRAMES
    durations[-1] = 1400                                   # 窗口结束前停一下
    values.append(dict(values[-1], **reset))               # 窗口重置
    durations.append(1200)
    with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(6) as pool:
        files = list(pool.map(shoot, [(i, v, tmp, harness) for i, v in enumerate(values)]))
        frames = [Image.open(f).convert("RGB") for f in files]
        height = max(content_height(f) for f in frames)
        frames = [f.crop((0, 0, f.size[0], height)) for f in frames]
        # 所有帧共用一张调色板，避免逐帧抖动
        palette = frames[len(frames) // 2].quantize(colors=255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    out = ROOT / "docs" / OUT[harness]
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=durations, loop=0, optimize=False, disposal=1)
    print(f"已生成 {out}：{len(frames)} 帧，{frames[0].size}，{out.stat().st_size / 1024:.0f} KB")


def main():
    if not Path(CHROME).exists():
        sys.exit("需要 Google Chrome")
    names = sys.argv[1:] or list(OUT)
    for name in names:
        if name not in OUT:
            sys.exit(f"不认识的版本：{name}（可选 {' '.join(OUT)}）")
        build(name)


if __name__ == "__main__":
    main()
