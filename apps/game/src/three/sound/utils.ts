import { AudioManager } from "@/audio/core/AudioManager";
import { BuildingType, ResourcesIds } from "@bibliothecadao/types";

const DEFAULT_RESOURCE_SOUND_ID = "ui.click";

const RESOURCE_SOUND_MAP: Record<ResourcesIds, string> = {
  [ResourcesIds.SAT]: "ui.levelup",
  [ResourcesIds.Stone]: "resource.collect.stone",
  [ResourcesIds.Coal]: "resource.collect.coal",
  [ResourcesIds.Wood]: "resource.collect.wood",
  [ResourcesIds.Copper]: "resource.collect.copper",
  [ResourcesIds.Ironwood]: "resource.collect.ironwood",
  [ResourcesIds.Obsidian]: "resource.collect.obsidian",
  [ResourcesIds.Gold]: "resource.collect.gold",
  [ResourcesIds.Silver]: "resource.collect.silver",
  [ResourcesIds.Mithral]: "resource.collect.mithral",
  [ResourcesIds.AlchemicalSilver]: "resource.collect.alchemical_silver",
  [ResourcesIds.ColdIron]: "resource.collect.cold_iron",
  [ResourcesIds.DeepCrystal]: "resource.collect.deep_crystal",
  [ResourcesIds.Ruby]: "resource.collect.ruby",
  [ResourcesIds.Diamonds]: "resource.collect.diamonds",
  [ResourcesIds.Hartwood]: "resource.collect.hartwood",
  [ResourcesIds.Ignium]: "resource.collect.ignium",
  [ResourcesIds.TwilightQuartz]: "resource.collect.twilight_quartz",
  [ResourcesIds.TrueIce]: "resource.collect.true_ice",
  [ResourcesIds.Adamantine]: "resource.collect.adamantine",
  [ResourcesIds.Sapphire]: "resource.collect.sapphire",
  [ResourcesIds.EtherealSilica]: "resource.collect.ethereal_silica",
  [ResourcesIds.Dragonhide]: "resource.collect.dragonhide",
  [ResourcesIds.Labor]: "resource.collect.wood",
  [ResourcesIds.AncientFragment]: "resource.collect.diamonds",
  [ResourcesIds.Donkey]: "resource.collect.wood",
  [ResourcesIds.Knight]: "unit.march",
  [ResourcesIds.KnightT2]: "unit.march",
  [ResourcesIds.KnightT3]: "unit.march",
  [ResourcesIds.Archer]: "unit.march",
  [ResourcesIds.ArcherT2]: "unit.march",
  [ResourcesIds.ArcherT3]: "unit.march",
  [ResourcesIds.Paladin]: "unit.march",
  [ResourcesIds.PaladinT2]: "unit.march",
  [ResourcesIds.PaladinT3]: "unit.march",
  [ResourcesIds.Wheat]: "resource.collect.wheat",
  [ResourcesIds.Fish]: "resource.collect.fish",
  [ResourcesIds.Research]: "resource.collect.diamonds",
  [ResourcesIds.Lords]: "resource.collect.lords",
  [ResourcesIds.Essence]: "resource.collect.deep_crystal",
  [ResourcesIds.StaminaRelic1]: "relic.chest",
  [ResourcesIds.StaminaRelic2]: "relic.chest",
  [ResourcesIds.DamageRelic1]: "relic.chest",
  [ResourcesIds.DamageRelic2]: "relic.chest",
  [ResourcesIds.DamageReductionRelic1]: "relic.chest",
  [ResourcesIds.DamageReductionRelic2]: "relic.chest",
  [ResourcesIds.ExplorationRelic1]: "relic.chest",
  [ResourcesIds.ExplorationRelic2]: "relic.chest",
  [ResourcesIds.ExplorationRewardRelic1]: "relic.chest",
  [ResourcesIds.ExplorationRewardRelic2]: "relic.chest",
  [ResourcesIds.StructureDamageReductionRelic1]: "relic.chest",
  [ResourcesIds.StructureDamageReductionRelic2]: "relic.chest",
  [ResourcesIds.ProductionRelic1]: "relic.chest",
  [ResourcesIds.ProductionRelic2]: "relic.chest",
  [ResourcesIds.LaborProductionRelic1]: "relic.chest",
  [ResourcesIds.LaborProductionRelic2]: "relic.chest",
  [ResourcesIds.TroopProductionRelic1]: "relic.chest",
  [ResourcesIds.TroopProductionRelic2]: "relic.chest",
};

export const getResourceSoundId = (resourceId?: ResourcesIds): string => {
  if (resourceId === undefined) {
    return DEFAULT_RESOURCE_SOUND_ID;
  }
  return RESOURCE_SOUND_MAP[resourceId] ?? DEFAULT_RESOURCE_SOUND_ID;
};

