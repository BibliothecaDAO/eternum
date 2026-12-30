import { RESOURCE_PRECISION, RESOURCE_RARITY, ResourcesIds } from "../../../../packages/types/src/constants";
import type { ConfigPatch } from "../merge-config";

// weight in kg
// grams / 10^9
const RESOURCES_WEIGHTS_NANOGRAM: Record<number, number> = {
  [ResourcesIds.Wood]: 1000,
  [ResourcesIds.Stone]: 1000,
  [ResourcesIds.Coal]: 1000,
  [ResourcesIds.Copper]: 1000,
  [ResourcesIds.Obsidian]: 1000,
  [ResourcesIds.Silver]: 1000,
  [ResourcesIds.Ironwood]: 1000,
  [ResourcesIds.ColdIron]: 1000,
  [ResourcesIds.Gold]: 1000,
  [ResourcesIds.Hartwood]: 1000,
  [ResourcesIds.Diamonds]: 1000,
  [ResourcesIds.Sapphire]: 1000,
  [ResourcesIds.Ruby]: 1000,
  [ResourcesIds.DeepCrystal]: 1000,
  [ResourcesIds.Ignium]: 1000,
  [ResourcesIds.EtherealSilica]: 1000,
  [ResourcesIds.TrueIce]: 1000,
  [ResourcesIds.TwilightQuartz]: 1000,
  [ResourcesIds.AlchemicalSilver]: 1000,
  [ResourcesIds.Adamantine]: 1000,
  [ResourcesIds.Mithral]: 1000,
  [ResourcesIds.Dragonhide]: 1000,
  [ResourcesIds.Labor]: 1000,
  [ResourcesIds.AncientFragment]: 100, // 0.1 kg
  [ResourcesIds.Essence]: 100, // 0.1 kg
  [ResourcesIds.Donkey]: 0,
  [ResourcesIds.Knight]: 5000,
  [ResourcesIds.KnightT2]: 5000,
  [ResourcesIds.KnightT3]: 5000,
  [ResourcesIds.Archer]: 5000,
  [ResourcesIds.ArcherT2]: 5000,
  [ResourcesIds.ArcherT3]: 5000,
  [ResourcesIds.Paladin]: 5000,
  [ResourcesIds.PaladinT2]: 5000,
  [ResourcesIds.PaladinT3]: 5000,
  [ResourcesIds.Lords]: 0,
  [ResourcesIds.Wheat]: 100,
  [ResourcesIds.Fish]: 100,
  [ResourcesIds.Research]: 0, // Weightless
};

// A camp's own labor rate, kept at the half a realm's rate it produced at when it read the village rule.
const CAMP_LABOR_PER_SECOND = 0.5;

export const arenaResourceConfig: ConfigPatch = {
  resources: {
    resourcePrecision: RESOURCE_PRECISION,
    resourceWeightsGrams: RESOURCES_WEIGHTS_NANOGRAM,
    resourceRarity: RESOURCE_RARITY,
  },
  villageStartingResources: [],
  campLaborPerSecond: CAMP_LABOR_PER_SECOND,
};
