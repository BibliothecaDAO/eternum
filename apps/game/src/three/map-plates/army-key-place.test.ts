import { expect, it } from "vitest";

import { placeAtArmy } from "./army-key-place";

const ROOM = { left: 0, top: 100, right: 400, bottom: 700 };
const SIZE = { width: 200, height: 80 };
const armyAt = (x: number, y: number) => ({ x, y, width: 60, height: 60 });
const place = (army: ReturnType<typeof armyAt>, taken: Parameters<typeof placeAtArmy>[1]["taken"] = []) =>
  placeAtArmy(army, { size: SIZE, taken, room: ROOM });

it("stands under its army, centred on it", () => {
  expect(place(armyAt(170, 300))).toEqual({ x: 100, y: 364 });
});

it("goes above an army with something under it and no room beside it", () => {
  expect(place(armyAt(170, 300), [{ x: 150, y: 370, width: 100, height: 60 }])).toEqual({ x: 100, y: 216 });
});

it("stays whole on the open map for an army at its edge", () => {
  expect(place(armyAt(-20, 400))).toEqual({ x: 0, y: 464 });
});

it("still stands where every side is taken, over the least", () => {
  const crowd = [
    { x: 0, y: 360, width: 400, height: 100 },
    { x: 0, y: 200, width: 400, height: 90 },
    { x: 235, y: 290, width: 165, height: 80 },
  ];
  expect(place(armyAt(170, 300), crowd)).toEqual({ x: 0, y: 290 });
});

it("goes with an army that has left the open map", () => {
  expect(place(armyAt(170, 720))).toBeNull();
  expect(place(armyAt(460, 300))).toBeNull();
});
