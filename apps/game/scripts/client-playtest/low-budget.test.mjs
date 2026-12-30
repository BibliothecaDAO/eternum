import { describe, expect, it } from "vitest";

import { drawnWithin, lowBudgetSteps } from "./steps/low-budget.mjs";

const played = (frames) => ({
  window: { from: 0, to: 20_000 },
  probe: {
    frames: frames.map(({ at }) => at),
    draws: frames.map(({ draws }) => draws),
    vertices: frames.map(({ triangles }) => triangles * 3),
  },
});
const budget = { triangles: 1_000, draws: 10 };

describe("a place's budget at Low", () => {
  it("weighs the middle frame drawn at rest, not the way in nor a frame that drew nothing", () => {
    const wayIn = Array.from({ length: 9 }, (_, index) => ({ at: index * 1_000, draws: 90, triangles: 9_000 }));
    const frames = [
      ...wayIn,
      { at: 16_100, draws: 8, triangles: 900 },
      { at: 17_000, draws: 0, triangles: 0 },
      { at: 18_000, draws: 9, triangles: 950 },
      { at: 19_000, draws: 40, triangles: 5_000 },
    ];
    expect(drawnWithin(budget, played(frames))).toMatchObject({ status: "completed", draws: 9, triangles: 950 });
  });

  it("fails a place too heavy at rest, however light its way in", () => {
    const wayIn = Array.from({ length: 9 }, (_, index) => ({ at: index * 1_000, draws: 5, triangles: 500 }));
    expect(drawnWithin(budget, played([...wayIn, { at: 18_000, draws: 12, triangles: 3_000 }]))).toMatchObject({
      status: "failed",
      triangles: 3_000,
      draws: 12,
      budget,
    });
  });

  it.each([
    ["triangles", { at: 18_000, draws: 5, triangles: 1_001 }],
    ["draws", { at: 18_000, draws: 11, triangles: 500 }],
  ])("fails over its %s", (_, { at, ...drawn }) => {
    expect(drawnWithin(budget, played([{ at, ...drawn }]))).toMatchObject({ status: "failed", ...drawn, budget });
  });

  it("never weighs the map as the Realm, nor passes a way back the map did not answer", () => {
    const light = played([{ at: 18_000, draws: 5, triangles: 500 }]);
    const drawing = (scene, place) => ({
      ...light,
      seen: { playable: true, scene, rendered: scene, drawnMsAgo: 10, place },
    });
    const verdict = (name, context) =>
      lowBudgetSteps(async () => ({}), {})
        .find((step) => step.name === name)
        .verify(context).status;

    expect(verdict("low-budget-realm", drawing("hex", "Realm"))).toBe("completed");
    expect(verdict("low-budget-realm", drawing("map", "Map"))).toBe("failed");
    expect(verdict("map-from-realm", drawing("map", "Map"))).toBe("completed");
    expect(verdict("map-from-realm", drawing("hex", "Realm"))).toBe("failed");
  });

  it("fails when nothing was drawn", () => {
    expect(drawnWithin(budget, played([])).status).toBe("failed");
  });
});
