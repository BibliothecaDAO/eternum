import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { UiLayout } from "./ui-layout";
import { MIST_SECONDS, UiMistMemory } from "./ui-mist-memory";
import { mistLookOf } from "./ui-mist-look";
import { column, type UiPaint } from "./ui-node";

const PANEL: UiPaint = { radius: 6, mist: { tint: "hollow", on: "panel" } };
const BUTTON: UiPaint = { radius: 6, mist: { tint: "gold", on: "button" } };
const START = 100;

const placedWith = (...paints: UiPaint[]) =>
  new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(column(paints.map((paint, index) => column([], { key: `box-${index}`, height: 40, paint }))), 0, 0, 300, 200);

const at = (seconds: number) => vi.setSystemTime((START + seconds) * 1000);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "performance"], now: 0 });
  at(0);
});
afterEach(() => {
  vi.useRealTimers();
});

it("covers a panel with mist as it opens, and asks for one new drawing once it stands clear", () => {
  const mists = new UiMistMemory(() => false);
  const root = placedWith(PANEL);
  const { id } = root.children[0]!;
  mists.settle();
  mists.follow(root);
  expect(mists.shownOn(id, PANEL, "rest")?.over).not.toBeNull();
  vi.advanceTimersByTime((MIST_SECONDS.opens / 2) * 1000);
  expect(mists.settle()).toBe(false);
  vi.advanceTimersByTime(MIST_SECONDS.opens * 1000);
  expect(mists.shownOn(id, PANEL, "rest")?.over).toBeNull();
  expect(mists.settle()).toBe(true);
  expect(mists.settle()).toBe(false);
});

it("leaves mist where a panel closed, then nothing, and none where a button went", () => {
  const mists = new UiMistMemory(() => false);
  mists.follow(placedWith(PANEL, BUTTON));
  mists.follow(placedWith());
  expect(mists.closing.map(({ y, height }) => ({ y, height }))).toEqual([{ y: 0, height: 40 }]);
  vi.advanceTimersByTime(MIST_SECONDS.closes * 1000 + 1);
  expect(mists.settle()).toBe(true);
  expect(mists.closing).toEqual([]);
});

it("brightens a button from where its light stands, and crosses it once as it is pointed at", () => {
  const mists = new UiMistMemory(() => false);
  const { id } = placedWith(BUTTON).children[0]!;
  const touch = (state: "rest" | "pointed" | "pressed") => mists.shownOn(id, BUTTON, state)!.behind.touch;
  expect(touch("rest")).toMatchObject({ from: 0, to: 0 });
  const pointed = touch("pointed");
  expect(pointed.to).toBeGreaterThan(0);
  expect(pointed.sweptAt).toBe(pointed.at);
  vi.advanceTimersByTime(MIST_SECONDS.touch * 1000);
  const pressed = touch("pressed");
  expect(pressed.from).toBeCloseTo(pointed.to);
  expect(pressed.to).toBe(1);
  expect(pressed.sweptAt).toBe(pointed.sweptAt);
});

it("stands still where the player asked for less motion: no opening, no closing, the light there at once", () => {
  const mists = new UiMistMemory(() => true);
  const root = placedWith(PANEL);
  const { id } = root.children[0]!;
  mists.follow(root);
  expect(mists.shownOn(id, PANEL, "rest")?.over).toBeNull();
  const { from, to } = mists.shownOn(id, BUTTON, "pressed")!.behind.touch;
  expect([from, to]).toEqual([1, 1]);
  mists.follow(placedWith());
  expect(mists.closing).toEqual([]);
});

it("lights only the main button at rest, and leaves the others dark until they are touched", () => {
  const atRest = (on: "button" | "main") => {
    const { light, firelit } = mistLookOf({ tint: "gold", on });
    return [light[3] > 0, firelit];
  };
  expect(atRest("main")).toEqual([true, true]);
  expect(atRest("button")).toEqual([false, false]);
});

it("burns only behind an object shown on its own", () => {
  const bursts = (["panel", "button", "main", "burst"] as const).filter(
    (on) => mistLookOf({ tint: "surface", on }).bursts,
  );
  expect(bursts).toEqual(["burst"]);
});

it("spreads a button's light past its edge, and keeps a panel's inside", () => {
  expect(mistLookOf({ tint: 1, on: "button" }).reach).toBeGreaterThan(0);
  expect(mistLookOf({ tint: 1, on: "panel" }).reach).toBe(0);
});
