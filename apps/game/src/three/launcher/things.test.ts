import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { standThings } from "./things";

const soundPoint = vi.fn();
beforeEach(() => vi.useFakeTimers({ toFake: ["performance"] }));
afterEach(() => {
  vi.useRealTimers();
  soundPoint.mockClear();
});

const SCREEN = { width: 1000, height: 1000, phone: false };
const POSE = { target: [0, 0, 0], distance: 20, tilt: 90, turn: 0, fov: 50 } as const;

const boxAt = (x: number, z: number) => {
  const box = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial());
  box.position.set(x, 0, z);
  return box;
};

it("answers a point with the nearest place under it, and open sea with none", () => {
  const things = standThings(
    new Scene(),
    new Map([
      ["castle", [boxAt(0, 0)]],
      ["shop", [boxAt(0, 6)]],
      ["season", [boxAt(6, 0)]],
    ]),
    soundPoint,
  );
  const at = (x: number, y: number) => things.at(x, y, POSE, SCREEN);
  expect(at(500, 500)).toBe("shop");
  expect(at(820, 500)).toBe("season");
  expect(at(100, 100)).toBeNull();
  things.dispose();
});

const standTwo = () => {
  const things = standThings(
    new Scene(),
    new Map([
      ["castle", [boxAt(0, 0)]],
      ["shop", [boxAt(0, 6)]],
    ]),
    soundPoint,
  );
  things.advance(0.016, POSE);
  return things;
};

it("sounds once as the pointer comes on a thing, not while it stays or trembles at its edge", () => {
  const things = standTwo();
  const pointFor = (name: "castle" | "shop" | null) => {
    things.point(name);
    things.advance(0.016, POSE);
    vi.advanceTimersByTime(16);
    return soundPoint.mock.calls.length;
  };
  expect([pointFor("castle"), pointFor("castle")]).toEqual([1, 1]);
  expect([pointFor(null), pointFor("castle"), pointFor(null), pointFor("castle")]).toEqual([1, 1, 1, 1]);
  expect(pointFor("shop")).toBe(2);
  pointFor(null);
  vi.advanceTimersByTime(1000);
  expect(pointFor("shop")).toBe(3);
  things.dispose();
});

it("stays silent under a finger, and while the camera flies", () => {
  const things = standTwo();
  things.light("castle");
  things.advance(0.016, POSE);
  things.light(null);
  things.point("shop");
  things.advance(0.016, { ...POSE, distance: 18 });
  things.advance(0.016, { ...POSE, distance: 18 });
  expect(soundPoint.mock.calls).toEqual([]);
  things.point("castle");
  things.advance(0.016, { ...POSE, distance: 18 });
  expect(soundPoint.mock.calls).toEqual([[]]);
  things.dispose();
});

it("answers for a thing that came later only while its room is seen", () => {
  const things = standTwo();
  const room = new Group().add(boxAt(6, 0));
  room.visible = false;
  things.take(new Map([["season", room.children]]));
  const pressed = () => things.at(820, 500, POSE, SCREEN);
  expect(pressed()).toBeNull();
  room.visible = true;
  expect(pressed()).toBe("season");
  things.dispose();
});
