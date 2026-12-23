import { expect, it, vi } from "vitest";

import { commitManagerVisibilityDiffSliced, createManagerVisibilityDiff } from "./manager-visibility-diff";

it("refreshes a structure inside one slice: its remove and add never straddle a task boundary", async () => {
  const ids = Array.from({ length: 50 }, (_, index) => index + 1);
  const slices: string[][] = [];
  const commitVisibleIds = vi.fn();
  let nowMs = 0;
  const work = (step: string) => {
    slices.at(-1)?.push(step);
    nowMs += 0.7;
  };

  await commitManagerVisibilityDiffSliced({
    diff: createManagerVisibilityDiff({
      currentVisibleIds: ids,
      nextVisibleEntities: ids.map((id) => ({ id })),
      getEntityId: ({ id }) => id,
      refreshExisting: true,
    }),
    getEntityId: ({ id }) => id,
    isCurrent: () => true,
    remove: (id) => work(`remove:${id}`),
    add: ({ id }) => work(`add:${id}`),
    commitVisibleIds,
    schedule: async (run) => {
      slices.push([]);
      return run();
    },
    owner: "manager:test-full-refresh",
    sliceBudgetMs: 6,
    now: () => nowMs,
  });

  expect(slices.flat()).toEqual(ids.flatMap((id) => [`remove:${id}`, `add:${id}`]));
  expect(slices.length).toBeGreaterThan(1);
  expect(slices.filter((steps) => steps.length % 2 === 1)).toEqual([]);
  expect(commitVisibleIds).toHaveBeenCalledTimes(1);
});
