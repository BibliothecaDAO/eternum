import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { UiPressFall } from "./ui-press-fall";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance"] });
});
afterEach(() => {
  vi.useRealTimers();
});

it("falls whole at once, comes back over a moment, and asks for its last drawing", () => {
  const fall = new UiPressFall(() => false);
  expect(fall.depthOf("play", true)).toBe(1);
  fall.letGo("play");
  expect(fall.depthOf("play", false)).toBe(1);
  vi.advanceTimersByTime(75);
  expect(fall.depthOf("play", false)).toBeCloseTo(0.25);
  expect(fall.settle()).toBe(true);
  vi.advanceTimersByTime(150);
  expect(fall.depthOf("play", false)).toBe(0);
  expect([fall.settle(), fall.settle()]).toEqual([true, false]);
});

it("comes back at once for a player who wants no movement", () => {
  const fall = new UiPressFall(() => true);
  fall.letGo("play");
  expect([fall.depthOf("play", true), fall.depthOf("play", false), fall.settle()]).toEqual([1, 0, false]);
});
