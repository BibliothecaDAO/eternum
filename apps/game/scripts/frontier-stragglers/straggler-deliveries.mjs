import { STRAGGLERS } from "@bibliothecadao/types";
import { CLIP_TROOP_MODELS } from "../../src/three/characters/clip-troops/clip-troop-models.ts";

export const STRAGGLER_FOLDER = "frontier/stragglers";

export const STRAGGLER_DELIVERIES = Object.entries(STRAGGLERS).map(([troop, { model }]) => ({
  troop,
  source: CLIP_TROOP_MODELS[troop].file,
  file: `${STRAGGLER_FOLDER}/${model}.glb`,
}));
