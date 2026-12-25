import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { areFightFiguresHeld, holdFightFigures, letGoOfAllFights, onceFightIsShown, takeFightHold } from "./fight-hold";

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

it("holds a fight that has begun until its own blow, however late the chain answered", () => {
  const { chainSettled } = holdFightFigures([KNIGHT]);
  vi.advanceTimersByTime(60_000);
  expect(areFightFiguresHeld(KNIGHT)).toBe(true);
  chainSettled();
  const blowLands = takeFightHold(KNIGHT);
  vi.advanceTimersByTime(60_000);
  expect(areFightFiguresHeld(KNIGHT)).toBe(true);
  blowLands();
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});

it("tells a result once both fighters are shown, and at once when nobody watches", () => {
  const told: string[] = [];
  holdFightFigures([KNIGHT, TROLL]);
  onceFightIsShown([KNIGHT, TROLL], () => told.push("watched"));
  takeFightHold(TROLL)();
  expect(told).toEqual([]);
  takeFightHold(KNIGHT)();
  expect(told).toEqual(["watched"]);

  holdFightFigures([KNIGHT]);
  onceFightIsShown([KNIGHT], () => told.push("left the map"));
  letGoOfAllFights();
  onceFightIsShown([KNIGHT], () => told.push("elsewhere"));
  expect(told).toEqual(["watched", "left the map", "elsewhere"]);
});

it("lets go by itself when no fight answers a settled press", () => {
  holdFightFigures([KNIGHT]).chainSettled();
  vi.advanceTimersByTime(5_000);
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});
