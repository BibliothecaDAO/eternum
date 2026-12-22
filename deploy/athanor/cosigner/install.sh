#!/usr/bin/env bash
# Installs the independent payout co-signer on this box, as deploy/athanor/README.md describes. Run as the box's sudo
# operator; each step checks before it acts, so a rerun after a crash reaches the same end.
#
#   prepare REVISION   its user, Bun at /usr/local/bin, /opt/eternum at REVISION with dependencies and package builds,
#                      and its key. Prints only {"publicKey": ...}, which setup takes as cosignerPublicKey.
#                      Run before /opt/eternum exists by piping this file: ssh BOX 'bash -s -- prepare REVISION' < install.sh
#   start              reads config.json on standard input (it holds tokens and the L2 endpoint, so never an argument),
#                      writes it mode 0600, starts the unit and prints the co-signer's /health.
set -euo pipefail
# Empty on the box; the installer's test runs this script under a temporary root with stand-in system commands.
ROOT=${PAYOUT_COSIGNER_ROOT:-}
USER_NAME=payout-cosigner
CHECKOUT=$ROOT/opt/eternum
SETTINGS=$ROOT/etc/payout-cosigner
LOG=$ROOT/var/log/payout-cosigner-install.log
BUN=$ROOT/usr/local/bin/bun
PNPM_TOOLS=$ROOT/opt/pnpm
COSIGNER=$CHECKOUT/deploy/athanor/cosigner
WEBHOOK=$SETTINGS/discord-webhook
HERALD=http://127.0.0.1:8081
UNITS=$ROOT/etc/systemd/system
ALERT_UNITS=(payout-alerts.service payout-alerts.timer)

# One install step, its output in the log. Any failure ends the install and names the step: a failed fetch or checkout
# can never let the install finish on the revision that was there before.
step() {
  "$@" >>"$LOG" 2>&1 || { echo "Co-signer install failed at: $*; see $LOG on the box" >&2; exit 1; }
}

