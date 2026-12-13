import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SEASON_ENDING_TIMING, useSeasonEndingStore } from "./use-season-ending-store";

const ending = () => useSeasonEndingStore.getState();
const { still, stillAtMost, ring, clear, lineAlone } = SEASON_ENDING_TIMING;
const onTheMap = { mistCanBreak: true, landIsReady: true };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  useSeasonEndingStore.setState({ gameId: null, phase: "playing" });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const playUntilWon = (view = onTheMap) => {
  ending().observe(1, false, view);
  ending().observe(1, true, view);
};
const framesPass = (seconds: number, view = onTheMap) => {
  vi.advanceTimersByTime(seconds * 1_000);
  ending().observe(1, true, view);
};

it("holds the mist a second, breaks it, then is over", () => {
  playUntilWon();
  expect(ending().phase).toBe("mistHolds");
  framesPass(still - 0.1);
  expect(ending().phase).toBe("mistHolds");
  framesPass(0.1);
  expect(ending().phase).toBe("mistBreaks");
  framesPass(ring + clear - 0.1);
  expect(ending().phase).toBe("mistBreaks");
  framesPass(0.1);
  expect(ending().phase).toBe("over");
});

it("holds the mist until the land under it is drawn, and never past its longest wait", () => {
  const loading = { mistCanBreak: true, landIsReady: false };
  playUntilWon(loading);
  framesPass(still + 1, loading);
  expect(ending().phase).toBe("mistHolds");
  framesPass(0);
  expect(ending().phase).toBe("mistBreaks");

  useSeasonEndingStore.setState({ gameId: null, phase: "playing" });
  playUntilWon(loading);
  framesPass(stillAtMost, loading);
  expect(ending().phase).toBe("mistBreaks");
});

it("shows the line alone where no mist can break", () => {
  playUntilWon({ mistCanBreak: false, landIsReady: false });
  expect(ending().phase).toBe("lineAlone");
  vi.advanceTimersByTime(lineAlone * 1_000);
  expect(ending().phase).toBe("over");
});

it("plays nothing for who opens a season already won", () => {
  ending().observe(1, true, onTheMap);
  expect(ending().phase).toBe("over");
});

it("waits for a hidden tab to be looked at", () => {
  const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  playUntilWon();
  expect(ending().phase).toBe("playing");
  visible.mockReturnValue("visible");
  ending().observe(1, true, onTheMap);
  expect(ending().phase).toBe("mistHolds");
});

it("is skipped once, and only while it plays", () => {
  expect(ending().finish()).toBe(false);
  playUntilWon();
  expect(ending().finish()).toBe(true);
  expect(ending().phase).toBe("over");
  expect(ending().finish()).toBe(false);
});

it("goes back to the season when the result is withdrawn, and can end again", () => {
  playUntilWon();
  ending().observe(1, false, onTheMap);
  expect(ending().phase).toBe("playing");
  vi.advanceTimersByTime((stillAtMost + ring + clear) * 1_000);
  expect(ending().phase).toBe("playing");
  ending().observe(1, true, onTheMap);
  expect(ending().phase).toBe("mistHolds");
});
