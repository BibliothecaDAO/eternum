import { TroopTier, TroopType } from "@bibliothecadao/types";

import type { OwnPace } from "../../combat/walk-up";

export interface ClipTroopModel {
  walksUp?: OwnPace;
  strikeLandsAt?: Readonly<Record<string, number>>;
  file: string;
  mount?: string;
  worldScale: number;
  contactShadowWidth: number;
  runStride?: number;
}

export const TROOP_CLIPS = {
  rest: "idle",
  run: "run",
  walk: "walk",
  strike: "attack",
  blowTaken: "hit",
  fall: "death",
} as const;

const FOOT_WORLD_SCALE = 1.02 / 1.8;
const MOUNTED_WORLD_SCALE = 1.27 / 2.8605;

export const TROOP_ARMOUR_TINTS: Record<TroopTier, string> = {
  [TroopTier.T1]: "#ffffff",
  [TroopTier.T2]: "#ffb43a",
  [TroopTier.T3]: "#4a3f5c",
};

export const CLIP_TROOP_MODELS: Record<TroopType, ClipTroopModel> = {
  [TroopType.Knight]: {
    walksUp: { clip: TROOP_CLIPS.walk, unitsPerSecond: 0.84, stopsBefore: 1.1 },
    strikeLandsAt: { attack: 0.5, attack_2: 1.15, attack_3: 0.6 },
    file: "troops/knight-t1.glb",
    worldScale: FOOT_WORLD_SCALE,
    contactShadowWidth: 0.85,
    runStride: 1.68,
  },
  [TroopType.Archer]: {
    strikeLandsAt: { attack: 1.35, attack_2: 0.28, attack_3: 1.14 },
    file: "troops/archer-t1.glb",
    worldScale: FOOT_WORLD_SCALE,
    contactShadowWidth: 0.85,
    runStride: 1.71,
  },
  [TroopType.Paladin]: {
    walksUp: { clip: TROOP_CLIPS.run, unitsPerSecond: 1.93, stopsBefore: 1.3 },
    file: "troops/paladin-t1.glb",
    mount: "U3DMesh",
    worldScale: MOUNTED_WORLD_SCALE,
    contactShadowWidth: 1.32,
  },
};

export const PORTRAIT = { halfWidth: 39, height: 96, floor: 3 };

export function portraitOf(model: ClipTroopModel) {
  return {
    file: model.file.replace(/([^/]+)$/, "portraits/$1"),
    scale: model.worldScale * (model.mount ? 292 : 242),
    y: model.mount ? -182 : -140,
    yaw: model.mount ? 0.55 : 0.12,
  };
}
