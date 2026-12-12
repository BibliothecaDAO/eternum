#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
scarb build
node ../../utils/check-class-sizes.mjs target/dev game_ledger GameLedger RaceRewards RealmsCollectible
# Regenerate after an intentional ABI change with: node generate-abi.mjs
node generate-abi.mjs --check
node --test "scripts/commands/**/*.test.js"
snforge test
