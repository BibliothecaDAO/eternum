import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The real install script under a temporary root. Stand-ins replace the privileged and networked commands; `git`
// keeps the checkout's revision in .git/HEAD and fails the step named in FAIL. The real key initializer is
// main.test.ts's; this stand-in keeps an existing key the same way.
const script = new URL("./install.sh", import.meta.url).pathname;
const OLD = "a".repeat(40);
const NEW = "b".repeat(40);
const PINNED = "9.8.7";
const STANDINS: Record<string, string> = {
  sudo: `while [ "$1" = -n ] || [ "$1" = -u ]; do [ "$1" = -u ] && shift; shift; done; exec "$@"`,
  useradd: "exit 0",
  id: `[ "$1" = payout-cosigner ] && exit 0; exec /usr/bin/id "$@"`,
  install: `dir=; mode=; while [ $# -gt 2 ] || [ "\${1#-}" != "$1" ]; do case "$1" in -d) dir=1; shift;; -m) mode=$2; shift 2;; -o|-g) shift 2;; *) break;; esac; done
if [ -n "$dir" ]; then mkdir -p "$1"; else cp "$1" "$2" && chmod "$mode" "$2"; fi`,
  stat: `[ "$1" = -c ] || exec /usr/bin/stat "$@"; out=$(/usr/bin/stat -c '%F %a' "$3") || exit 1; echo "$out payout-cosigner"`,
  systemctl: `unit=\${*: -1}; echo "systemctl $*" >> "$PAYOUT_COSIGNER_ROOT/calls"
case "$1" in
  is-active) [ -f "$PAYOUT_COSIGNER_ROOT/active/$unit" ];;
  enable) mkdir -p "$PAYOUT_COSIGNER_ROOT/active" && touch "$PAYOUT_COSIGNER_ROOT/active/$unit";;
esac`,
  git: `[ "$1" = -C ] && { repo=$2; shift 2; }; echo "$*" >> "$PAYOUT_COSIGNER_ROOT/calls"
case "$1" in
  clone) mkdir -p "$4/.git";;
  fetch) [ "$FAIL" = fetch ] && exit 1;;
  checkout) [ "$FAIL" = checkout ] && exit 1; [ "$FAIL" = stays ] || echo "$3" > "$repo/.git/HEAD"
    [ "$FAIL" = unpinned ] || echo '{"packageManager":"pnpm@${PINNED}"}' > "$repo/package.json";;
  rev-parse) cat "$repo/.git/HEAD";;
esac
exit 0`,
  pnpm: `echo "pnpm on PATH $*" >> "$PAYOUT_COSIGNER_ROOT/calls"`,
  npx: `echo "npx $*" >> "$PAYOUT_COSIGNER_ROOT/calls"`,
  npm: `echo "npm $*" >> "$PAYOUT_COSIGNER_ROOT/calls"
[ "$1" = install ] && [ "$2" = --prefix ] || exit 0
mkdir -p "$3/node_modules/.bin"
cat > "$3/node_modules/.bin/pnpm" <<'PNPM'
#!/usr/bin/env bash
[ "$1" = --version ] && { echo ${PINNED}; exit 0; }
echo "pinned pnpm $*" >> "$PAYOUT_COSIGNER_ROOT/calls"
[ "$3" = run ] && pnpm nested
exit 0
PNPM
chmod +x "$3/node_modules/.bin/pnpm"`,
};
const BUN = `case "$2" in
  init-key) key=$3; [ -f "$key" ] || echo "0xnew" > "$key"; echo "{\\"publicKey\\":\\"pk-$(cat "$key")\\"}";;
  wired) [ "$(cat "$PAYOUT_COSIGNER_ROOT/wired" 2>/dev/null)" = "$(cat)" ] && echo wired || echo unwired;;
esac`;

let root: string, bin: string, home: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "cosigner-install-"));
  bin = join(root, "standins");
  home = join(root, "home");
  for (const path of [bin, join(home, ".bun/bin"), join(root, "var/log"), join(root, "usr/local/bin")])
    mkdirSync(path, { recursive: true });
  for (const [name, body] of Object.entries(STANDINS)) stub(join(bin, name), body);
  stub(join(home, ".bun/bin/bun"), BUN);
  // An existing installation at the old revision, with its key.
  mkdirSync(join(root, "opt/eternum/.git"), { recursive: true });
  writeFileSync(join(root, "opt/eternum/.git/HEAD"), `${OLD}\n`);
  mkdirSync(join(root, "etc/payout-cosigner"), { recursive: true });
  writeFileSync(join(root, "etc/payout-cosigner/key"), "0xkept\n");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function stub(path: string, body: string) {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
}
function prepare(fail = "") {
  const run = Bun.spawnSync(["bash", script, "prepare", NEW], {
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: home, PAYOUT_COSIGNER_ROOT: root, FAIL: fail },
  });
  return { code: run.exitCode, stdout: run.stdout.toString(), stderr: run.stderr.toString() };
}
const head = () => readFileSync(join(root, "opt/eternum/.git/HEAD"), "utf8").trim();
const calls = () => (existsSync(join(root, "calls")) ? readFileSync(join(root, "calls"), "utf8") : "");

