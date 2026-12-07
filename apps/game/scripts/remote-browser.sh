#!/usr/bin/env bash
set -euo pipefail
usage="usage: remote-browser.sh <ssh host> <client port> [--gpu <vendor:device>] [--window <width>,<height>] -- <command...>
Starts a headless Brave on the host on its GPU with vsync and the frame limit off, forwards its DevTools to this machine
and this machine's client port to the host, runs the command with PLAYTEST_CDP set to the DevTools address, then stops
that browser and the tunnel whatever the command did."
[ $# -ge 2 ] || { echo "$usage" >&2; exit 2; }
host=$1 client_port=$2
shift 2
gpu="" window=1920,1080
while [ $# -gt 0 ] && [ "$1" != -- ]; do
  case $1 in
    --gpu) gpu=$2; shift 2 ;;
    --window) window=$2; shift 2 ;;
    *) echo "$usage" >&2; exit 2 ;;
  esac
done
[ "${1:-}" = -- ] || { echo "$usage" >&2; exit 2; }
shift
remote() { ssh -o BatchMode=yes -o ConnectTimeout=10 "$host" "$@"; }
port=$((9400 + RANDOM % 500))
dir=$(remote mktemp -d /tmp/remote-browser.XXXXXX)
tunnel=""
stop() {
  [ -z "$tunnel" ] || kill "$tunnel" 2> /dev/null || true
  remote "kill \$(cat '$dir.pid') 2> /dev/null; sleep 2; rm -rf '$dir' '$dir.pid' '$dir.log'" || true
}
trap stop EXIT INT TERM
remote "${gpu:+MESA_VK_DEVICE_SELECT='$gpu!'} nohup /opt/brave.com/brave/brave --headless=new --user-data-dir='$dir' \
  --remote-debugging-port=$port --remote-debugging-address=127.0.0.1 --window-size=$window --ignore-gpu-blocklist \
  --enable-gpu --use-angle=vulkan --enable-features=Vulkan --enable-unsafe-webgpu --disable-gpu-vsync \
  --disable-frame-rate-limit --ignore-certificate-errors --enable-precise-memory-info --no-first-run \
  --no-default-browser-check about:blank > '$dir.log' 2>&1 & echo \$! > '$dir.pid'"
ssh -o BatchMode=yes -o ExitOnForwardFailure=yes -N -L "$port:127.0.0.1:$port" -R "$client_port:127.0.0.1:$client_port" "$host" &
tunnel=$!
for _ in $(seq 30); do
  curl -sf "http://127.0.0.1:$port/json/version" > /dev/null && break
  sleep 1
done
curl -sf "http://127.0.0.1:$port/json/version" > /dev/null || { echo "remote-browser.sh: the browser on $host did not answer" >&2; exit 1; }
echo "remote-browser.sh: $host on AC: $(remote 'cat /sys/class/power_supply/A*/online 2> /dev/null' || echo unknown)" >&2
PLAYTEST_CDP="http://127.0.0.1:$port" "$@"
