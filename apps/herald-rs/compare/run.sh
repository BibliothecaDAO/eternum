#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
data="${HERALD_RS_DATA:-$HOME/.local/state/flow/eternum/private/herald-rs}"
while read -r _ name; do
  [ -f "$data/$name" ] || { echo "herald-rs: $data/$name is missing; the production recording stays outside the repository" >&2; exit 1; }
done < "$here/data.sha256"
(cd "$data" && sha256sum --quiet --check "$here/data.sha256")
pnpm run build:packages
bun test "$here"
cargo test --locked --manifest-path "$here/../Cargo.toml"
cargo build --release --locked --manifest-path "$here/../Cargo.toml"
export HERALD_RS_DATA="$data"
export HERALD_RS_OUT="${FLOW_TMP:-$(mktemp -d)}/herald-rs"
bun "$here/compare.ts" "$@"
