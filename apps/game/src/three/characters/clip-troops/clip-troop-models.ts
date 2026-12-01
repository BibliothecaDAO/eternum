import { TroopType } from "@bibliothecadao/types";
import type { ArmyPace } from "../../types/army";

export interface ClipTroopModel {
  shots?: Readonly<Record<string, number>>;
  file: string;
  worldScale: number;
  contactShadowWidth: number;
  strideSpeeds?: Readonly<Record<ArmyPace, number>>;
}

export const TROOP_CLIPS = {
  rest: "idle",
  walk: "walk",
  run: "run",
  strike: "attack",
  blowTaken: "hit",
  fall: "death",
} as const;

const FOOT_WORLD_SCALE = 1.02 / 1.8;
const MOUNTED_WORLD_SCALE = 1.27 / 2.8605;

export const T1_CLIP_TROOP_MODELS: Record<TroopType, ClipTroopModel> = {
  [TroopType.Knight]: {
    file: "troops/knight-t1.glb",
    worldScale: FOOT_WORLD_SCALE,
    contactShadowWidth: 0.85,
    strideSpeeds: { walk: 0.84, run: 1.68 },
  },
  [TroopType.Archer]: {
    shots: { attack: 1.35, attack_3: 1.14 },
    file: "troops/archer-t1.glb",
    worldScale: FOOT_WORLD_SCALE,
    contactShadowWidth: 0.85,
    strideSpeeds: { walk: 0.67, run: 1.71 },
  },
  [TroopType.Paladin]: { file: "troops/paladin-t1.glb", worldScale: MOUNTED_WORLD_SCALE, contactShadowWidth: 1.32 },
};
