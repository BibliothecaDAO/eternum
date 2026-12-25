import { expect, it } from "vitest";

import { placeAround, placeUnder } from "./map-key-place";

const ROOM = { left: 12, top: 60, right: 348, bottom: 600 };
const KEY = { width: 160, height: 90 };
const SPIRE = { foot: { x: 100, y: 300 }, halfWidth: 40, above: 60, below: 20 };

it("stands a key under its army, and none where something stands there or the map ends", () => {
  const army = { x: 150, y: 260, width: 60, height: 80 };
  const key = { width: 100, height: 36 };
  expect(placeUnder(army, key, [], ROOM)).toEqual({ x: 130, y: 344, way: "below" });
  expect(placeUnder(army, key, [{ x: 200, y: 370, width: 60, height: 60 }], ROOM)).toBeNull();
  expect(placeUnder({ ...army, y: 500 }, key, [], ROOM)).toBeNull();
});

it("stands a key on the Spire's side with room, clear of the army beside it", () => {
  expect(placeAround(SPIRE, KEY, [], ROOM)).toEqual({ x: 144, y: 235, way: "right" });
  const army = { x: 150, y: 260, width: 60, height: 80 };
  expect(placeAround(SPIRE, KEY, [army], ROOM)?.way).toBe("above");
  expect(placeAround({ ...SPIRE, foot: { x: 260, y: 300 } }, KEY, [], ROOM)?.way).toBe("left");
});

it("stands a key under the army's plate when every side of the Spire covers the army or leaves the map", () => {
  const spire = { ...SPIRE, foot: { x: 180, y: 130 } };
  const army = { x: 120, y: 160, width: 80, height: 90 };
  const wide = { width: 248, height: 92 };
  expect(placeAround(spire, wide, [army], ROOM, undefined, army)).toEqual({ x: 36, y: 254, way: "under-army" });
  expect(placeAround(spire, wide, [army], ROOM)?.way).toBe("below");
});

it("keeps a key on its side while that side stays clear, and shows none past the map's edge", () => {
  const spire = { ...SPIRE, foot: { x: 180, y: 300 } };
  expect(placeAround(spire, KEY, [], ROOM)?.way).toBe("above");
  expect(placeAround(spire, KEY, [], ROOM, "below")?.way).toBe("below");
  expect(placeAround(spire, KEY, [{ x: 150, y: 330, width: 60, height: 60 }], ROOM, "below")?.way).toBe("above");
  expect(placeAround({ ...SPIRE, foot: { x: 100, y: 900 } }, KEY, [], ROOM)).toBeNull();
});
