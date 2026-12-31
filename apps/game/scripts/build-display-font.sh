#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

SOURCE=../../packages/notifications/assets/RealmsLetterpressSC-Regular.ttf
SERVED=public/fonts/realms-letterpress-sc-regular

uvx --from 'fonttools[woff]==4.69.1' fonttools ttLib.woff2 compress -o "$SERVED.woff2" "$SOURCE"
for site in ../web/public/fonts ../admin/public/fonts; do
  mkdir -p "$site"
  cp "$SERVED.woff2" "$SERVED.OFL.txt" "$SERVED.NOTICES.txt" "$site/"
done
digest() { sha256sum "$1" | cut -d ' ' -f 1; }
printf '{ "source": "%s", "served": "%s" }\n' "$(digest "$SOURCE")" "$(digest "$SERVED.woff2")" > src/brand/display-font.gen.json
