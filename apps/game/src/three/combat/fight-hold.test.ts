import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { areFightFiguresHeld, holdFightFigures, takeFightHold } from "./fight-hold";

const [KNIGHT, TROLL] = [201, 710];

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

it("holds both fighters' figures from the press, each until its own blow", () => {
  holdFightFigures([KNIGHT, TROLL]);
  takeFightHold(TROLL)();
  expect([KNIGHT, TROLL].map(areFightFiguresHeld)).toEqual([true, false]);
  takeFightHold(KNIGHT)();
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});

it("keeps a second attack held when the first one's blow lands", () => {
  holdFightFigures([KNIGHT]);
  holdFightFigures([KNIGHT]);
  takeFightHold(KNIGHT)();
  expect(areFightFiguresHeld(KNIGHT)).toBe(true);
  takeFightHold(KNIGHT)();
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});

it("lets go by itself when no fight answers the press", () => {
  holdFightFigures([KNIGHT]);
  vi.advanceTimersByTime(5_000);
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});