const BUILDING_SOUNDS: Partial<Record<BuildingType, string>> = {
  [BuildingType.ResourceLabor]: "building.construct.military",
  [BuildingType.WorkersHut]: "building.construct.workhut",
  [BuildingType.Storehouse]: "building.construct.storehouse",
  [BuildingType.ConscriptionCamp]: "building.construct.barracks",
  [BuildingType.RationsDepot]: "building.construct.storehouse",
  [BuildingType.SupplyYard]: "building.construct.market",
  [BuildingType.ScoutsLodge]: "building.construct.stables",
  [BuildingType.LaborStore]: "building.construct.storehouse",
  [BuildingType.WheatStore]: "building.construct.storehouse",
  [BuildingType.TroopStore]: "building.construct.storehouse",
  [BuildingType.Pond]: "building.construct.fishing_village",
  [BuildingType.Garden]: "building.construct.farm",
  [BuildingType.Meadow]: "building.construct.farm",
  [BuildingType.Orchard]: "building.construct.farm",
  [BuildingType.Grove]: "building.construct.lumber_mill",
  [BuildingType.Pasture]: "building.construct.stables",
  [BuildingType.DonkeyStable]: "building.construct.workhut",
  [BuildingType.Armory]: "building.construct.workhut",
  [BuildingType.Tavern]: "building.construct.workhut",
  [BuildingType.ResourceAncientFragment]: "building.construct.mine",
  [BuildingType.ResourceKnightT1]: "building.construct.barracks",
  [BuildingType.ResourceKnightT2]: "building.construct.barracks",
  [BuildingType.ResourceKnightT3]: "building.construct.barracks",
  [BuildingType.ResourceArcherT1]: "building.construct.archer_range",
  [BuildingType.ResourceArcherT2]: "building.construct.archer_range",
  [BuildingType.ResourceArcherT3]: "building.construct.archer_range",
  [BuildingType.ResourcePaladinT1]: "building.construct.stables",
  [BuildingType.ResourcePaladinT2]: "building.construct.stables",
  [BuildingType.ResourcePaladinT3]: "building.construct.stables",
  [BuildingType.ResourceWheat]: "building.construct.farm",
  [BuildingType.ResourceFish]: "building.construct.fishing_village",
  [BuildingType.ResourceDonkey]: "building.construct.market",
  [BuildingType.ResourceStone]: "building.construct.mine",
  [BuildingType.ResourceCoal]: "building.construct.mine",
  [BuildingType.ResourceWood]: "building.construct.lumber_mill",
  [BuildingType.ResourceCopper]: "building.construct.mine",
  [BuildingType.ResourceIronwood]: "building.construct.lumber_mill",
  [BuildingType.ResourceObsidian]: "building.construct.mine",
  [BuildingType.ResourceGold]: "building.construct.mine",
  [BuildingType.ResourceSilver]: "building.construct.mine",
  [BuildingType.ResourceMithral]: "building.construct.mine",
  [BuildingType.ResourceAlchemicalSilver]: "building.construct.mine",
  [BuildingType.ResourceColdIron]: "building.construct.mine",
  [BuildingType.ResourceDeepCrystal]: "building.construct.mine",
  [BuildingType.ResourceRuby]: "building.construct.mine",
  [BuildingType.ResourceDiamonds]: "building.construct.mine",
  [BuildingType.ResourceHartwood]: "building.construct.lumber_mill",
  [BuildingType.ResourceIgnium]: "building.construct.mage_tower",
  [BuildingType.ResourceTwilightQuartz]: "building.construct.mage_tower",
  [BuildingType.ResourceTrueIce]: "building.construct.mage_tower",
  [BuildingType.ResourceAdamantine]: "building.construct.mage_tower",
  [BuildingType.ResourceSapphire]: "building.construct.mage_tower",
  [BuildingType.ResourceEtherealSilica]: "building.construct.mage_tower",
  [BuildingType.ResourceDragonhide]: "building.construct.mage_tower",
};

/**
 * Play building construction sound. Uses AudioManager state for muting/volume.
 * No need to pass hasSound/volume - AudioManager handles it via category volumes.
 */
export const buildingSoundId = (buildingType: BuildingType | undefined): string =>
  buildingType === undefined
    ? "building.construct.castle"
    : (BUILDING_SOUNDS[buildingType] ?? "building.construct.mine");

export const playBuildingSound = (buildingType: BuildingType | undefined) => {
  const soundId = buildingSoundId(buildingType);

  // AudioManager handles muted state and category volumes internally
  AudioManager.getInstance().play(soundId);
};
