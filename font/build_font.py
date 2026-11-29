#!/usr/bin/env python3
"""生成 Moker HUD 字体：状态栏用的 12 个自定义字符。

用法：
    uv run --with fonttools python3 font/build_font.py [--base 终端主字体.ttf]

字符表（一个字符格横向 8 等分、纵向 8 等分）：
    U+E110        时间线线身：上 1/8 高，整格宽
    U+E111–E117   时间线端点：上 1/8 高，右起 n/8 宽（n = 1..7）
    U+E118–E11B   标签徽章 CTX / 5H / 7D / TMP：整格高的实心色块，字母竖排、镂空

徽章里的字母轮廓来自 font/letters.json（取自 Maple Mono ExtraBold，OFL 1.1，见 extract_letters.py），
所以生成的字体按 OFL 1.1 授权，见 font/OFL.txt。

字符要正好铺满终端的字符格，所以字体的度量（字宽、上伸、下伸）必须和终端主字体一致。
默认值取自 Maple Mono NF CN；换了主字体就用 --base 指向新字体重新生成。
"""
import argparse
import json
from pathlib import Path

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

LETTERS = json.loads(Path(__file__).with_name("letters.json").read_text(encoding="utf8"))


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


def build(m, out):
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
        "uniqueFontIdentifier": "MokerHUD-Regular;1.2",
        "fullName": "Moker HUD Regular",
        "psName": "MokerHUD-Regular",
        "version": "Version 1.2",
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
    ap.add_argument("--out", default=str(Path(__file__).with_name("MokerHud.ttf")))
    args = ap.parse_args()
    metrics = read_metrics(args.base) if args.base else DEFAULT
    info = build(metrics, args.out)
    print(f"已生成 {args.out}")
    print(f"度量 {metrics}")
    print(f"字符格 {info['cell']}，细线下边缘 y={info['split']}，出血 {info['bleed']}，字符数 {info['glyphs']}")
