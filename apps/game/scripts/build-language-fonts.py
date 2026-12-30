import json
import sys
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

game = Path(__file__).resolve().parents[1]
catalogs = game.parents[1] / "packages/types/src/words/locales"
exo, cjk, dejavu, out = map(Path, sys.argv[1:])
out.mkdir(parents=True, exist_ok=True)


def write(font, name, letters=None):
    if letters:
        options = Options()
        options.hinting = False
        subset = Subsetter(options)
        subset.populate(text=letters)
        subset.subset(font)
    font.flavor = "woff2"
    font.save(out / (name + ".woff2"))


write(TTFont(exo), "exo-2")
write(TTFont(dejavu), "symbols", "→↔⇄−≈≠⚡")
for index, (language, region) in enumerate([("ja", "JP"), ("ko", "KR"), ("zh-Hans", "SC")]):
    font = TTFont(cjk, fontNumber=index)
    if font["name"].getDebugName(1) != "Noto Sans CJK " + region:
        raise ValueError(f"Expected {region} at collection index {index}")
    phrases = json.loads((catalogs / (language + ".json")).read_text())
    letters = "".join(phrases.values()) + "".join(map(chr, range(32, 127))) + "…¥₩€"
    write(font, "noto-sans-" + region.lower(), letters)
