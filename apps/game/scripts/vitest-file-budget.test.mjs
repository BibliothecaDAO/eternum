import { afterEach, describe, expect, it, vi } from "vitest";
import { FileTimeBudget } from "./vitest-file-budget.mjs";

const ranFor = (name, duration) => ({ name, result: duration === undefined ? undefined : { state: "pass", duration } });

describe("the test files' time budget", () => {
  const exitCodeBefore = process.exitCode;
  afterEach(() => {
    process.exitCode = exitCodeBefore;
    vi.restoreAllMocks();
  });

  it("fails the run and names each file that took longer than 30 s, with its time", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    new FileTimeBudget().onFinished([
      ranFor("src/fast.test.ts", 29_999),
      ranFor("src/slow.test.ts", 324_000),
      ranFor("src/edge.test.ts", 30_001),
      ranFor("src/skipped.test.ts", undefined),
    ]);
    expect(process.exitCode).toBe(1);
    expect(error).toHaveBeenCalledOnce();
    expect(error.mock.calls[0][0].split("\n").filter((line) => line.startsWith("  "))).toEqual([
      "  src/slow.test.ts took 324.0 s",
      "  src/edge.test.ts took 30.0 s",
    ]);
  });

  it("leaves a run whose files each took 30 s or less as it was", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    new FileTimeBudget().onFinished([ranFor("src/fast.test.ts", 30_000)]);
    expect(process.exitCode).toBe(exitCodeBefore);
    expect(error).not.toHaveBeenCalled();
  });
});
