// @vitest-environment node
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const gameRoot = fileURLToPath(new URL("../..", import.meta.url));
const fixtures = fileURLToPath(new URL("./fixtures", import.meta.url));

/** Runs the fixtures through the client's vitest config on one worker, so each file follows another on it. */
const runFixturesOnOneWorker = (files = fixtures, ...options: string[]) => {
  const out = mkdtempSync(path.join(tmpdir(), "file-boundary-"));
  try {
    spawnSync(
      process.execPath,
      [
        path.join(gameRoot, "node_modules/vitest/vitest.mjs"),
        "run",
        files,
        ...options,
        "--maxWorkers=1",
        "--minWorkers=1",
        "--reporter=json",
        `--outputFile=${path.join(out, "report.json")}`,
      ],
      { cwd: gameRoot, env: { ...process.env, ETERNUM_FILE_BOUNDARY: "1", FILE_BOUNDARY_OUT: out }, encoding: "utf8" },
    );
    const report = JSON.parse(readFileSync(path.join(out, "report.json"), "utf8")) as {
      testResults: { name: string; status: string; message: string }[];
    };
    return {
      files: report.testResults.map(({ name, status, message }) => ({ file: path.basename(name), status, message })),
      lateLoadFinished: existsSync(path.join(out, "late-dependency-loaded")),
    };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
};

it("gives each file on a reused worker an empty performance timeline, ends a file once its loads have, and fails a file that leaves process changed", () => {
  const { files, lateLoadFinished } = runFixturesOnOneWorker();
  files.sort((a, b) => a.file.localeCompare(b.file));

  expect(lateLoadFinished).toBe(true);
  expect(files.map(({ file, status }) => [file, status])).toEqual([
    ["leaks-game-preload.test.ts", "failed"],
    ["leaves-a-load-running.test.ts", "passed"],
    ["leaves-process-changed.test.ts", "failed"],
    ["timeline-dom-a.test.ts", "passed"],
    ["timeline-dom-b.test.ts", "passed"],
    ["timeline-node-a.test.ts", "passed"],
    ["timeline-node-b.test.ts", "passed"],
  ]);
  expect(files[0].message).toContain("@/game-entry-preload");
  expect(files[2].message).toContain("process.env.FILE_BOUNDARY_LEFT");
  expect(files[2].message).toContain('a "file-boundary-left" listener on process');
}, 60_000);

it("refuses a page in a pool where its timers would outlive it", () => {
  const { files } = runFixturesOnOneWorker(path.join(fixtures, "timeline-dom-a.test.ts"), "--pool=threads");

  expect(files.map(({ file, status }) => [file, status])).toEqual([["timeline-dom-a.test.ts", "failed"]]);
  expect(files[0].message).toContain("PAGE_TEST_FILES");
}, 60_000);
