import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import electron from "electron";
import { _electron } from "playwright-core";

const output = process.env.FLOW_TMP || "release/proof";
await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), "realms-proof-"));
const server = createServer((request, response) => {
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.end(`<!doctype html><title>Realms desktop proof</title>
    <style>body { background:#151922;color:#fff;font:24px system-ui;margin:10% } a {color:wheat}</style>
    <h1>Local game fixture</h1><p id="details"></p>
    <a target="_blank" href="https://example.org">Blocked link</a> <a href="/game">Enter game</a>
    <p id="wake"></p>
    <script>
      const bridge = window.realmsDesktop;
      details.textContent = [location.href, bridge.platform, bridge.version, bridge.channel].join(" · ");
      bridge.onFocusReturn(() => wake.textContent = "Returned to game");
    </script>`);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://localhost:" + server.address().port;
const env = { ...process.env, XDG_CONFIG_HOME: profile, REALMS_DESKTOP_URL: origin };
const args = ["--ozone-platform=headless", ".", "--local"];
let client;
try {
  client = await _electron.launch({ executablePath: electron, args, env, chromiumSandbox: true });
  const page = await client.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForURL(origin + "/?channel=desktop");
  assert.match(await page.evaluate(() => navigator.userAgent), / RealmsDesktop\/\d+\.\d+\.\d+$/);
  assert.equal(await page.evaluate(() => typeof require), "undefined");
  assert.equal(await page.evaluate(() => window.realmsDesktop.openExternal("https://example.org")), false);
  assert.deepEqual(await page.evaluate(() => Object.keys(window.realmsDesktop).sort()), [
    "channel",
    "onFocusReturn",
    "openExternal",
    "platform",
    "version",
  ]);
  assert.equal(await page.evaluate(() => Object.isFrozen(window.realmsDesktop)), true);
  await page.getByText("Blocked link").click();
  assert.equal(page.url(), origin + "/?channel=desktop");
  await page.getByText("Enter game").click();
  await page.waitForURL(origin + "/game");
  await promisify(execFile)(electron, [...args, "realms://return"], { env, timeout: 15000 });
  await page.getByText("Returned to game").waitFor();
  assert.equal(client.windows().length, 1);
  await page.screenshot({ path: join(output, "desktop.png") });
  console.log(await page.locator("body").innerText());
} finally {
  server.close();
  await client?.close();
  await rm(profile, { recursive: true, force: true });
}
