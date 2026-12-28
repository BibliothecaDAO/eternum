import type { TroopSkin } from "@bibliothecadao/types";
import { Mesh, type Object3D } from "three";

import type { ClipTroopTemplate } from "./clip-troop-actor";
import { isTripoTroopNodeMaterial } from "../../materials/tripo-model-material";
import { dressTroopInSkin } from "./clip-troop-skin";

export function dressPortraitInSkin(portrait: ClipTroopTemplate, skin: TroopSkin): Promise<ClipTroopTemplate> {
  const shown = Object.entries(skin.meshes).flatMap(([surface, part]) => {
    const mesh = paintedPart(portrait.scene, part);
    return mesh ? [[surface, mesh.name]] : [];
  });
  return dressTroopInSkin(portrait, { ...skin, meshes: Object.fromEntries(shown) });
}

const paintedPart = (scene: Object3D, part: string): Mesh | undefined => {
  const found: Mesh[] = [];
  scene.getObjectByName(part)?.traverse((object) => {
    if (object instanceof Mesh && isTripoTroopNodeMaterial(object.material)) found.push(object);
  });
  return found[0];
};
