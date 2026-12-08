#!/usr/bin/env bash
set -euo pipefail
usage="usage: phone-browser.sh <adb serial> -- <command...>
Attaches to the Chrome already open on that phone through a DevTools forward of its own, runs the command with
PLAYTEST_CDP set to it, then closes every tab that was not open when it started and removes its forward, whatever the
command did. It never starts Chrome nor opens a tab: the command opens its own through DevTools."
[ $# -ge 3 ] && [ "$2" = -- ] || { echo "$usage" >&2; exit 2; }
serial=$1
shift 2
port=$((9300 + RANDOM % 500))
devtools="http://127.0.0.1:$port"
before=""
recorded=false
pages() {
  curl -sf "$devtools/json/list" | node -e '
    let text = "";
    process.stdin.on("data", (chunk) => (text += chunk));
    process.stdin.on("end", () => JSON.parse(text).forEach(({ id, type }) => type === "page" && console.log(id)));
  '
}
close_opened() {
  $recorded && for id in $(pages || true); do
    grep -qxF "$id" <<< "$before" || curl -sf "$devtools/json/close/$id" > /dev/null || true
  done
  adb -s "$serial" forward --remove "tcp:$port" > /dev/null 2>&1 || true
}
adb -s "$serial" forward --no-rebind "tcp:$port" localabstract:chrome_devtools_remote > /dev/null
trap close_opened EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
for _ in $(seq 10); do
  curl -sf "$devtools/json/version" > /dev/null && break
  sleep 1
done
curl -sf "$devtools/json/version" > /dev/null || { echo "phone-browser.sh: no Chrome answers on $serial: open it on the phone" >&2; exit 1; }
before=$(pages)
recorded=true
PLAYTEST_CDP="$devtools" "$@"
