import { TroopType } from "@bibliothecadao/types";

import { CLIP_TROOP_MODELS, TROOP_CLIPS } from "@/three/characters/clip-troops/clip-troop-models";
import { WORLD_ATMOSPHERE_PRESETS } from "@/three/effects/world-atmosphere-presets";
import { orderEmblemUrl } from "@/three/structures/settlement-appearance";
import { modelPath } from "@/three/utils/model-url";
import { ASPECT_HEX, SIDE_HEX } from "@/tokens";
import type { ArmyFace } from "@/ui/design-system/army-face";

export const ARMY_FACE_LIGHT = WORLD_ATMOSPHERE_PRESETS.dusk!;

export interface FacePose {
  clip: string;
  at: number;
  turn: number;
  up: number;
  height: number;
  right: number;
  above: number;
}

const POSES: Record<TroopType, FacePose> = {
  [TroopType.Knight]: { clip: TROOP_CLIPS.rest, at: 0.4, turn: 10, up: 8, height: 0.51, right: 0, above: 0.16 },
  [TroopType.Archer]: { clip: TROOP_CLIPS.rest, at: 0.4, turn: 52, up: -12, height: 0.7, right: 0.07, above: 0.15 },
  [TroopType.Paladin]: { clip: TROOP_CLIPS.strike, at: 0.75, turn: -18, up: 4, height: 0.57, right: -0.05, above: 0.1 },
};

interface ArmyFaceRecipe {
  dye: string;
  pose: FacePose;
  files: readonly string[];
}

export const armyFaceRecipe = ({ troop, order, aspect, skin }: ArmyFace): ArmyFaceRecipe => ({
  dye: aspect === null ? SIDE_HEX.own : ASPECT_HEX[aspect],
  pose: POSES[troop],
  files: [
    modelPath(CLIP_TROOP_MODELS[troop].file),
    ...Object.values(skin?.textures ?? {}).map((file) => modelPath(file)),
    ...(order === null ? [] : [orderEmblemUrl(order)]),
  ],
});
