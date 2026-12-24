import {
  Box3,
  BoxGeometry,
  Color,
  DataTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SphereGeometry,
} from "three";
import { expect, it } from "vitest";

import { joinStill } from "./join-still";

const post = (color: string, x: number, finish = {}) => {
  const mesh = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial({ color, roughness: 0.8, ...finish }));
  mesh.position.x = x;
  mesh.castShadow = true;
  return mesh;
};
const meshesIn = (root: Object3D) => {
  const meshes: Object3D[] = [];
  root.traverse((part) => void (part instanceof Mesh && meshes.push(part)));
  return meshes;
};

it("draws still parts of one finish as one, each where it stood and in its own colour", () => {
  const pier = new Group().add(post("#ff0000", 0), post("#0000ff", 3));
  pier.position.set(10, 0, 0);
  pier.scale.setScalar(2);
  const room = new Box3().setFromObject(pier);

  const [joined, ...others] = joinStill([pier]);

  expect(others).toHaveLength(0);
  expect(meshesIn(pier)).toHaveLength(0);
  expect(joined!.castShadow).toBe(true);
  const drawn = new Box3().setFromObject(joined!);
  expect(drawn.min.toArray()).toEqual(room.min.toArray());
  expect(drawn.max.toArray()).toEqual(room.max.toArray());
  const colours = joined!.geometry.getAttribute("color");
  const colourAt = (at: number) => new Color().fromBufferAttribute(colours, at).getHexString();
  expect([colourAt(0), colourAt(colours.count - 1)]).toEqual(["ff0000", "0000ff"]);
});

it("keeps two finishes apart, and leaves alone what is painted or stands by itself", () => {
  const brass = { roughness: 0.3, metalness: 0.8 };
  const painted = post("#ffffff", 9, { map: new DataTexture() });
  const alone = new Mesh(new SphereGeometry(), new MeshStandardMaterial({ roughness: 0.1 }));
  const room = new Group().add(post("#111111", 0), post("#222222", 1), post("#e0a63c", 2, brass));
  room.add(post("#e0a63c", 3, brass), painted, alone);

  expect(joinStill([room]).map(({ material }) => (material as MeshStandardMaterial).metalness)).toEqual([0, 0.8]);
  expect(meshesIn(room)).toEqual([painted, alone]);
});