pinned_pnpm() {
  local pin
  pin=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("packageManager", ""))' "$CHECKOUT/package.json" 2>>"$LOG") || pin=
  [[ $pin =~ ^pnpm@[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "$CHECKOUT/package.json pins no pnpm version (packageManager: '$pin')" >&2; exit 1; }
  echo "$pin"
}

install_pnpm() {
  local spec=$1 dir=$PNPM_TOOLS/${1#pnpm@}
  if [ "$("$dir/node_modules/.bin/pnpm" --version 2>>"$LOG")" != "${spec#pnpm@}" ]; then
    sudo install -d -m 0755 -o "$(id -un)" -g "$(id -gn)" "$dir"
    step npm install --prefix "$dir" --no-save --no-audit --no-fund "$spec"
  fi
  echo "$dir/node_modules/.bin"
}

prepare() {
  local revision=$1 pnpm pnpm_bin
  [[ $revision =~ ^[0-9a-f]{40}$ ]] || { echo "prepare needs a 40-character commit" >&2; exit 1; }
  id "$USER_NAME" >/dev/null 2>&1 || sudo useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin "$USER_NAME"
  [ -x "$BUN" ] || sudo install -m 0755 "$HOME/.bun/bin/bun" "$BUN"
  sudo install -d -m 0755 -o "$(id -un)" -g "$(id -gn)" "$CHECKOUT"
  [ -f "$LOG" ] || sudo install -m 0600 -o "$(id -un)" -g "$(id -gn)" /dev/null "$LOG"
  [ -d "$CHECKOUT/.git" ] || step git clone --no-checkout https://github.com/BibliothecaDAO/eternum.git "$CHECKOUT"
  step git -C "$CHECKOUT" fetch origin "$revision"
  step git -C "$CHECKOUT" checkout --detach "$revision"
  [ "$(git -C "$CHECKOUT" rev-parse HEAD)" = "$revision" ] || { echo "$CHECKOUT is not at $revision" >&2; exit 1; }
  pnpm=$(pinned_pnpm)
  pnpm_bin=$(install_pnpm "$pnpm")
  step env PATH="$pnpm_bin:$PATH" pnpm --dir "$CHECKOUT" install --frozen-lockfile
  step env PATH="$pnpm_bin:$PATH" pnpm --dir "$CHECKOUT" run build:packages
  sudo install -d -m 0700 -o "$USER_NAME" -g "$USER_NAME" "$SETTINGS"
  sudo -u "$USER_NAME" "$BUN" "$CHECKOUT/deploy/athanor/cosigner/main.ts" init-key "$SETTINGS/key"
}

start() {
  local config port
  config=$(cat)
  port=$(python3 -c 'import json,sys; print(int(json.loads(sys.stdin.read())["port"]))' <<<"$config")
  sudo install -m 0600 -o "$USER_NAME" -g "$USER_NAME" /dev/stdin "$SETTINGS/config.json" <<<"$config"
  sudo install -m 0644 "$CHECKOUT/deploy/athanor/cosigner/payout-cosigner.service" "$ROOT/etc/systemd/system/payout-cosigner.service"
  sudo systemctl daemon-reload
  sudo systemctl enable --quiet payout-cosigner.service
  sudo systemctl restart payout-cosigner.service
  await_health "$port"
}

await_health() {
  local port=$1
  for _ in $(seq 30); do
    if curl -fsS "http://127.0.0.1:$port/health" 2>/dev/null; then echo; return; fi
    sleep 1
  done
  echo "The co-signer did not answer on 127.0.0.1:$port; see journalctl -u payout-cosigner" >&2
  exit 1
}

chain() {
  local name=$1 manifest config
  [ -n "$name" ] || usage
  manifest=$(curl -fsS "$HERALD/manifest")
  config=$(sudo cat "$SETTINGS/config.json" | python3 -c "$FOLLOW_CHAIN" "$name" "$manifest" "$HERALD")
  start <<<"$config"
}

FOLLOW_CHAIN='
import json, sys
name, manifest, herald = sys.argv[1], json.loads(sys.argv[2]), sys.argv[3]
chain_id = manifest["chainId"]
running = bytes.fromhex(chain_id.removeprefix("0x")).decode()
if running != name:
    raise SystemExit(f"This box runs {running}, not {name}; the co-signer keeps its chain")
config = json.load(sys.stdin)
config["shards"] = [{"chainId": chain_id, "gamesAddress": manifest["contracts"]["games"],
                     "firstRelease": min(map(int, manifest["releases"])),
                     "rpcUrl": "http://127.0.0.1:8080", "heraldUrl": herald}]
print(json.dumps(config, indent=2))
'


cosigner_running() {
  sudo test -f "$SETTINGS/config.json" && systemctl is-active --quiet payout-cosigner.service
}

checkout_has_alerts() {
  local unit
  for unit in "${ALERT_UNITS[@]}"; do [ -f "$COSIGNER/$unit" ] || return 1; done
}

wired_answer() {
  sudo -u "$USER_NAME" "$BUN" "$COSIGNER/alerts.ts" wired "$SETTINGS/config.json" <<<"$1" 2>/dev/null || true
}

alerts_installed() {
  local webhook=$1 unit
  [ "$(sudo stat -c '%F %a %U' "$WEBHOOK" 2>/dev/null)" = "regular file 600 $USER_NAME" ] || return 1
  [ "$(sudo cat "$WEBHOOK")" = "$webhook" ] || return 1
  for unit in "${ALERT_UNITS[@]}"; do cmp -s "$COSIGNER/$unit" "$UNITS/$unit" || return 1; done
  systemctl is-active --quiet payout-alerts.timer
}

install_alerts() {
  local webhook=$1 unit
  sudo install -m 0600 -o "$USER_NAME" -g "$USER_NAME" /dev/stdin "$WEBHOOK" <<<"$webhook"
  for unit in "${ALERT_UNITS[@]}"; do sudo install -m 0644 "$COSIGNER/$unit" "$UNITS/$unit"; done
  sudo systemctl daemon-reload
  sudo systemctl enable --now --quiet payout-alerts.timer
  sudo systemctl start payout-alerts.service >/dev/null 2>&1 || true
}

alerts() {
  local mode=$1 webhook
  webhook=$(cat)
  cosigner_running || { echo no-cosigner; return; }
  checkout_has_alerts || { echo old-checkout; return; }
  [ "$mode" = inspect ] || install_alerts "$webhook"
  alerts_installed "$webhook" || { echo missing; return; }
  case "$(wired_answer "$webhook")" in
    wired) echo installed ;;
    unwired) echo unconfirmed ;;
    *) echo old-checkout ;;
  esac
}

usage() {
  echo "usage: install.sh prepare REVISION | start < config.json | chain NAME | alerts inspect|install < webhook" >&2
  exit 1
}

case "${1:-}" in
  prepare) prepare "${2:-}" ;;
  start) start ;;
  chain) chain "${2:-}" ;;
  alerts) case "${2:-}" in inspect | install) alerts "$2" ;; *) usage ;; esac ;;
  *) usage ;;
esac
