import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  areFightFiguresHeld,
  holdFightFigures,
  letGoOfAllFights,
  onceFightIsShown,
  takeFightHold,
  useFightHoldStore,
} from "./fight-hold";

const [KNIGHT, TROLL, RIVAL] = [201, 710, 305];
const ATTACK = [KNIGHT, TROLL] as const;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  letGoOfAllFights();
  vi.runAllTimers();
  vi.useRealTimers();
});

it("holds both fighters' figures from the press, each until its own blow", () => {
  holdFightFigures(ATTACK);
  takeFightHold(TROLL, ATTACK, true)();
  expect([KNIGHT, TROLL].map(areFightFiguresHeld)).toEqual([true, false]);
  takeFightHold(KNIGHT, ATTACK, true)();
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});

it("keeps a second attack held when the first one's blow lands", () => {
  holdFightFigures(ATTACK);
  holdFightFigures(ATTACK);
  takeFightHold(KNIGHT, ATTACK, true)();
  expect(areFightFiguresHeld(KNIGHT)).toBe(true);
  takeFightHold(KNIGHT, ATTACK, true)();
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});

it("keeps the player's own attack held through a rival's fight on the same army", () => {
  holdFightFigures(ATTACK);
  takeFightHold(KNIGHT, [RIVAL, KNIGHT], true)();
  expect(areFightFiguresHeld(KNIGHT)).toBe(true);
  takeFightHold(KNIGHT, ATTACK, true)();
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});

it("holds the figures of a fight nobody pressed from its battle to its blow, and says whose fight it is", () => {
  const told: string[] = [];
  const ambush = [TROLL, KNIGHT] as const;
  const blowsLand = [takeFightHold(TROLL, ambush, true), takeFightHold(KNIGHT, ambush, true)];
  const rivalsBlow = takeFightHold(RIVAL, [RIVAL, 999], false);
  onceFightIsShown(ambush, () => told.push("ambush"));
  vi.advanceTimersByTime(60_000);
  expect(told).toEqual([]);
  const owned = () => useFightHoldStore.getState().presses.filter(({ isOwn }) => isOwn).length;
  expect(owned()).toBe(2);
  blowsLand.forEach((lands) => lands());
  expect(told).toEqual(["ambush"]);
  expect(owned()).toBe(0);
  expect(areFightFiguresHeld(RIVAL)).toBe(true);
  rivalsBlow();
  expect(areFightFiguresHeld(RIVAL)).toBe(false);
});

it("holds a fight that has begun until its own blow, however late the chain answered", () => {
  const { chainSettled } = holdFightFigures(ATTACK);
  vi.advanceTimersByTime(60_000);
  expect(areFightFiguresHeld(KNIGHT)).toBe(true);
  chainSettled();
  const blowLands = takeFightHold(KNIGHT, ATTACK, true);
  vi.advanceTimersByTime(60_000);
  expect(areFightFiguresHeld(KNIGHT)).toBe(true);
  blowLands();
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});

it("tells a result once both fighters are shown, and at once when nobody watches", () => {
  const told: string[] = [];
  holdFightFigures(ATTACK);
  onceFightIsShown([KNIGHT, TROLL], () => told.push("watched"));
  takeFightHold(TROLL, ATTACK, true)();
  expect(told).toEqual([]);
  takeFightHold(KNIGHT, ATTACK, true)();
  expect(told).toEqual(["watched"]);

  holdFightFigures(ATTACK);
  onceFightIsShown([KNIGHT], () => told.push("left the map"));
  letGoOfAllFights();
  onceFightIsShown([KNIGHT], () => told.push("elsewhere"));
  expect(told).toEqual(["watched", "left the map", "elsewhere"]);
});

it("lets go by itself when no fight answers a settled press", () => {
  holdFightFigures(ATTACK).chainSettled();
  vi.advanceTimersByTime(5_000);
  expect(areFightFiguresHeld(KNIGHT)).toBe(false);
});
