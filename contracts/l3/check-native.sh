#!/usr/bin/env bash
# The native landing gate, or one named stage of it. Heavy runs belong to the build service.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
world=contracts/l3/world-native
verifier=contracts/l3/vrf-verifier
export SCARB_CACHE_ROOT=${SCARB_CACHE_ROOT:-${SCARB_CACHE:-$HOME/.cache/scarb}}

compiler_cache=false
if [[ "${1:-}" == test-* ]]; then compiler_cache=true; fi

use_tools_of() {
  ASDF_SCARB_VERSION=$(awk '$1 == "scarb" { print $2 }' "$1")
  ASDF_STARKNET_FOUNDRY_VERSION=$(awk '$1 == "starknet-foundry" { print $2 }' "$1")
  export ASDF_SCARB_VERSION ASDF_STARKNET_FOUNDRY_VERSION SCARB_CACHE="$SCARB_CACHE_ROOT/$ASDF_SCARB_VERSION"
  export SCARB_INCREMENTAL=$compiler_cache
}
use_tools_of "$world/.tool-versions"

prelude() {
  snforge --version
  node --test contracts/l3/check-native-plan.test.mjs
}

verify_randomness() {
  (cd "$verifier" && scarb build)
  node --test contracts/utils/check-class-sizes.test.mjs
  node contracts/utils/check-class-sizes.mjs "$verifier/target/dev" realms_vrf_verifier Verifier
  bun "$verifier/scripts/pin-class.ts" --check
  (cd "$verifier" && snforge test)
}

build_world() {
  (cd "$world" && scarb build)
}

build_blitz() {
  (cd "$world" && scarb --target-dir target/blitz build --features blitz)
}

assert_families_share_games() {
  cmp "$world/target/dev/world_native_Games.contract_class.json" \
    "$world/target/blitz/dev/world_native_Games.contract_class.json" ||
    { echo "The Blitz build changes the Games class: both families run under one Games" >&2; exit 1; }
}

check_sizes() {
  build_world
  node "$world/scripts/check-class-sizes.mjs"
  build_blitz
  node "$world/scripts/check-class-sizes.mjs" target/blitz/dev
  assert_families_share_games
}

check_world() {
  node "$world/scripts/check-wire-ids.mjs"
  node "$world/scripts/check-discovery-vectors.mjs"
  node "$world/scripts/check-blitz-marks.mjs"
  node "$world/scripts/check-clock-reads.mjs"
  node "$world/scripts/check-call-circles.mjs"
  build_world
  build_blitz
  node --test "$world/scripts/check-class-sizes.test.mjs" "$world/scripts/check-fact-wire.test.mjs" "$world/scripts/event-layouts.test.mjs" "$world/scripts/taxonomy.test.mjs" "$world/scripts/rule-constants.test.mjs" "$world/scripts/wire-types.test.mjs" "$world/scripts/wire-ids.test.mjs" "$world/scripts/check-discovery-vectors.test.mjs" "$world/scripts/check-blitz-marks.test.mjs" "$world/scripts/check-clock-reads.test.mjs" "$world/scripts/check-call-circles.test.mjs" "$world/scripts/achievements-recorded.test.mjs" "$world/scripts/ledger-result-vector.test.mjs"
  node "$world/scripts/check-class-sizes.mjs"
  bun "$world/scripts/pin-games-class.ts"
  bun "$world/scripts/check-schema-line.ts"
  bun test "$world/scripts/storage-layout.test.ts" "$world/scripts/stored-layouts.test.ts" "$world/codec/release-definition.test.ts"
  bun "$world/scripts/stored-layouts.ts"
  bun config/deployer/clean/world/native/check-release-line.ts
  bun test "$world/scripts/pin-release-classes.test.ts"
  bun "$world/scripts/pin-release-classes.ts"
}

check_drift() {
  build_world
  build_blitz
  pnpm run schema:native
  pnpm run fixtures:native
  format_world
  git diff --exit-code -- "$world/schema" "$world/src" "$world/storage" "$world/tests"
}

format_world() {
  (cd "$world" && scarb fmt)
  (cd "$world/tests" && scarb fmt)
  (cd "$world/tests/blitz" && scarb fmt)
}

write_ledger_abi() {
  use_tools_of contracts/l2/ledger/.tool-versions
  (cd contracts/l2/ledger && scarb build && node generate-abi.mjs)
}

test_package() {
  local package=$1
  if [[ "$package" == discovery ]]; then
    node "$world/scripts/check-discovery-vectors.mjs"
  fi
  (cd "$world/tests" && RAYON_NUM_THREADS=1 scarb build --test --package "world_tests_$package*")
  if [[ "$package" == capture ]]; then
    node "$world/scripts/check-fact-wire.mjs"
  fi
  if [[ "$package" == discovery ]]; then
    bash contracts/l3/test-native.sh --package world_tests_discovery
    bash contracts/l3/test-native.sh --package world_tests_discovery_roots
  else
    bash contracts/l3/test-native.sh --package "world_tests_$package*"
  fi
}

record_combat_vectors() {
  (cd "$world/tests" && RAYON_NUM_THREADS=1 scarb build --test --package "world_tests_combat*")
  bash contracts/l3/test-native.sh --package "world_tests_combat*" record_frontier_combat_exchanges --ignored >"$1"
}

test_blitz() {
  (cd "$world/tests/blitz" && RAYON_NUM_THREADS=1 scarb build --test --workspace)
  NATIVE_TEST_WORKSPACE=tests/blitz bash contracts/l3/test-native.sh --package "world_tests_blitz_*"
}

case "${1:-all}" in
  all) bash contracts/l3/check-native-plan.sh ;;
  prelude) prelude ;;
  vrf) verify_randomness ;;
  build) build_world ;;
  build-blitz) build_blitz ;;
  sizes) check_sizes ;;
  world) check_world ;;
  drift) check_drift ;;
  test-capture|test-combat|test-discovery|test-economy|test-lifecycle|test-registration|test-resources|test-world)
    test_package "${1#test-}" ;;
  test-blitz) test_blitz ;;
  format) format_world ;;
  ledger-abi) write_ledger_abi ;;
  combat-vectors) record_combat_vectors "$2" ;;
  *) echo "Unknown native gate stage: $1" >&2; exit 2 ;;
esac
