import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { announcedUrl, buildDirectoryFor } from "./client-server.mjs";

const RUNNER = resolve(dirname(fileURLToPath(import.meta.url)), "../run-client-playtest.mjs");

const runRunner = (args, { env: extraEnv = {}, signalWhen } = {}) =>
  new Promise((resolveRun) => {
    // Vitest injects VITE_* values of its own; the command runs with the caller's environment, as from a shell.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("VITE_")));
    const child = spawn(process.execPath, [RUNNER, ...args], {
      env: { ...env, ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const poll = signalWhen
      ? setInterval(() => {
          if (!signalWhen()) return;
          clearInterval(poll);
          child.kill("SIGTERM");
        }, 100)
      : null;
    child.on("exit", (code) => {
      clearInterval(poll);
      resolveRun({ code, output });
    });
  });
const onlyRunOf = (root) => {
  const [run] = readdirSync(root);
  return { dir: join(root, run), summary: JSON.parse(readFileSync(join(root, run, "summary.json"), "utf8")) };
};

const GAME_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const REPO_DIR = resolve(GAME_DIR, "../..");
const filesUnder = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(join(directory, entry.name)) : [join(directory, entry.name)],
  );
const FIXED_PORT = [
  /--port\b(?![\s"',]+(?:0\b|await freePort\(\)(?=\s*[\],])))/,
  /\.listen\(\s*[1-9]/,
  /\bport:\s+[1-9]/,
];
const isCommentLine = (line) => /^\s*(\*|\/\/|\/\*|#)/.test(line);
const fixedPortsIn = (path) =>
  readFileSync(path, "utf8")
    .split("\n")
    .flatMap((line, index) =>
      !isCommentLine(line) && FIXED_PORT.some((pattern) => pattern.test(line))
        ? [`${relative(REPO_DIR, path)}:${index + 1}`]
        : [],
    );

describe("the client's port", () => {
  it("is the one Vite announced, read through its colouring", () => {
    expect(
      announcedUrl(
        "\u001b[32m  ➜\u001b[39m  \u001b[1mLocal\u001b[22m:   \u001b[36mhttps://127.0.0.1:\u001b[1m41873\u001b[22m/\u001b[39m\n",
      ),
    ).toBe("https://127.0.0.1:41873");
    expect(announcedUrl("vite v5.4.21 building for production...\n")).toBeNull();
  });

  it("is picked by the system for every server a browser runner or a flow kind starts, so two jobs never share one", () => {
    const runners = [join(GAME_DIR, "scripts"), join(REPO_DIR, "scripts")]
      .flatMap(filesUnder)
      .filter((path) => /(?<!\.test)\.(mjs|js|ts|sh)$/.test(path));
    const commands = [join(GAME_DIR, "package.json"), join(REPO_DIR, "package.json"), join(REPO_DIR, "flow.toml")];
    expect([...runners, ...commands].flatMap(fixedPortsIn)).toEqual([]);
  });
});

describe("buildDirectoryFor", () => {
  it("gives every run its own build, so concurrent runs never replace each other's assets", () => {
    expect(buildDirectoryFor("/out/2026-10-14T18-00-00-000Z-spectator")).not.toBe(
      buildDirectoryFor("/out/2026-10-14T18-00-00-001Z-spectator"),
    );
  });
});

describe("the playtest command", () => {
  it("unwinds a SIGTERM during the build: summary written, its build process stopped, nothing left held", async () => {
    const root = mkdtempSync(join(tmpdir(), "playtest-cancelled-"));
    // A build that never ends on its own: only the run's unwind can stop it.
    const tools = mkdtempSync(join(tmpdir(), "playtest-stub-build-"));
    const stubBuild = join(tools, "endless-build.mjs");
    writeFileSync(stubBuild, "console.log(`stub build pid ${process.pid}`);\nsetInterval(() => {}, 1_000);\n");
    const buildLog = () => {
      const [run] = existsSync(root) ? readdirSync(root) : [];
      const log = run && join(root, run, "client.log");
      return log && existsSync(log) ? readFileSync(log, "utf8") : "";
    };

    const { code } = await runRunner(["--out", root, "--iterations", "1"], {
      env: { PLAYTEST_VITE_BIN: stubBuild },
      signalWhen: () => buildLog().includes("stub build pid"),
    });

    expect(code).toBe(1);
    const { summary } = onlyRunOf(root);
    expect(summary.failure.stage).toBe("starting the client");
    expect(summary.failure.cancelled).toBe("SIGTERM");
    expect(summary.released).toEqual({ failures: [], stillHeld: [] });
    const buildPid = Number(/stub build pid (\d+)/.exec(buildLog())[1]);
    expect(() => process.kill(buildPid, 0)).toThrow();
    rmSync(root, { recursive: true });
    rmSync(tools, { recursive: true });
  }, 30_000);
});
