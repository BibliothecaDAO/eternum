// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PROCESS_INTERVAL_MS } from "@bibliothecadao/eternum/automation";
import {
  computeNextEligibleMs,
  computePostPassSchedulerUpdate,
  computeScheduleDelayMs,
  shouldAdvanceSchedulerBookkeeping,
} from "./automation-scheduler";
import { nonEmpty } from "@/testing/non-empty";

describe("computeNextEligibleMs", () => {
  it("picks the later of (lastRun + interval) and automationEnabledAt", () => {
    const lastRun = 1_000;
    const enabledAt = 5_000;
    expect(computeNextEligibleMs(lastRun, enabledAt)).toBe(Math.max(lastRun + PROCESS_INTERVAL_MS, enabledAt));
  });

  it("defaults to lastRun + interval when enable-gate is in the past", () => {
    const lastRun = 100_000;
    expect(computeNextEligibleMs(lastRun, 0)).toBe(lastRun + PROCESS_INTERVAL_MS);
  });

  it("honours a future enable-gate even when lastRun is recent", () => {
    const lastRun = 0;
    const enabledAt = lastRun + PROCESS_INTERVAL_MS + 10_000;
    expect(computeNextEligibleMs(lastRun, enabledAt)).toBe(enabledAt);
  });
});

it("computeScheduleDelayMs holds to each of its rules", () => {
  const cases: [string, Parameters<typeof computeScheduleDelayMs>, unknown][] = [
    ["aligns to the next whole-second boundary", [1_700_000_000_250], 750],
    ["applies a 250ms minimum floor when already near the boundary", [1_700_000_000_999], 250],
    ["returns 1000 at an exact whole second", [1_700_000_000_000], 1000],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(computeScheduleDelayMs(...input), rule).toEqual(expected);
  }
});

describe("shouldAdvanceSchedulerBookkeeping", () => {
  it("only advances when the pass ran and no prune happened mid-flight", () => {
    expect(shouldAdvanceSchedulerBookkeeping(true, false)).toBe(true);
    expect(shouldAdvanceSchedulerBookkeeping(true, true)).toBe(false);
    expect(shouldAdvanceSchedulerBookkeeping(false, false)).toBe(false);
    expect(shouldAdvanceSchedulerBookkeeping(false, true)).toBe(false);
  });
});

describe("computePostPassSchedulerUpdate", () => {
  it("sets lastRun to now and enableAt/nextRun to now + interval", () => {
    const nowMs = 10_000;
    expect(computePostPassSchedulerUpdate(nowMs)).toEqual({
      lastRunMs: nowMs,
      automationEnabledAtMs: nowMs + PROCESS_INTERVAL_MS,
      nextRunMs: nowMs + PROCESS_INTERVAL_MS,
    });
  });
});
