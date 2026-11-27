#!/usr/bin/env python3
"""生成 Moker HUD 字体：状态栏进度条用的 16 个自定义字符。

用法：
    uv run --with fonttools python3 font/build_font.py [--base 终端主字体.ttf]

字符表（一个字符格横向 8 等分、纵向 8 等分）：
    U+E100        用量条身：下 7/8 高，整格宽
    U+E101–E107   用量前沿：下 7/8 高，左起 n/8 宽（n = 1..7）
    U+E110        时间条身：上 1/8 高，整格宽
    U+E111–E117   时间端点：上 1/8 高，右起 n/8 宽（n = 1..7）

字符要正好铺满终端的字符格，所以字体的度量（字宽、上伸、下伸）必须和终端主字体一致。
默认值取自 Maple Mono NF CN；换了主字体就用 --base 指向新字体重新生成。
"""
import argparse
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

# Maple Mono NF CN 的度量
DEFAULT = dict(upm=1000, ascent=1020, descent=-300, line_gap=0, advance=600, x_height=550, cap_height=730)

USAGE_BASE, TIME_BASE = 0xE100, 0xE110


def read_metrics(path):
    f = TTFont(path, fontNumber=0)
    hhea, os2 = f["hhea"], f["OS/2"]
    return dict(
        upm=f["head"].unitsPerEm,
        ascent=hhea.ascent,
        descent=hhea.descent,
        line_gap=hhea.lineGap,
        advance=f["hmtx"]["space"][0],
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


def build(m, out):
    adv = m["advance"]
    # 字符格：行间距上下平分
    bottom = m["descent"] - m["line_gap"] / 2
    top = m["ascent"] + m["line_gap"] / 2
    height = top - bottom
    split = round(top - height / 8)  # 用量与时间的分界线

    # 所有字符都严格画在字符格之内，不出血。
    # Ghostty 会把超出字符格的符号字符整体缩小到格内：条身一旦比格子宽就会被缩小，
    # 而前沿字符没超出、不缩小，结果前沿比条身高出一截。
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

    # 用量：下 7/8
    add(USAGE_BASE, 0, bottom - bleed_y, adv + bleed_x, split)
    for n in range(1, 8):
        add(USAGE_BASE + n, 0, bottom - bleed_y, adv * n / 8, split)
    # 时间：上 1/8
    add(TIME_BASE, 0, split, adv + bleed_x, top + bleed_y)
    for n in range(1, 8):
        add(TIME_BASE + n, adv * (8 - n) / 8, split, adv + bleed_x, top + bleed_y)

    fb = FontBuilder(m["upm"], isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=m["ascent"], descent=m["descent"], lineGap=m["line_gap"])
    # macOS 要求完整的名称记录（全名和 PostScript 名），缺了字体会注册失败、显示成方框问号
    fb.setupNameTable({
        "familyName": "Moker HUD",
        "styleName": "Regular",
        "uniqueFontIdentifier": "MokerHUD-Regular;1.0",
        "fullName": "Moker HUD Regular",
        "psName": "MokerHUD-Regular",
        "version": "Version 1.0",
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
    ap.add_argument("--out", default=str(Path(__file__).with_name("MokerHud.ttf")))
    args = ap.parse_args()
    metrics = read_metrics(args.base) if args.base else DEFAULT
    info = build(metrics, args.out)
    print(f"已生成 {args.out}")
    print(f"度量 {metrics}")
    print(f"字符格 {info['cell']}，分界线 y={info['split']}，出血 {info['bleed']}，字符数 {info['glyphs']}")
