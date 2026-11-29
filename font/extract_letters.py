#!/usr/bin/env python3
"""从一个开源字体里取出徽章要用的字母轮廓，存成 font/letters.json。

用法：
    uv run --with fonttools python3 font/extract_letters.py 源字体.ttf

仓库里的 letters.json 取自 Maple Mono ExtraBold（SIL Open Font License 1.1），
所以 letters.json 和由它生成的 MokerHud.ttf 也按 OFL 1.1 授权，见 font/OFL.txt。
换用别的字体前，请确认它的许可证允许修改和再分发。
"""
import json
import sys
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.ttLib import TTFont

LETTERS = "CTX5H7DMP"


def main(src):
    font = TTFont(src, fontNumber=0)
    glyph_set, cmap, name = font.getGlyphSet(), font.getBestCmap(), font["name"]
    out = {
        "source": {
            "family": name.getDebugName(1),
            "style": name.getDebugName(2),
            "version": name.getDebugName(5),
            "copyright": name.getDebugName(0),
            "license": name.getDebugName(13),
        },
        "letters": {},
    }
    for ch in LETTERS:
        glyph = glyph_set[cmap[ord(ch)]]
        rec, bounds = RecordingPen(), BoundsPen(glyph_set)
        glyph.draw(rec)
        glyph.draw(bounds)
        out["letters"][ch] = {"bounds": list(bounds.bounds), "path": [[op, [list(p) for p in pts]] for op, pts in rec.value]}
    dst = Path(__file__).with_name("letters.json")
    dst.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")
    print(f"已写入 {dst}：{out['source']['family']} {out['source']['style']}，{len(LETTERS)} 个字母")


if __name__ == "__main__":
    main(sys.argv[1])
