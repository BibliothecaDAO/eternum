import { BoxGeometry, Mesh, MeshBasicMaterial, Scene } from "three";
import { expect, it } from "vitest";

import { standThings } from "./things";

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
  );
  const at = (x: number, y: number) => things.at(x, y, POSE, SCREEN);
  expect(at(500, 500)).toBe("shop");
  expect(at(820, 500)).toBe("season");
  expect(at(100, 100)).toBeNull();
  things.dispose();
});
