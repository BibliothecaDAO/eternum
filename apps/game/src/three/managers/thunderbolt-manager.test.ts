import { expect, it, vi } from "vitest";
import { Scene, Texture, Mesh } from "three";
import { ThunderBoltManager } from "./thunderbolt-manager";
vi.mock("../utils/utils", () => ({ loadKtx2Texture: vi.fn(() => Promise.resolve(new Texture())) }));

it("shows one strike at the shared position and time then releases both sheets' materials once", () => {
  const scene = new Scene();
  const manager = new ThunderBoltManager(scene, (x, z) => x + z);
  const strike = { x: 3, z: -1, index: 2, ageMs: 0 };
  manager.update(strike);
  const group = scene.getObjectByName("Lightning strike")!;
  expect(group.visible).toBe(true);
  expect(group.position.toArray()).toEqual([3, 2.05, -1]);
  expect(group.children).toHaveLength(2);
  const disposals = group.children.map((child) =>
    vi.spyOn((child as Mesh).material as import("three").Material, "dispose"),
  );
  manager.update({ ...strike, ageMs: 800 });
  expect(group.visible).toBe(false);
  manager.update(strike);
  manager.update(undefined);
  expect(group.visible).toBe(false);
  manager.destroy();
  manager.destroy();
  expect(scene.children).toHaveLength(0);
  for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce();
});
