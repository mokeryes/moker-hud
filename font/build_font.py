#!/usr/bin/env python3
"""生成 Moker HUD 字体：状态栏用的 68 个自定义字符。

用法（开发时用；用户安装时不需要运行它，仓库里带着生成好的字体）：
    uv run --with fonttools --with skia-pathops python3 font/build_font.py --all          按 font/metrics.json 生成全部预制字体
    uv run --with fonttools --with skia-pathops python3 font/build_font.py --base 主字体.ttf --print-metrics   读出一个字体的度量，用来往表里加
    uv run --with fonttools --with skia-pathops python3 font/build_font.py --base 主字体.ttf --out 输出.ttf     给表里没有的字体单独生成一份

字符表（一个字符格横向 8 等分、纵向 8 等分）：
    U+E110        时间线线身：上 1/8 高，整格宽
    U+E111–E117   时间线端点：上 1/8 高，右起 n/8 宽（n = 1..7）
    U+E118–E11B   标签徽章 CTX / 5H / 7D / TMP：整格高的实心色块，字母竖排、镂空
    U+E11C–E11E   Claude logo：切成左、中、右三片，连着写就是横跨 3 格的完整 logo
    U+E120–E145   “矮”字形：比字符格上下各矮 1/12，相邻两行的色块之间因此有一条缝，不会粘在一起
        +0          整格宽的色块（用量条的条身和背景、缓存方块）
        +1..+7      左起 n/8 宽的色块（用量条的末端）
        +8..+11     标签徽章 CTX / 5H / 7D / TMP
        +12..+32    图标块，每个 3 格宽、图标镂空：花费 token 速度 文件夹 分支 会话 worktree
        +33..+37    5 格宽的图标块，分支和 worktree 两个图标并排
    U+E146–E148   Gemini logo：和 Claude logo 一样大、一样切成三片（agy 版的模型图标）
    U+E149–E14B   OpenAI logo：同上（omp 版用 GPT 模型时的模型图标）
    U+E14C–E14E   Grok logo：同上（omp 版用 Grok 模型时的模型图标）
    U+E14F–E151   奶龙：彩蛋，可以用它换掉 Gemini logo（node tools/setup.mjs logo gemini nailong），默认不用
    U+E152–E154   MiniMax logo：同上（omp 版用 MiniMax 模型时的模型图标）
    U+E155–E157   DeepSeek logo：同上（omp 版用 DeepSeek 模型时的模型图标）

Claude、Gemini、OpenAI、MiniMax logo 的轮廓分别来自 font/claude-logo.svg、font/gemini-logo.svg、font/openai-logo.svg、font/minimax-logo.svg（都取自 Simple Icons，CC0）；
Grok、DeepSeek logo 的轮廓分别来自 font/grok-logo.svg、font/deepseek-logo.svg（都取自 LobeHub Icons，MIT）。奶龙的轮廓（font/nailong-logo.svg）是照 Google Antigravity 标志里的那个形象描的。logo 本身分别是 Anthropic、Google、OpenAI、xAI、MiniMax 和 DeepSeek 的商标。

徽章里的字母和图标块里的图标，轮廓都来自 font/letters.json（取自 Maple Mono ExtraBold，OFL 1.1，见 extract_letters.py），
所以生成的字体按 OFL 1.1 授权，见 font/OFL.txt。

字符要正好铺满终端的字符格，所以字体的度量（字宽、上伸、下伸）必须和终端主字体一致。
默认值取自 Maple Mono NF CN；换了主字体就用 --base 指向新字体重新生成。
"""
import argparse
import json
import re
from pathlib import Path

import pathops
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.svgLib.path import parse_path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.pens.roundingPen import RoundingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

# Maple Mono NF CN 的度量
DEFAULT = dict(upm=1000, ascent=1020, descent=-300, line_gap=0, advance=600, x_height=550, cap_height=730)

TIME_BASE = 0xE110
BADGES = {0xE118: "CTX", 0xE119: "5H", 0xE11A: "7D", 0xE11B: "TMP"}

LOGO_BASE = 0xE11C
LOGO_SIZE = 2.0  # logo 的边长，以字符格的宽度为单位：横跨 3 格，左右各留半格
# 模型 logo：[起始码位, SVG 文件]。大小、位置、切法都一样，状态栏里可以互换
LOGOS = [(LOGO_BASE, "claude-logo.svg"), (0xE146, "gemini-logo.svg"), (0xE149, "openai-logo.svg"), (0xE14C, "grok-logo.svg"), (0xE14F, "nailong-logo.svg"), (0xE152, "minimax-logo.svg"), (0xE155, "deepseek-logo.svg")]
logo_path = lambda name: re.search(r' d="([^"]+)"', Path(__file__).with_name(name).read_text(encoding="utf8")).group(1)

