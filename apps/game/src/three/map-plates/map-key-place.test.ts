import { expect, it } from "vitest";

import { placeAtArmy, placeAtPlace } from "./map-key-place";

const room = { left: 12, top: 60, right: 348, bottom: 600 };
const size = { width: 160, height: 90 };
const SPIRE = { x: 60, y: 240, width: 80, height: 80 };
const MIDDLE_SPIRE = { ...SPIRE, x: 140 };

it("stands an army's key under it, beside it where something stands there, and none where no side is clear", () => {
  const army = { x: 150, y: 260, width: 60, height: 80 };
  const key = { width: 100, height: 36 };
  const under = { x: 140, y: 360, width: 80, height: 80 };
  expect(placeAtArmy(army, { size: key, taken: [], room })).toEqual({ x: 130, y: 344, way: "below" });
  expect(placeAtArmy(army, { size: key, taken: [under], room })).toEqual({ x: 214, y: 282, way: "right" });
  expect(placeAtArmy({ ...army, y: 500 }, { size: key, taken: [], room })?.way).toBe("right");
  const around = { x: 20, y: 200, width: 320, height: 300 };
  expect(placeAtArmy(army, { size: key, taken: [around], room })).toBeNull();
});

it("slides a key beside an army up from the map's foot while the army stands in the open map, and drops it once the army has left", () => {
  const key = { size: { width: 160, height: 74 }, taken: [], room: { left: 12, top: 60, right: 832, bottom: 314 } };
  const army = { x: 230, y: 180, width: 70, height: 90 };
  expect(placeAtArmy(army, key)).toEqual({ x: 304, y: 188, way: "right" });
  expect(placeAtArmy({ ...army, y: 250 }, key)).toEqual({ x: 304, y: 240, way: "right" });
  expect(placeAtArmy({ ...army, y: 20 }, key)).toEqual({ x: 185, y: 114, way: "below" });
  expect(placeAtArmy({ ...army, y: 314 }, key)).toBeNull();
});

it("stands a key on the first side of its place that covers nothing one plays with", () => {
  const right = { x: 150, y: 260, width: 60, height: 60 };
  const above = { x: 100, y: 150, width: 60, height: 60 };
  expect(placeAtPlace(SPIRE, { size, taken: [], room })).toEqual({ x: 144, y: 235, way: "right" });
  expect(placeAtPlace(SPIRE, { size, taken: [right], room })?.way).toBe("above");
  expect(placeAtPlace(SPIRE, { size, taken: [right, above], room })).toEqual({ x: 20, y: 324, way: "below" });
  expect(placeAtPlace({ ...SPIRE, x: 220 }, { size, taken: [], room })?.way).toBe("left");
});

it("stands a key under the army's plate when no side of its place is clear, beside the army where a unit stands there, and none over either", () => {
  const spire = { ...MIDDLE_SPIRE, y: 70 };
  const army = { x: 120, y: 160, width: 80, height: 90 };
  const wide = { width: 248, height: 92 };
  expect(placeAtPlace(spire, { size: wide, taken: [army], room }, { army })).toEqual({
    x: 36,
    y: 254,
    way: "at-army",
  });
  expect(placeAtPlace(spire, { size: wide, taken: [army], room })).toBeNull();
  const underIt = { x: 130, y: 270, width: 80, height: 80 };
  expect(placeAtPlace(spire, { size: wide, taken: [army, underIt], room }, { army })).toBeNull();
  const leftArmy = { ...army, x: 20 };
  const onEverySide = [
    { x: 60, y: 60, width: 20, height: 60 },
    { x: 225, y: 60, width: 40, height: 130 },
  ];
  const small = { width: 100, height: 92 };
  expect(
    placeAtPlace(
      spire,
      { size: small, taken: [leftArmy, { ...underIt, x: 20 }, ...onEverySide], room },
      { army: leftArmy },
    ),
  ).toEqual({ x: 104, y: 159, way: "at-army" });
  const low = { ...army, y: 440 };
  const besideLow = { ...MIDDLE_SPIRE, y: 420, height: 170 };
  const above = { x: 100, y: 350, width: 60, height: 60 };
  expect(placeAtPlace(besideLow, { size: wide, taken: [low, above], room }, { army: low })).toBeNull();
});

it("keeps a key on its side while that side stays clear, and shows none past the map's edge", () => {
  const under = { x: 150, y: 330, width: 60, height: 60 };
  expect(placeAtPlace(MIDDLE_SPIRE, { size, taken: [], room })?.way).toBe("above");
  expect(placeAtPlace(MIDDLE_SPIRE, { size, taken: [], room }, { held: "below" })?.way).toBe("below");
  expect(placeAtPlace(MIDDLE_SPIRE, { size, taken: [under], room }, { held: "below" })?.way).toBe("above");
  expect(placeAtPlace({ ...SPIRE, y: 840 }, { size, taken: [], room })).toBeNull();
});