test.each([
  ["fetch", "Co-signer install failed at: git -C"],
  ["checkout", "Co-signer install failed at: git -C"],
  ["stays", "is not at"],
])("an update whose %s fails stops before building, keeps no success and prints no key", (fail, message) => {
  const run = prepare(fail);
  expect(run.code).not.toBe(0);
  expect(run.stderr).toContain(message);
  expect(run.stdout).toBe("");
  expect(head()).toBe(OLD);
  expect(calls()).not.toContain("pnpm");
});

test("a revision that pins no pnpm version stops before installing and prints no key", () => {
  const run = prepare("unpinned");
  expect(run.code).not.toBe(0);
  expect(run.stderr).toContain("pins no pnpm version");
  expect(run.stdout).toBe("");
  expect(calls()).not.toContain("pnpm");
});

test("a retry after a failed update installs the requested revision, builds it and keeps the key", () => {
  expect(prepare("fetch").code).not.toBe(0);
  const run = prepare();
  expect(run.code).toBe(0);
  expect(JSON.parse(run.stdout)).toEqual({ publicKey: "pk-0xkept" });
  expect(head()).toBe(NEW);
  expect(calls()).toContain(`pinned pnpm --dir ${root}/opt/eternum install --frozen-lockfile`);
  expect(calls()).toContain(`pinned pnpm --dir ${root}/opt/eternum run build:packages`);
  expect(readFileSync(join(root, "etc/payout-cosigner/key"), "utf8")).toBe("0xkept\n");
});

test("a box whose own pnpm comes first on PATH installs and builds with the pinned pnpm alone, fetched once", () => {
  expect(prepare().code).toBe(0);
  expect(prepare().code).toBe(0);
  const lines = calls().split("\n");
  expect(lines.filter((line) => line.startsWith("npm install"))).toEqual([
    `npm install --prefix ${root}/opt/pnpm/${PINNED} --no-save --no-audit --no-fund pnpm@${PINNED}`,
  ]);
  expect(lines.filter((line) => line === "pinned pnpm nested")).toHaveLength(2);
  expect(calls()).not.toContain("pnpm on PATH");
  expect(calls()).not.toContain("npx");
});

const WEBHOOK = "https://discord.com/api/webhooks/123/fixture-webhook-token";
const UNITS = ["payout-alerts.service", "payout-alerts.timer"];
const checkoutUnit = (unit: string) => join(root, "opt/eternum/deploy/athanor/cosigner", unit);
const installedUnit = (unit: string) => join(root, "etc/systemd/system", unit);
const savedWebhook = () => join(root, "etc/payout-cosigner/discord-webhook");
function cosignerRunning() {
  mkdirSync(join(root, "opt/eternum/deploy/athanor/cosigner"), { recursive: true });
  mkdirSync(join(root, "etc/systemd/system"), { recursive: true });
  mkdirSync(join(root, "active"), { recursive: true });
  for (const unit of UNITS) writeFileSync(checkoutUnit(unit), `[Unit]\nDescription=${unit}\n`);
  writeFileSync(join(root, "etc/payout-cosigner/config.json"), "{}");
  writeFileSync(join(root, "active/payout-cosigner.service"), "");
  stub(join(root, "usr/local/bin/bun"), BUN);
}
function alerts(mode: string, webhook = WEBHOOK) {
  const run = Bun.spawnSync(["bash", script, "alerts", mode], {
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: home, PAYOUT_COSIGNER_ROOT: root },
    stdin: Buffer.from(`${webhook}\n`),
  });
  return { code: run.exitCode, state: run.stdout.toString().trim() };
}

test("alerts wait for a running co-signer, then for a checkout that carries the alert units", () => {
  expect(alerts("install")).toEqual({ code: 0, state: "no-cosigner" });
  cosignerRunning();
  rmSync(checkoutUnit("payout-alerts.timer"));
  expect(alerts("install")).toEqual({ code: 0, state: "old-checkout" });
  expect(existsSync(savedWebhook())).toBe(false);
  expect(calls()).not.toContain("enable");
  writeFileSync(checkoutUnit("payout-alerts.timer"), "[Unit]\n");
  stub(join(root, "usr/local/bin/bun"), "exit 1");
  expect(alerts("install")).toEqual({ code: 0, state: "old-checkout" });
});

