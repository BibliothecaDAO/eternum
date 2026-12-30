import { ChestPresentation } from "@/three/rewards/chest-presentation";
import * as T from "three";
import { PROCEDURAL_CHEST_PATH } from "@/three/structures/reward-tile-kit";
import { isGroundLight } from "@/three/structures/procgen-ground-light";

import { BiomeType } from "@bibliothecadao/types";
import type { TerrainBiomeMap } from "@/three/terrain/terrain-biome-map";
import type { TerrainVillageMap } from "@/three/terrain/terrain-village-map";

export function paintPondGround(biomes: TerrainBiomeMap, village: TerrainVillageMap) {
  const centre = { col: 0, row: 0 };
  const pond = { x: 0, z: 0 };
  biomes.write([{ ...centre, biome: BiomeType.Grassland }], centre);
  village.write({ centre, gate: pond, paving: 0, roads: [], yards: [], fields: [], ponds: [pond] });
}

export function pictureSubject(model: string, object: T.Group) {
  if (model === PROCEDURAL_CHEST_PATH) {
    new ChestPresentation(object).faceCamera(new T.Vector3(-1.8, 1.55, 2.1));
    const body = object.getObjectByName("ChestBody");
    if (!body) throw new Error("Chest model must contain ChestBody for its icon.");
    object.updateMatrixWorld(true);
    const subject = new T.Group();
    subject.attach(body);
    object.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      part.geometry.dispose();
      for (const material of Array.isArray(part.material) ? part.material : [part.material]) material.dispose();
    });
    object = subject;
  }
  const terrain: T.Object3D[] = [];
  object.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    const materials = Array.isArray(part.material) ? part.material : [part.material];
    if (materials.every((material) => material.name === "Earth") || isGroundLight(part)) terrain.push(part);
  });
  for (const part of terrain) part.removeFromParent();
  return object;
}
