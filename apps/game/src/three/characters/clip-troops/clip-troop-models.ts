import { TroopType } from "@bibliothecadao/types";

export interface ClipTroopModel {
  file: string;
  worldScale: number;
  contactShadowWidth: number;
}

const FOOT_WORLD_SCALE = 1.02 / 1.8;
const MOUNTED_WORLD_SCALE = 1.27 / 2.8605;

export const T1_CLIP_TROOP_MODELS: Record<TroopType, ClipTroopModel> = {
  [TroopType.Knight]: { file: "troops/knight-t1.glb", worldScale: FOOT_WORLD_SCALE, contactShadowWidth: 0.85 },
  [TroopType.Crossbowman]: { file: "troops/archer-t1.glb", worldScale: FOOT_WORLD_SCALE, contactShadowWidth: 0.85 },
  [TroopType.Paladin]: { file: "troops/paladin-t1.glb", worldScale: MOUNTED_WORLD_SCALE, contactShadowWidth: 1.32 },
};