test("install saves the webhook from standard input alone, mode 0600, installs the units and starts the timer; it is installed once the channel reads as wired", () => {
  cosignerRunning();
  expect(alerts("inspect")).toEqual({ code: 0, state: "missing" });
  expect(alerts("install")).toEqual({ code: 0, state: "unconfirmed" });
  expect(readFileSync(savedWebhook(), "utf8")).toBe(`${WEBHOOK}\n`);
  expect(statSync(savedWebhook()).mode & 0o777).toBe(0o600);
  for (const unit of UNITS)
    expect(readFileSync(installedUnit(unit), "utf8")).toBe(readFileSync(checkoutUnit(unit), "utf8"));
  expect(calls()).toContain("systemctl enable --now --quiet payout-alerts.timer");
  expect(calls()).toContain("systemctl start payout-alerts.service");
  expect(calls()).not.toContain("fixture-webhook-token");
  writeFileSync(join(root, "wired"), WEBHOOK);
  expect(alerts("inspect")).toEqual({ code: 0, state: "installed" });
  expect(alerts("install")).toEqual({ code: 0, state: "installed" });
});

test("inspect reads missing for another webhook, a drifted unit or a stopped timer, and install puts each back", () => {
  cosignerRunning();
  writeFileSync(join(root, "wired"), WEBHOOK);
  expect(alerts("install").state).toBe("installed");
  expect(alerts("inspect", "https://discord.com/api/webhooks/9/other").state).toBe("missing");
  writeFileSync(installedUnit("payout-alerts.service"), "drifted");
  expect(alerts("inspect").state).toBe("missing");
  expect(alerts("install").state).toBe("installed");
  rmSync(join(root, "active/payout-alerts.timer"));
  expect(alerts("inspect").state).toBe("missing");
  expect(alerts("install").state).toBe("installed");
});

const followChain = (name: string) => {
  const manifest = { chainId: "0x5245414c4d53", contracts: { games: "0x9a" }, releases: { "53": {}, "52": {} } };
  stub(
    join(bin, "curl"),
    `case "\${*: -1}" in */manifest) echo '${JSON.stringify(manifest)}';; */health) echo '{"service":"payout-cosigner"}';; esac`,
  );
  const units = join(root, "opt/eternum/deploy/athanor/cosigner");
  mkdirSync(units, { recursive: true });
  mkdirSync(join(root, "etc/systemd/system"), { recursive: true });
  writeFileSync(join(units, "payout-cosigner.service"), "[Service]\n");
  const run = Bun.spawnSync(["bash", script, "chain", name], {
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: home, PAYOUT_COSIGNER_ROOT: root },
  });
  return { code: run.exitCode, stdout: run.stdout.toString(), stderr: run.stderr.toString() };
};
const config = () => join(root, "etc/payout-cosigner/config.json");
const OF_SEASON_ONE = { port: 7007, requestToken: "kept", shards: [{ chainId: "0x1", gamesAddress: "0x2" }] };

test("the co-signer follows the chain its box runs, keeps every other setting and restarts, the same on a rerun", () => {
  writeFileSync(config(), JSON.stringify(OF_SEASON_ONE));
  for (const run of [followChain("REALMS"), followChain("REALMS")]) {
    expect([run.code, run.stdout]).toEqual([0, '{"service":"payout-cosigner"}\n\n']);
    expect(JSON.parse(readFileSync(config(), "utf8"))).toEqual({
      ...OF_SEASON_ONE,
      shards: [
        {
          chainId: "0x5245414c4d53",
          gamesAddress: "0x9a",
          firstRelease: 52,
          rpcUrl: "http://127.0.0.1:8080",
          heraldUrl: "http://127.0.0.1:8081",
        },
      ],
    });
    expect(statSync(config()).mode & 0o777).toBe(0o600);
  }
  expect(calls()).toContain("systemctl restart payout-cosigner.service");
});

test("the co-signer keeps its chain when its box runs another one than asked", () => {
  writeFileSync(config(), JSON.stringify(OF_SEASON_ONE));
  const run = followChain("REALMS_DEV");
  expect(run.code).not.toBe(0);
  expect(run.stderr).toContain("This box runs REALMS, not REALMS_DEV");
  expect(JSON.parse(readFileSync(config(), "utf8"))).toEqual(OF_SEASON_ONE);
  expect(calls()).not.toContain("restart");
});
