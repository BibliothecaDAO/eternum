import type { TroopSkin } from "@bibliothecadao/types";
import { Mesh, type Object3D } from "three";

import type { ClipTroopTemplate } from "./clip-troop-actor";
import { dressTroopInSkin } from "./clip-troop-skin";
import { SHIELD_LOGO_NODE } from "./shield-logo";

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
    if (object instanceof Mesh && object.name !== SHIELD_LOGO_NODE) found.push(object);
  });
  return found[0];
};
