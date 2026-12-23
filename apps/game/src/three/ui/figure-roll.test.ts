import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FigureRoll, tickDurationMs } from "./figure-roll";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"] });
});
afterEach(() => {
  vi.useRealTimers();
});

it("shows a figure's first value at once and rolls to the next", () => {
  const roll = new FigureRoll(() => false);
  roll.follow(() => {});
  roll.aim("wheat", 100);
  expect(roll.shown("wheat")).toBe(100);
  roll.aim("wheat", 200, 1_000);
  vi.advanceTimersByTime(500);
  expect(roll.shown("wheat")).toBeCloseTo(193.75, 0);
  vi.advanceTimersByTime(600);
  expect(roll.shown("wheat")).toBe(200);
});

it("goes straight to the new value for a player who wants less motion", () => {
  const roll = new FigureRoll(() => true);
  const changed = vi.fn();
  roll.follow(changed);
  roll.aim("wheat", 0);
  roll.aim("wheat", 100);
  expect(roll.shown("wheat")).toBe(100);
  vi.advanceTimersByTime(100);
  expect(changed).toHaveBeenCalledTimes(1);
});

it("continues an interrupted roll from the number on screen", () => {
  const roll = new FigureRoll(() => false);
  roll.aim("wheat", 0);
  roll.aim("wheat", 100, 1_000);
  vi.advanceTimersByTime(500);
  const shown = roll.shown("wheat")!;
  roll.aim("wheat", 0, 1_000);
  expect(roll.shown("wheat")).toBe(shown);
});

it("calls its follower while a figure rolls, and rests after", () => {
  const roll = new FigureRoll(() => false);
  const changed = vi.fn();
  roll.follow(changed);
  roll.aim("wheat", 0);
  roll.aim("wheat", 10, 100);
  vi.advanceTimersByTime(300);
  const calls = changed.mock.calls.length;
  expect(calls).toBeGreaterThan(3);
  vi.advanceTimersByTime(300);
  expect(changed.mock.calls.length).toBe(calls);
});

it("finishes a roll whose follower is replaced halfway, as a redraw of the HUD replaces it", () => {
  const roll = new FigureRoll(() => false);
  const leave = roll.follow(() => {});
  roll.aim("wheat", 100);
  roll.aim("wheat", 200, 1_000);
  vi.advanceTimersByTime(300);
  leave();
  const drawn: (number | undefined)[] = [];
  roll.follow(() => drawn.push(roll.shown("wheat")));
  vi.advanceTimersByTime(1_000);
  expect(drawn.length).toBeGreaterThan(3);
  expect(drawn.at(-1)).toBe(200);
});

it("plays a landing once, however often it is told of it", () => {
  const roll = new FigureRoll(() => false);
  roll.play("landed", performance.now(), 1_000);
  const startedAt = performance.now();
  vi.advanceTimersByTime(1_000);
  roll.play("landed", startedAt, 1_000);
  expect(roll.shown("landed")).toBe(1);
});

describe("tickDurationMs", () => {
  it("rolls 300 + 150·log10(Δ) ms, clamped to 300–1,400", () => {
    expect(tickDurationMs(100, 1)).toBe(600);
    expect(Math.round(tickDurationMs(6_000, 1))).toBe(867);
    expect(tickDurationMs(1, 1)).toBe(300);
    expect(tickDurationMs(10 ** 12, 1)).toBe(1_400);
  });

  it("runs faster on a repeat", () => {
    expect(tickDurationMs(100, 0.5)).toBe(300);
  });
});
