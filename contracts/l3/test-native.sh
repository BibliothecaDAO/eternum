#!/usr/bin/env bash
set -euo pipefail

export RAYON_NUM_THREADS=1
native=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
unset SCARB_MANIFEST_PATH SCARB_TARGET_DIR
cd "$native/world-native/${NATIVE_TEST_WORKSPACE:-tests}"
package="world_tests_*"
if [[ "${1:-}" == "--package" ]]; then
  package=$2
  shift 2
fi
threads=1 parts=1
case "$package" in
  world_tests_discovery_roots) threads=4 ;;
  world_tests_discovery) parts=2 ;;
  world_tests_lifecycle*) threads=2 parts=3 ;;
esac
failed=0
for part in $(seq "$parts"); do
  snforge test --package "$package" --max-threads "$threads" --partition "$part/$parts" "$@" || failed=1
done
exit "$failed"