SHORT_BASE = 0xE120
SHORT_INSET = 1 / 12  # “矮”字形上下各缩进字符格高度的多少
ICON_ORDER = ["cost", "tokens", "speed", "dir", "branch", "session", "worktree"]

LETTERS = json.loads(Path(__file__).with_name("letters.json").read_text(encoding="utf8"))


def read_metrics(path):
    f = TTFont(path, fontNumber=0)
    hhea, os2 = f["hhea"], f["OS/2"]
    return dict(
        upm=f["head"].unitsPerEm,
        ascent=hhea.ascent,
        descent=hhea.descent,
        line_gap=hhea.lineGap,
        advance=f["hmtx"][f.getBestCmap().get(0x20, "space")][0],
        x_height=getattr(os2, "sxHeight", 0) or 0,
        cap_height=getattr(os2, "sCapHeight", 0) or 0,
    )


def rect_glyph(x0, y0, x1, y1):
    pen = TTGlyphPen(None)
    if x1 > x0 and y1 > y0:
        pen.moveTo((x0, y0))
        pen.lineTo((x0, y1))
        pen.lineTo((x1, y1))
        pen.lineTo((x1, y0))
        pen.closePath()
    return pen.glyph()


def badge_glyph(text, adv, bottom, top):
    """整格高的实心色块（右侧留一点空，和后面的条隔开），字母竖排镂空。"""
    x0, x1 = 0, round(adv * 0.9)
    height = top - bottom
    pad_x, pad_y, gap = (x1 - x0) * 0.13, height * 0.065, height * 0.05
    n = len(text)
    slot_w = x1 - x0 - 2 * pad_x
    slot_h = (height - 2 * pad_y - (n - 1) * gap) / n

    pen = TTGlyphPen(None)
    # 色块：顺时针
    for i, pt in enumerate([(x0, round(bottom)), (x0, round(top)), (x1, round(top)), (x1, round(bottom))]):
        (pen.moveTo if i == 0 else pen.lineTo)(pt)
    pen.closePath()
    # 字母：各自拉伸到正好填满自己的一栏，轮廓方向反过来，从色块里挖掉
    for k, ch in enumerate(text):
        letter = LETTERS["letters"][ch]
        lx0, ly0, lx1, ly1 = letter["bounds"]
        sx, sy = slot_w / (lx1 - lx0), slot_h / (ly1 - ly0)
        slot_bottom = top - pad_y - k * (slot_h + gap) - slot_h
        transform = (sx, 0, 0, sy, x0 + pad_x - lx0 * sx, slot_bottom - ly0 * sy)
        out = TransformPen(RoundingPen(ReverseContourPen(pen)), transform)
        for op, pts in letter["path"]:
            getattr(out, op)(*[tuple(pt) for pt in pts])
    return pen.glyph(), x0


def logo_glyphs(path, adv, bottom, top):
    """logo 放在 3 格宽的区域正中，再按字符格切成 3 片。每片都严格在自己的格子之内（见 build 里关于出血的说明）。"""
    size = adv * LOGO_SIZE
    scale = size / 24  # SVG 的画布是 24x24，y 轴向下
    full = pathops.Path()
    parse_path(path, TransformPen(full.getPen(), (scale, 0, 0, -scale, adv * 1.5 - size / 2, (top + bottom) / 2 + size / 2)))
    out = []
    for i in range(3):
        cell = pathops.Path()
        pen = cell.getPen()
        for k, pt in enumerate([(i * adv, bottom), (i * adv, top), ((i + 1) * adv, top), ((i + 1) * adv, bottom)]):
            (pen.moveTo if k == 0 else pen.lineTo)(pt)
        pen.closePath()
        piece = pathops.op(full, cell, pathops.PathOp.INTERSECTION, fix_winding=True)
        tt = TTGlyphPen(None)
        piece.draw(Cu2QuPen(TransformPen(RoundingPen(tt), (1, 0, 0, 1, -i * adv, 0)), max_err=1.0, reverse_direction=True))
        out.append(tt.glyph())
    return out


