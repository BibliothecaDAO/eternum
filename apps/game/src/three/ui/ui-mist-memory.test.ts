import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UiLayout } from "./ui-layout";
import { APP_LOOK } from "./ui-look";
import { MIST_SECONDS, UiMistMemory } from "./ui-mist-memory";
import { INSIDE_FOOT_LIGHT, VEIL_FOOT_LIGHT, VEIL_LIGHTENS } from "./ui-mist";
import { MIST_TINTS, mistLookOf } from "./ui-mist-look";
import { colorOf, column, type UiPaint } from "./ui-node";
import { MIST_HEX } from "@/tokens";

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
    const { deep, light } = mistLookOf({ tint: "gold", on });
    return [deep[3] > 0, light[3] > 0];
  };
  expect(atRest("main")).toEqual([false, true]);
  expect(atRest("button")).toEqual([false, false]);
});

it("burns only behind an object shown in its own window", () => {
  const flares = (["veil", "panel", "button", "main", "flare"] as const).filter(
    (on) => mistLookOf({ tint: "surface", on }).flares,
  );
  expect(flares).toEqual(["flare"]);
});

it("spreads a button's light past its edge, and keeps a panel's inside", () => {
  expect(mistLookOf({ tint: 1, on: "button" }).reach).toBeGreaterThan(0);
  expect(mistLookOf({ tint: 1, on: "panel" }).reach).toBe(0);
});

describe("the mist behind a window's words", () => {
  const WHITE = [1, 1, 1] as const;
  const channel = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const lightOf = ([red, green, blue]: readonly number[]) =>
    0.2126 * channel(red!) + 0.7152 * channel(green!) + 0.0722 * channel(blue!);
  const over = (top: readonly number[], share: number, under: readonly number[]) =>
    [0, 1, 2].map((at) => top[at]! * share + under[at]! * (1 - share));

  it.each(MIST_TINTS)("keeps words readable over a white ground in %s, at its lightest cloud", (tint) => {
    const { deep, light, glow } = mistLookOf({ tint, on: "veil" });
    const atItsFoot = over(glow, VEIL_FOOT_LIGHT, over(light, VEIL_LIGHTENS, deep));
    const lightest = over(atItsFoot, deep[3], WHITE);
    for (const words of [APP_LOOK.tone.ink, APP_LOOK.tone.muted])
      expect((lightOf(words) + 0.05) / (lightOf(lightest) + 0.05)).toBeGreaterThan(4.5);
  });

  it.each(MIST_TINTS)("keeps words readable inside a dark panel in %s, at its lightest cloud and foot", (tint) => {
    const { light, glow } = mistLookOf({ tint, on: "panel" });
    const misted = over(light, light[3], colorOf(MIST_HEX.surface.deep));
    const lightest = over(glow, INSIDE_FOOT_LIGHT, misted);
    for (const words of [APP_LOOK.tone.ink, APP_LOOK.tone.muted])
      expect((lightOf(words) + 0.05) / (lightOf(lightest) + 0.05)).toBeGreaterThan(4.5);
  });
});
