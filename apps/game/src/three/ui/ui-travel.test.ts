import { Travel } from "../launcher/travel";
import { coverMap, mapCover } from "../map-veil";
import type { Mesh, RenderTarget } from "three";
import { expect, it, vi } from "vitest";

import { UiTravel } from "./ui-travel";

const REST = { mist: 0, fade: 0, words: 1, wordsStay: false, drift: 0, leftBehind: 0 };

const drawnBy = () => {
  const travel = new UiTravel();
  const drawn: [width: number, height: number][] = [];
  const draw = (_cloud: Mesh, { width, height }: RenderTarget) => void drawn.push([width, height]);
  travel.resize({ width: 360, height: 780 });
  return { travel, drawn, show: (look: Partial<typeof REST>) => travel.show({ ...REST, ...look }, draw) };
};

it("draws the mist at half the page's size, and only while it covers something", () => {
  const { travel, drawn, show } = drawnBy();
  show({ drift: 1 });
  expect([travel.mist.visible, drawn]).toEqual([false, []]);
  show({ mist: 0.5, drift: 2 });
  show({ mist: 1, drift: 3 });
  expect([travel.mist.visible, drawn]).toEqual([
    true,
    [
      [180, 390],
      [180, 390],
    ],
  ]);
});

it("draws a mist that stands still once, and again when the page changes size", () => {
  const { travel, drawn, show } = drawnBy();
  for (const fade of [0.3, 0.6, 1]) show({ fade });
  expect(drawn).toHaveLength(1);
  travel.resize({ width: 780, height: 360 });
  show({ fade: 1 });
  expect(drawn).toEqual([
    [180, 390],
    [390, 180],
  ]);
});

it("lays the picture that was left over the new one while it goes, with no mist", () => {
  const { travel, drawn, show } = drawnBy();
  show({ leftBehind: 0.5 });
  expect([travel.leftBehind.visible, travel.mist.visible, drawn]).toEqual([true, false, []]);
  show({ leftBehind: 0 });
  expect(travel.leftBehind.visible).toBe(false);
});

it("covers the map with the travel mist while the HUD stays visible", async () => {
  vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
  const { travel, show, drawn } = drawnBy();
  try {
    const flight = new Travel(() => false);
    const reduced = new Travel(() => true);
    flight.cut();
    reduced.cut();
    const closing = coverMap(1, 350);
    await vi.advanceTimersByTimeAsync(175);
    expect(flight.withCover(mapCover())).toEqual({ ...REST, mist: 0.5 });
    await vi.advanceTimersByTimeAsync(175);
    await closing;
    expect(reduced.withCover(mapCover())).toEqual({ ...REST, fade: 1 });
    const closed = flight.withCover(mapCover());
    expect(closed).toEqual({ ...REST, mist: 1 });
    show(closed);
    expect([travel.mist.visible, drawn]).toEqual([true, [[180, 390]]]);
    const opening = coverMap(0, 450);
    await vi.advanceTimersByTimeAsync(450);
    await opening;
    show(flight.withCover(mapCover()));
    expect(travel.mist.visible).toBe(false);
  } finally {
    void coverMap(0, 0);
    travel.dispose();
    vi.useRealTimers();
  }
});
