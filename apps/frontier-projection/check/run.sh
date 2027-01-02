#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
case "${1:-}" in
  answers | load) part="$1"; shift ;;
  *) echo "usage: run.sh answers [--write] [--whole '<group>'] | load" >&2; exit 2 ;;
esac
data="$(bun "$here/recording-directory.ts")"
while read -r _ name; do
  [ -f "$data/$name" ] || { echo "herald-rs: $data/$name is missing; the production recording stays outside the repository" >&2; exit 1; }
done < "$here/data.sha256"
(cd "$data" && sha256sum --quiet --check "$here/data.sha256")
pnpm run build:packages
test_the_parts() { bun test "$here" && cargo test --locked --manifest-path "$here/../Cargo.toml"; }
[ "$part" = load ] || test_the_parts
cargo build --release --locked --manifest-path "$here/../Cargo.toml"
case "$part" in answers) check="$here/check.ts" ;; load) check="$here/check-load.ts" ;; esac
unshare --map-root-user --net sh -c 'ip link set lo up && echo 1 > /proc/sys/net/ipv4/tcp_migrate_req && exec bun "$@"' sh "$check" "$@"