def _rect_path(x0, y0, x1, y1):
    p = pathops.Path()
    pen = p.getPen()
    for k, pt in enumerate([(x0, y0), (x0, y1), (x1, y1), (x1, y0)]):
        (pen.moveTo if k == 0 else pen.lineTo)(pt)
    pen.closePath()
    return p


def icon_block(cells, icons, adv, bottom, top, cell_bottom, cell_top):
    """cells 格宽的矮色块，镂空出图标（icons 是 [(图标名, 中心的 x)]），再按字符格切成 cells 片。"""
    full = _rect_path(0, bottom, cells * adv, top)
    for key, cx in icons:
        icon = LETTERS["icons"][key]
        x0, y0, x1, y1 = icon["bounds"]
        # 图标最高占色块高度的 66%，最宽占 1.45 格
        s = min(1.0, 0.66 * (top - bottom) / (y1 - y0), 1.45 * adv / (x1 - x0))
        hole = pathops.Path()
        pen = TransformPen(hole.getPen(), (s, 0, 0, s, cx - s * (x0 + x1) / 2, (top + bottom) / 2 - s * (y0 + y1) / 2))
        for op, pts in icon["path"]:
            getattr(pen, op)(*[tuple(pt) for pt in pts])
        full = pathops.op(full, hole, pathops.PathOp.DIFFERENCE, fix_winding=True)
    out = []
    for i in range(cells):
        piece = pathops.op(full, _rect_path(i * adv, cell_bottom, (i + 1) * adv, cell_top), pathops.PathOp.INTERSECTION, fix_winding=True)
        tt = TTGlyphPen(None)
        piece.draw(Cu2QuPen(TransformPen(RoundingPen(tt), (1, 0, 0, 1, -i * adv, 0)), max_err=1.0, reverse_direction=True))
        out.append(tt.glyph())
    return out


