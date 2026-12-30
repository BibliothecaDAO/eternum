import { BuildingType } from "@bibliothecadao/types";
import { InstancedMesh, Scene, Vector3 } from "three";
import { expect, it } from "vitest";
import { BuildingPokes } from "./building-pokes";
import { buildingPoke } from "./building-motion-material";
import { GARDEN_SKEPS, POND_WATER_Y } from "./nature-kit";

it("replaces a ripple with bees, then clears both the batch and the building motion", () => {
  const scene = new Scene();
  const pokes = new BuildingPokes();
  const position = new Vector3(3, 0, 5);
  pokes.play(scene, position, BuildingType.Pond, false);
  expect(scene.children[0]?.position.y).toBeCloseTo(POND_WATER_Y + 0.006);
  expect((scene.children[0] as InstancedMesh).count).toBe(2);
  pokes.play(scene, position, BuildingType.Garden, false);
  pokes.step(0.4, false);
  expect(scene.children).toHaveLength(1);
  expect((scene.children[0] as InstancedMesh).count).toBe(GARDEN_SKEPS.length * 5);
  expect(buildingPoke.value.toArray()).toEqual([3, 5, 0.5]);
  pokes.step(0.4, false);
  expect(scene.children).toHaveLength(0);
  expect(buildingPoke.value.z).toBe(0);
});
it("keeps reduced motion still even when it is turned on mid-hop", () => {
  const scene = new Scene();
  const pokes = new BuildingPokes();
  pokes.play(scene, new Vector3(), BuildingType.Pasture, false);
  pokes.step(0.2, false);
  expect(buildingPoke.value.z).toBe(0.25);
  pokes.step(0.01, true);
  expect(buildingPoke.value.z).toBe(0);
  pokes.play(scene, new Vector3(), BuildingType.Garden, true);
  expect(scene.children).toHaveLength(0);
});
