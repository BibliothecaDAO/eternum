import { TroopType } from "@bibliothecadao/types";

export interface ClipTroopModel {
  /** The troop's file under the models folder: one rigged model carrying its own animation clips. */
  file: string;
  /** The scale the file, authored in metres, is drawn at on the map. */
  worldScale: number;
  /** Width on the map of the soft shadow under the troop. */
  contactShadowWidth: number;
}

/** The troop files are authored 1.8 m tall; the map draws a foot soldier 1.02 tall. */
const FOOT_WORLD_SCALE = 1.02 / 1.8;
/** A mounted troop is drawn larger than a foot soldier, so horse and rider read at map size. */
const MOUNTED_WORLD_SCALE = FOOT_WORLD_SCALE * 1.25;

/** The first-tier troop of each type that is drawn from a rigged model playing its own clips. */
export const T1_CLIP_TROOP_MODELS: Record<TroopType, ClipTroopModel> = {
  [TroopType.Knight]: { file: "troops/knight-t1.glb", worldScale: FOOT_WORLD_SCALE, contactShadowWidth: 0.85 },
  [TroopType.Crossbowman]: { file: "troops/archer-t1.glb", worldScale: FOOT_WORLD_SCALE, contactShadowWidth: 0.85 },
  [TroopType.Paladin]: { file: "troops/paladin-t1.glb", worldScale: MOUNTED_WORLD_SCALE, contactShadowWidth: 2.1 },
};
