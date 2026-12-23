import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, expect, it } from "vitest";

import { createBrowserSession } from "../client-playtest/browser-session.mjs";
import { runAgentBrowser, spawnAgentBrowser } from "./agent-browser.mjs";
import LAUNCH_ARGS from "./browser-launch-args.json" with { type: "json" };

const REPO = fileURLToPath(new URL("../../../../", import.meta.url));
const DEVTOOLS_LINE = "DevTools listening on ws://127.0.0.1:9/devtools/browser/quiet";

let bin;
let env;

beforeEach(() => {
  bin = mkdtempSync(join(tmpdir(), "browser-launch-args-"));
  env = { ...process.env };
  delete process.env.AGENT_BROWSER_BIN;
  process.env.PATH = `${bin}:${process.env.PATH}`;
});

afterEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
  Object.assign(process.env, env);
  rmSync(bin, { recursive: true, force: true });
});

function recorder(name, then = "") {
  const path = join(bin, name);
  writeFileSync(path, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${join(bin, "launched")}'\n${then}\n`);
  chmodSync(path, 0o755);
  return path;
}

function launchFlags() {
  return readFileSync(join(bin, "launched"), "utf8")
    .trim()
    .split("\n")
    .map((line) => line.split(/[ ,]/));
}

function expectMuted(flags, { gpu }) {
  expect(flags).toContain("--mute-audio");
  expect(flags).toEqual(expect.arrayContaining([...LAUNCH_ARGS.every, ...(gpu ? LAUNCH_ARGS.gpu : [])]));
}

it("runs the agent-browser the lockfile pins, from its installed package", () => {
  recorder("npx");
  const installed = createRequire(import.meta.url)("agent-browser/package.json");
  expect(spawnAgentBrowser(["--version"]).stdout.trim()).toBe(`agent-browser ${installed.version}`);
  expect(existsSync(join(bin, "launched"))).toBe(false);
});

it("starts a playtest's browser muted, on the GPU", () => {
  process.env.AGENT_BROWSER_BIN = recorder("browser-driver");
  createBrowserSession("quiet", { profile: join(bin, "profile") }).run(["get", "url"]);
  expectMuted(launchFlags()[0], { gpu: true });
});

it("starts a proof's or capture's agent-browser muted, on the GPU", () => {
  process.env.AGENT_BROWSER_BIN = recorder("browser-driver");
  runAgentBrowser("quiet", ["get", "url"]);
  expectMuted(launchFlags()[0], { gpu: true });
});

it("starts remote-browser.sh's browser on the other machine muted, on the GPU", () => {
  recorder("ssh", 'case "$*" in *mktemp*) echo /tmp/remote-browser.quiet ;; esac');
  recorder("curl");
  execFileSync("bash", [join(REPO, "apps/game/scripts/remote-browser.sh"), "box", "4174", "--", "true"], {
    stdio: "ignore",
  });
  expectMuted(
    launchFlags().find((flags) => flags.includes("nohup")),
    { gpu: true },
  );
});

it("starts the docs media capture's browser muted, on the GPU", () => {
  const browser = recorder("browser", `echo '${DEVTOOLS_LINE}' >&2\nexec sleep 5`);
  spawnSync(
    process.execPath,
    [
      join(REPO, "apps/game-docs/scripts/capture-media.mjs"),
      "--base",
      "http://127.0.0.1:9",
      "--browser",
      browser,
      "--only",
      "none",
    ],
    { stdio: "ignore", timeout: 20_000 },
  );
  expectMuted(launchFlags()[0], { gpu: true });
});

it("starts the cinematic frames' browser muted for each frame it renders", () => {
  const chrome = recorder("chrome");
  execFileSync("bash", [join(REPO, "docs/taskmarket/frontier-cinematic/frames/render.sh")], {
    env: { ...process.env, CHROME: chrome },
    stdio: "ignore",
  });
  const launches = launchFlags();
  expect(launches).toHaveLength(4);
  for (const flags of launches) expectMuted(flags, { gpu: false });
});
