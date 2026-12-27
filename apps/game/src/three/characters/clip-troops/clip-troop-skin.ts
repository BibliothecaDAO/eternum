import type { TroopSkin } from "@bibliothecadao/types";
import { Mesh, type Group, type Material, type Object3D, type Texture } from "three";
import { clone as cloneSkinnedScene } from "three/addons/utils/SkeletonUtils.js";
import { isTripoTroopNodeMaterial, repaintTroopMaterial } from "../../materials/tripo-model-material";
import { loadModelTexture } from "../../utils/gltf-loader";
import { carryTroopColors, type ClipTroopTemplate } from "./clip-troop-actor";
import { removeShieldLogo } from "./shield-logo";

type LoadPaint = (file: string) => Promise<Texture>;

export async function dressTroopInSkin(
  troop: ClipTroopTemplate,
  skin: TroopSkin,
  loadPaint: LoadPaint = loadModelTexture,
): Promise<ClipTroopTemplate> {
  const surfaces = Object.keys(skin.meshes);
  const paints = await Promise.all(surfaces.map((surface) => loadPaint(skin.textures[surface]!)));
  const scene = cloneSkinnedScene(troop.scene) as Group;
  carryTroopColors(scene);
  removeShieldLogo(scene);
  const owned: (Material | Texture)[] = [...paints];
  surfaces.forEach((surface, index) => {
    const mesh = paintedMesh(scene, skin, surface);
    mesh.material = repaintTroopMaterial(mesh.material, paints[index]!, { dyed: surface === skin.dyed });
    owned.push(mesh.material);
  });
  return { ...troop, scene, paint: skin.paint, dispose: () => owned.forEach((resource) => resource.dispose()) };
}

export function dressPortraitInSkin(portrait: ClipTroopTemplate, skin: TroopSkin): Promise<ClipTroopTemplate> {
  const shown = Object.entries(skin.meshes).filter(([, part]) => meshOf(portrait.scene, part));
  return dressTroopInSkin(portrait, { ...skin, meshes: Object.fromEntries(shown) });
}

const meshOf = (scene: Object3D, part: string): Mesh | undefined => {
  const found: Mesh[] = [];
  scene.getObjectByName(part)?.traverse((object) => {
    if (object instanceof Mesh) found.push(object);
  });
  return found[0];
};

function paintedMesh(scene: Object3D, skin: TroopSkin, surface: string) {
  const mesh = meshOf(scene, skin.meshes[surface]!);
  if (mesh && isTripoTroopNodeMaterial(mesh.material)) return mesh as Mesh<Mesh["geometry"], typeof mesh.material>;
  throw new Error(`The ${skin.troop} has no part ${skin.meshes[surface]} for the ${skin.paint} skin`);
}
