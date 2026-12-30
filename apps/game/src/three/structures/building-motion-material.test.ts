import { BoxGeometry, Material, Mesh } from "three";
import { expect, it, vi } from "vitest";
import { assembleAnimatedSupportBuildingGltf } from "./building-motion-material";
import { piece } from "./realm-kit-primitives";

it("assembles animated masonry without discarding a temporary material", () => {
  const dispose = vi.spyOn(Material.prototype, "dispose");
  const model = assembleAnimatedSupportBuildingGltf(
    "mill",
    { masonry: [piece(new BoxGeometry(), "#ffffff")], glow: [] },
    0,
  );
  const mesh = model.scene.getObjectByName("mill:masonry") as Mesh;
  expect(mesh.geometry.hasAttribute("aMotion")).toBe(true);
  expect(dispose).not.toHaveBeenCalled();
  dispose.mockRestore();
});
