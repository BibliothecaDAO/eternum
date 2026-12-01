import { TroopTier, TroopType } from "@bibliothecadao/types";
import { T1_CLIP_TROOP_MODELS } from "../characters/clip-troops/clip-troop-models";
import { isProceduralShipPath, proceduralShipPath } from "../characters/ships/ship-kit";
import { type ArmyPace, ModelType } from "../types/army";
import { modelPath } from "../utils/model-url";

/** The scale every army model is drawn at on the world map (and in the lab's studio, which draws them the same way). */
export const ARMY_MODEL_SCALE = 0.3;
/**
 * How far above its tile an army's label point sits, where its token's foot stands (the owner, 2026-10-20: "label should
 * be above not on the army"). The tallest army as drawn (grounded, a ship at its waterline) is a T3 ship at 1.28, a
 * paladin within 0.01 of it: 1.45 stands 0.17 over it, and 0.43 over the T1 knight (1.02), near the 0.45 a structure's
 * label keeps over its own model. The asset check measures every army as drawn against it.
 */
export const ARMY_PLATE_HEIGHT = 1.45;
/** The tallest army as drawn over its tile, a T3 ship (army-plate-height.test.ts measures it). */
export const ARMY_MODEL_TOP = 1.28;
export const ARMY_MOVEMENT_SPEED = 3.75;
export const ARMY_PACE_SPEED: Record<ArmyPace, number> = { walk: 1, run: 1.5 };
export const STRIDE_CADENCE = 1.6;

export const armyGroundSpeed = (pace: ArmyPace, strideSpeeds?: Readonly<Record<ArmyPace, number>>): number =>
  strideSpeeds ? strideSpeeds[pace] * STRIDE_CADENCE : ARMY_MOVEMENT_SPEED * ARMY_PACE_SPEED[pace];

export const ORDER_PACE = { explore: "walk", move: "run" } as const satisfies Record<string, ArmyPace>;

export const TROOP_TO_MODEL: Record<TroopType, Record<TroopTier, ModelType>> = {
  [TroopType.Knight]: {
    [TroopTier.T1]: ModelType.Knight1,
    [TroopTier.T2]: ModelType.Knight2,
    [TroopTier.T3]: ModelType.Knight3,
  },
  [TroopType.Archer]: {
    [TroopTier.T1]: ModelType.Archer1,
    [TroopTier.T2]: ModelType.Archer2,
    [TroopTier.T3]: ModelType.Archer3,
  },
  [TroopType.Paladin]: {
    [TroopTier.T1]: ModelType.Paladin1,
    [TroopTier.T2]: ModelType.Paladin2,
    [TroopTier.T3]: ModelType.Paladin3,
  },
};

/** Armies keep their class and tier at sea; each pair sails its own hull. */
export const TROOP_TO_SHIP_MODEL: Record<TroopType, Record<TroopTier, ModelType>> = {
  [TroopType.Knight]: {
    [TroopTier.T1]: ModelType.ShipKnight1,
    [TroopTier.T2]: ModelType.ShipKnight2,
    [TroopTier.T3]: ModelType.ShipKnight3,
  },
  [TroopType.Archer]: {
    [TroopTier.T1]: ModelType.ShipArcher1,
    [TroopTier.T2]: ModelType.ShipArcher2,
    [TroopTier.T3]: ModelType.ShipArcher3,
  },
  [TroopType.Paladin]: {
    [TroopTier.T1]: ModelType.ShipPaladin1,
    [TroopTier.T2]: ModelType.ShipPaladin2,
    [TroopTier.T3]: ModelType.ShipPaladin3,
  },
};

const SHIP_MODEL_TYPES: ReadonlySet<ModelType> = new Set(
  Object.values(TROOP_TO_SHIP_MODEL).flatMap((byTier) => Object.values(byTier)),
);

export const isShipModel = (modelType: ModelType | undefined): boolean =>
  modelType !== undefined && SHIP_MODEL_TYPES.has(modelType);

const CLIP_TROOP_MODEL_TYPES: ReadonlySet<ModelType> = new Set(
  Object.values(TROOP_TO_MODEL).map((byTier) => byTier[TroopTier.T1]),
);

export const isClipTroopModelType = (modelType: ModelType | undefined): boolean =>
  modelType !== undefined && CLIP_TROOP_MODEL_TYPES.has(modelType);

export const MODEL_TYPE_TO_FILE: Record<ModelType, string> = {
  [ModelType.Knight1]: T1_CLIP_TROOP_MODELS[TroopType.Knight].file,
  [ModelType.Knight2]: "units/default_knight_lvl2.glb",
  [ModelType.Knight3]: "units/default_knight_lvl3.glb",
  [ModelType.Archer1]: T1_CLIP_TROOP_MODELS[TroopType.Archer].file,
  [ModelType.Archer2]: "units/default_archer_lvl2.glb",
  [ModelType.Archer3]: "units/default_archer_lvl3.glb",
  [ModelType.Paladin1]: T1_CLIP_TROOP_MODELS[TroopType.Paladin].file,
  [ModelType.Paladin2]: "units/default_paladin_lvl2.glb",
  [ModelType.Paladin3]: "units/default_paladin_lvl3.glb",
  [ModelType.ShipKnight1]: proceduralShipPath("knight", 1),
  [ModelType.ShipKnight2]: proceduralShipPath("knight", 2),
  [ModelType.ShipKnight3]: proceduralShipPath("knight", 3),
  [ModelType.ShipArcher1]: proceduralShipPath("archer", 1),
  [ModelType.ShipArcher2]: proceduralShipPath("archer", 2),
  [ModelType.ShipArcher3]: proceduralShipPath("archer", 3),
  [ModelType.ShipPaladin1]: proceduralShipPath("paladin", 1),
  [ModelType.ShipPaladin2]: proceduralShipPath("paladin", 2),
  [ModelType.ShipPaladin3]: proceduralShipPath("paladin", 3),
};

export const buildArmyModelAssetPath = (modelType: ModelType): string => {
  const file = MODEL_TYPE_TO_FILE[modelType];
  return isProceduralShipPath(file) ? file : modelPath(file);
};