def build(m, out, family="Moker HUD"):
    ps = family.replace(" ", "")  # PostScript 名里不能有空格
    adv = m["advance"]
    # 字符格：行间距上下平分
    bottom = m["descent"] - m["line_gap"] / 2
    top = m["ascent"] + m["line_gap"] / 2
    height = top - bottom
    split = round(top - height / 8)  # 细线的下边缘

    # 所有字符都严格画在字符格之内，不出血。
    # Ghostty 会把超出字符格的符号字符整体缩小到格内：线身一旦比格子宽就会被缩小，
    # 而端点字符没超出、不缩小，两者粗细就不一致了。
    bleed_x = bleed_y = 0

    glyphs = {".notdef": rect_glyph(0, 0, 0, 0), "space": rect_glyph(0, 0, 0, 0)}
    metrics = {".notdef": (adv, 0), "space": (adv, 0)}
    cmap = {0x20: "space"}

    def add(cp, x0, y0, x1, y1):
        name = f"uni{cp:04X}"
        x0, y0, x1, y1 = round(x0), round(y0), round(x1), round(y1)
        glyphs[name] = rect_glyph(x0, y0, x1, y1)
        metrics[name] = (adv, x0)
        cmap[cp] = name

    # 时间：上 1/8
    add(TIME_BASE, 0, split, adv + bleed_x, top + bleed_y)
    for n in range(1, 8):
        add(TIME_BASE + n, adv * (8 - n) / 8, split, adv + bleed_x, top + bleed_y)

    # 标签徽章
    for cp, label in BADGES.items():
        name = f"uni{cp:04X}"
        glyphs[name], lsb = badge_glyph(label, adv, bottom, top)
        metrics[name] = (adv, lsb)
        cmap[cp] = name

    # 模型 logo（Claude、Gemini、OpenAI、Grok），以及彩蛋（奶龙）
    logo_names = []
    for base, svg in LOGOS:
        for i, glyph in enumerate(logo_glyphs(logo_path(svg), adv, bottom, top)):
            name = f"uni{base + i:04X}"
            glyphs[name] = glyph
            cmap[base + i] = name
            logo_names.append(name)

    # “矮”字形
    inset = height * SHORT_INSET
    s_bottom, s_top = round(bottom + inset), round(top - inset)
    cp = SHORT_BASE
    add(cp, 0, s_bottom, adv, s_top)
    for n in range(1, 8):
        add(cp + n, 0, s_bottom, adv * n / 8, s_top)
    cp += 8
    for label in BADGES.values():
        name = f"uni{cp:04X}"
        glyphs[name], lsb = badge_glyph(label, adv, s_bottom, s_top)
        metrics[name] = (adv, lsb)
        cmap[cp] = name
        cp += 1
    blocks = [icon_block(3, [(key, adv * 1.5)], adv, s_bottom, s_top, bottom, top) for key in ICON_ORDER]
    blocks.append(icon_block(5, [("branch", adv * 1.45), ("worktree", adv * 3.55)], adv, s_bottom, s_top, bottom, top))
    for block in blocks:
        for glyph in block:
            name = f"uni{cp:04X}"
            glyphs[name] = glyph
            cmap[cp] = name
            logo_names.append(name)  # 和 logo 一样，度量在下面统一算
            cp += 1

    fb = FontBuilder(m["upm"], isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    for name in logo_names:
        glyphs[name].recalcBounds(fb.font["glyf"])
        metrics[name] = (adv, glyphs[name].xMin)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=m["ascent"], descent=m["descent"], lineGap=m["line_gap"])
    # macOS 要求完整的名称记录（全名和 PostScript 名），缺了字体会注册失败、显示成方框问号
    fb.setupNameTable({
        "familyName": family,
        "styleName": "Regular",
        "uniqueFontIdentifier": f"{ps}-Regular;1.10",
        "fullName": f"{family} Regular",
        "psName": f"{ps}-Regular",
        "version": "Version 1.10",
        "copyright": "Copyright 2026 mokeryes. Badge letterforms derived from Maple Mono, " + LETTERS["source"]["copyright"],
        "licenseDescription": "This Font Software is licensed under the SIL Open Font License, Version 1.1.",
        "licenseInfoURL": "https://openfontlicense.org",
    })
    fb.setupOS2(
        version=4,
        sTypoAscender=m["ascent"], sTypoDescender=m["descent"], sTypoLineGap=m["line_gap"],
        usWinAscent=m["ascent"] + bleed_y, usWinDescent=-m["descent"] + bleed_y,
        sxHeight=m["x_height"], sCapHeight=m["cap_height"],
        xAvgCharWidth=adv, fsSelection=0x40 | 0x80,
    )
    fb.setupPost(isFixedPitch=1)
    fb.save(out)
    return dict(cell=(adv, height), split=split, bleed=(bleed_x, bleed_y), glyphs=len(cmap) - 1)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", help="终端主字体文件，度量从它读取")
    ap.add_argument("--all", action="store_true", help="按 font/metrics.json 把预制字体全部重新生成")
    ap.add_argument("--family", default="Moker HUD", help="生成的字体的家族名（和 --base 一起用）")
    ap.add_argument("--print-metrics", action="store_true", help="只打印 --base 的度量（往 metrics.json 里加字体时用），不生成")
    ap.add_argument("--out", default=str(Path(__file__).with_name("MokerHud.ttf")))
    ap.add_argument("--scale-width", type=float, default=1.0, help="终端把字距调成了原来的多少倍（没调过是 1）")
    ap.add_argument("--scale-height", type=float, default=1.0, help="终端把行距调成了原来的多少倍（没调过是 1）")
    args = ap.parse_args()
    if args.print_metrics:
        print(json.dumps(read_metrics(args.base)))
        raise SystemExit
    if args.all:
        here = Path(__file__).parent
        table = json.loads((here / "metrics.json").read_text(encoding="utf8"))
        (here / "prebuilt").mkdir(exist_ok=True)
        for v in table["variants"]:
            info = build(dict(v["metrics"]), str(here / v["file"]), v["family"])
            print(f"{v['family']:28s} {v['file']:40s} 字符格 {info['cell']}")
        raise SystemExit
    metrics = dict(read_metrics(args.base) if args.base else DEFAULT)
    # 终端调过行距 / 字距：字符格变大或变小了，字形要跟着变。多出来的高度上下各分一半（终端通常把文字放在格子正中）
    if args.scale_width != 1.0:
        metrics["advance"] = round(metrics["advance"] * args.scale_width)
    if args.scale_height != 1.0:
        extra = (metrics["ascent"] - metrics["descent"] + metrics["line_gap"]) * (args.scale_height - 1.0)
        metrics["ascent"] = round(metrics["ascent"] + extra / 2)
        metrics["descent"] = round(metrics["descent"] - extra / 2)
    info = build(metrics, args.out, args.family)
    print(f"已生成 {args.out}")
    print(f"度量 {metrics}")
    print(f"字符格 {info['cell']}，细线下边缘 y={info['split']}，出血 {info['bleed']}，字符数 {info['glyphs']}")
