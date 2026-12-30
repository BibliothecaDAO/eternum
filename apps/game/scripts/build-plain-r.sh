#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

uvx --from 'fonttools[woff]==4.69.1' python -I - public/fonts/cinzel-semibold.woff2 public/fonts/realms-plain-r.woff2 <<'PYTHON'
import sys
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

source, served = sys.argv[1:]
font = TTFont(source, recalcTimestamp=False)
subsetter = Subsetter(Options(layout_features=[], name_IDs=["*"]))
subsetter.populate(unicodes=[ord("R")])
subsetter.subset(font)
for table in font["cmap"].tables:
    table.cmap = {ord("R"): "R", ord("r"): "R"}
for record in font["name"].names:
    if record.nameID in (1, 3, 4, 6, 16):
        record.string = "RealmsPlainR"
font.flavor = "woff2"
font.save(served)
PYTHON
digest() { sha256sum "$1" | cut -d ' ' -f 1; }
printf '{ "source": "%s", "served": "%s" }\n' "$(digest public/fonts/cinzel-semibold.woff2)" "$(digest public/fonts/realms-plain-r.woff2)" > src/brand/plain-r.gen.json
