import { describe, expect, it, vi } from "vitest";

import { commitManagerVisibilityDiffSliced, createManagerVisibilityDiff } from "./manager-visibility-diff";

interface Entity {
  id: number;
}

function createDiff(currentVisibleIds: number[], nextVisibleIds: number[], refreshExisting = false) {
  return createManagerVisibilityDiff({
    currentVisibleIds,
    nextVisibleEntities: nextVisibleIds.map((id) => ({ id })),
    getEntityId: (entity: Entity) => entity.id,
    refreshExisting,
  });
}

/** Every remove/add costs `unitMs` of fake time; the clock only moves when work happens. */
function createFakeClock(unitMs: number) {
  let nowMs = 0;
  return {
    now: () => nowMs,
    spend: () => {
      nowMs += unitMs;
    },
  };
}

function createSlicedHarness(
  diff: ReturnType<typeof createDiff>,
  options: { unitMs: number; isCurrent?: () => boolean },
) {
  const clock = createFakeClock(options.unitMs);
  const log: string[] = [];
  const sliceMs: number[] = [];
  const scheduledOwners: string[] = [];
  const commitVisibleIds = vi.fn();

  const result = commitManagerVisibilityDiffSliced({
    diff,
    getEntityId: (entity: Entity) => entity.id,
    isCurrent: options.isCurrent ?? (() => true),
    remove: (entityId) => {
      log.push(`remove:${entityId}`);
      clock.spend();
    },
    add: ({ id }) => {
      log.push(`add:${id}`);
      clock.spend();
    },
    commitVisibleIds,
    schedule: async (work, owner) => {
      scheduledOwners.push(owner);
      log.push("slice");
      return work();
    },
    owner: "manager:test-full-refresh",
    sliceBudgetMs: 6,
    now: clock.now,
    endSlice: (ms) => sliceMs.push(ms),
  });

  return { result, log, sliceMs, scheduledOwners, commitVisibleIds };
}

describe("sliced manager visibility diff", () => {
  it("refreshes a structure inside one slice: its remove and add never straddle a task boundary", async () => {
    const ids = Array.from({ length: 50 }, (_, index) => index + 1);
    const harness = createSlicedHarness(createDiff(ids, ids, true), { unitMs: 0.5 });

    await harness.result;

    const boundaries = harness.log.map((entry, index) => (entry === "slice" ? index : -1)).filter((index) => index > 0);
    boundaries.forEach((index) => {
      expect(harness.log[index - 1]).toMatch(/^add:/);
      expect(harness.log[index + 1]).toMatch(/^remove:/);
    });
    for (let index = 0; index < harness.log.length; index += 1) {
      const match = harness.log[index].match(/^remove:(\d+)$/);
      if (match) expect(harness.log[index + 1]).toBe(`add:${match[1]}`);
    }
  });
});
