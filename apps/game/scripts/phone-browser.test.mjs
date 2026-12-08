import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("./phone-browser.sh", import.meta.url));
const SERIAL = "phone-serial";

const FAKE_DEVTOOLS = `
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
const [port, state] = process.argv.slice(2);
const read = () => JSON.parse(readFileSync(state, "utf8"));
const write = (tabs) => writeFileSync(state, JSON.stringify(tabs));
createServer((request, response) => {
  const tabs = read();
  if (request.url === "/json/new") {
    const tab = { id: "opened-" + tabs.length, type: "page" };
    write([...tabs, tab]);
    return response.end(JSON.stringify(tab));
  }
  if (request.url.startsWith("/json/close/")) write(tabs.filter(({ id }) => id !== request.url.slice(12)));
  response.end(JSON.stringify(request.url === "/json/list" ? tabs : {}));
}).listen(Number(port), "127.0.0.1");
`;

const fakeAdb = (dir) => `#!/usr/bin/env bash
echo "$*" >> "${dir}/adb.log"
port=$(grep -o 'tcp:[0-9]*' <<< "$*" | cut -d: -f2)
case "$*" in
  *"forward --remove"*) kill "$(cat "${dir}/devtools.pid")" ;;
  *forward*) node "${dir}/devtools.mjs" "$port" "${dir}/tabs.json" & echo $! > "${dir}/devtools.pid" ;;
esac
`;

describe("phone-browser.sh", () => {
  let dir;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "phone-browser-"));
    writeFileSync(join(dir, "devtools.mjs"), FAKE_DEVTOOLS);
    writeFileSync(join(dir, "adb"), fakeAdb(dir));
    chmodSync(join(dir, "adb"), 0o755);
    writeFileSync(
      join(dir, "tabs.json"),
      JSON.stringify([
        { id: "already-open", type: "page" },
        { id: "a-worker", type: "service_worker" },
      ]),
    );
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const run = (command) =>
    spawnSync("bash", [SCRIPT, SERIAL, "--", "bash", "-c", command], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
    });

  it("closes the tabs its failing command opened, keeps the ones open before, and removes its own forward", () => {
    const result = run('curl -sf -X PUT "$PLAYTEST_CDP/json/new" && curl -sf -X PUT "$PLAYTEST_CDP/json/new"; exit 3');

    expect(result.status).toBe(3);
    expect(JSON.parse(readFileSync(join(dir, "tabs.json"), "utf8")).map(({ id }) => id)).toEqual([
      "already-open",
      "a-worker",
    ]);
    const [forward, remove] = readFileSync(join(dir, "adb.log"), "utf8").trim().split("\n");
    const port = forward.match(/tcp:(\d+)/)[1];
    expect(forward).toBe(`-s ${SERIAL} forward --no-rebind tcp:${port} localabstract:chrome_devtools_remote`);
    expect(remove).toBe(`-s ${SERIAL} forward --remove tcp:${port}`);
  });

  it("refuses to run without a serial, so a bare adb never picks a phone", () => {
    const result = spawnSync("bash", [SCRIPT, "--", "true"], { encoding: "utf8" });

    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/^usage: phone-browser\.sh <adb serial> -- <command\.\.\.>/);
  });
});
