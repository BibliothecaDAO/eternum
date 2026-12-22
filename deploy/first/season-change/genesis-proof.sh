#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
settings=$(python3 - "$here/../environments.json" "${1:-}" <<'EOF'
import json, sys
target = json.load(open(sys.argv[1])).get(sys.argv[2]) or sys.exit("usage: genesis-proof.sh dev|production")
name = target["chainName"]
print(name, "0x" + name.encode().hex(), target["origin"], target["box"], target["runDirectory"])
EOF
)
read -r NAME CHAIN ORIGIN BOX RUN <<< "$settings"
box() { ssh -o BatchMode=yes $BOX bash -s; }
state() {
  box <<EOF
set -euo pipefail
sudo -n docker volume ls --quiet --filter name=${BOX}_ | sort | xargs -r sudo -n docker volume inspect --format 'volume {{.Name}} {{.CreatedAt}}'
sudo -n docker ps --no-trunc --filter name=$BOX --format '{{.Names}} {{.ID}}' | sort
EOF
}
show() { box <<EOF
set -e
if [ -f $RUN/data/init-configuration.json.hidden ]; then mv $RUN/data/init-configuration.json.hidden $RUN/data/init-configuration.json; fi
test -f $RUN/data/init-configuration.json && echo "init-configuration.json is in place"
EOF
}

read_listed='import json,sys; print(hex(int((json.load(sys.stdin)["shard"] or {"chainId":"0x0"})["chainId"],16)))'
listed=$(echo "curl -fsS $ORIGIN/api/directory" | box | python3 -c "$read_listed")
[ "$listed" = "$CHAIN" ] || { echo "STOP: seen from the box, the directory lists $listed, not $NAME. Nothing was touched."; exit 1; }
show || { echo "STOP: the box does not run a finished $NAME."; exit 1; }
box <<EOF || { echo "STOP: the box does not run a finished $NAME. Nothing was touched."; exit 1; }
grep -qx CHAIN_ID=$NAME $RUN/.env && test -f $RUN/data/initialized.json
EOF

ssh -o BatchMode=yes $BOX "python3 - $RUN $CHAIN $(printf %q "$(cat "$here/provable.json")")" < "$here/provable-chain.py" ||
  { echo "STOP: $NAME could not take proofs later. Nothing was touched."; exit 1; }

before=$(state)
[ -n "$before" ] || { echo "STOP: no volume or container found. Nothing was touched."; exit 1; }
trap show EXIT
echo "mv $RUN/data/init-configuration.json $RUN/data/init-configuration.json.hidden" | box

code=0
output=$(pnpm run deploy $1 2>&1) || code=$?
printf '%s\n' "$output"
after=$(state)

printf '\nBEFORE\n%s\n\nAFTER\n%s\n\n' "$before" "$after"
[ "$code" -ne 0 ] || { echo "WRONG: deploy did not refuse"; exit 1; }
grep -q "$NAME is open to players" <<< "$output" || { echo "WRONG: deploy stopped for another reason"; exit 1; }
[ "$before" = "$after" ] || { echo "WRONG: a volume or a container changed"; exit 1; }
echo "PASSED: deploy refused, and every volume and container is the same"
