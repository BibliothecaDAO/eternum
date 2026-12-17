import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileTimeBudget } from "./vitest-file-budget.mjs";

const ran = { result: { state: "pass" } };
const usedCpu = (name, cpuMs) => ({ name, meta: { cpuMs }, tasks: [ran] });

const gameRoot = fileURLToPath(new URL("..", import.meta.url));

const runFixturesSideBySide = () =>
  spawnSync(
    process.execPath,
    ["node_modules/vitest/vitest.mjs", "run", "--config", "scripts/file-budget-fixtures/vitest.config.mjs"],
    { cwd: gameRoot, env: { ...process.env, FILE_BUDGET_FIXTURES: "1", NO_COLOR: "1" }, encoding: "utf8" },
  );

describe("the test files' budget", () => {
  const exitCodeBefore = process.exitCode;
  afterEach(() => {
    process.exitCode = exitCodeBefore;
    vi.restoreAllMocks();
  });

  it("fails the run and names each file that used more than 30 s of CPU, with what it used", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    new FileTimeBudget().onFinished([
      usedCpu("src/fast.test.ts", 29_999),
      usedCpu("src/slow.test.ts", 324_000),
      usedCpu("src/edge.test.ts", 30_001),
      { name: "src/skipped.test.ts", meta: {}, tasks: [{ result: { state: "skip" } }] },
    ]);
    expect(process.exitCode).toBe(1);
    expect(error).toHaveBeenCalledOnce();
    expect(error.mock.calls[0][0].split("\n").filter((line) => line.startsWith("  "))).toEqual([
      "  src/slow.test.ts used 324.0 s",
      "  src/edge.test.ts used 30.0 s",
    ]);
  });

  it("leaves a run whose files each used 30 s of CPU or less as it was", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    new FileTimeBudget().onFinished([usedCpu("src/fast.test.ts", 30_000)]);
    expect(process.exitCode).toBe(exitCodeBefore);
    expect(error).not.toHaveBeenCalled();
  });

  it("fails a file whose tests ran with no CPU time counted, rather than passing it unmeasured", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    new FileTimeBudget().onFinished([{ name: "src/unmeasured.test.ts", meta: {}, tasks: [ran] }]);
    expect(process.exitCode).toBe(1);
    expect(error.mock.calls[0][0]).toContain(
      "src/unmeasured.test.ts ran with no CPU time counted: add scripts/vitest-file-cpu.setup.mjs to its setupFiles",
    );
  });

  it("refuses a file that works the CPU past the budget, and does not count a file that only waits, run side by side", () => {
    const run = runFixturesSideBySide();
    const over = run.stderr.split("\n").filter((line) => line.startsWith("  "));
    const sleptMs = Number(run.stdout.match(/sleeping\.test\.mjs \(1 test\) (\d+)ms/)?.[1]);

    expect(sleptMs).toBeGreaterThan(1_000);
    expect(run.status).toBe(1);
    expect(over).toEqual([expect.stringMatching(/^ {2}busy\.test\.mjs used 1\.\d s$/)]);
  }, 60_000);
});
