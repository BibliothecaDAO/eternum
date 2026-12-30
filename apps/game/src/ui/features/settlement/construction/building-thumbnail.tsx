import { BuildingType } from "@bibliothecadao/types";

const BUILD_IMAGES_PREFIX = "/images/buildings/construction/";

export const BUILDING_IMAGES_PATH = {
  [BuildingType.None]: `${BUILD_IMAGES_PREFIX}farm.png`,
  [BuildingType.ResourceEssence]: `${BUILD_IMAGES_PREFIX}essence-rift.png`,
  [BuildingType.ResourceLabor]: `${BUILD_IMAGES_PREFIX}workshop.png`,
  [BuildingType.ResourceAncientFragment]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceStone]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceCoal]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceWood]: `${BUILD_IMAGES_PREFIX}lumber_mill.png`,
  [BuildingType.ResourceCopper]: `${BUILD_IMAGES_PREFIX}forge.png`,
  [BuildingType.ResourceIronwood]: `${BUILD_IMAGES_PREFIX}lumber_mill.png`,
  [BuildingType.ResourceObsidian]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceGold]: `${BUILD_IMAGES_PREFIX}forge.png`,
  [BuildingType.ResourceSilver]: `${BUILD_IMAGES_PREFIX}forge.png`,
  [BuildingType.ResourceMithral]: `${BUILD_IMAGES_PREFIX}forge.png`,
  [BuildingType.ResourceAlchemicalSilver]: `${BUILD_IMAGES_PREFIX}forge.png`,
  [BuildingType.ResourceColdIron]: `${BUILD_IMAGES_PREFIX}forge.png`,
  [BuildingType.ResourceDeepCrystal]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceRuby]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceDiamonds]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceHartwood]: `${BUILD_IMAGES_PREFIX}lumber_mill.png`,
  [BuildingType.ResourceIgnium]: `${BUILD_IMAGES_PREFIX}forge.png`,
  [BuildingType.ResourceTwilightQuartz]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceTrueIce]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceAdamantine]: `${BUILD_IMAGES_PREFIX}forge.png`,
  [BuildingType.ResourceSapphire]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceEtherealSilica]: `${BUILD_IMAGES_PREFIX}mine.png`,
  [BuildingType.ResourceDragonhide]: `${BUILD_IMAGES_PREFIX}dragonhide.png`,
  [BuildingType.ResourceWheat]: `${BUILD_IMAGES_PREFIX}farm.png`,
  [BuildingType.ResourceFish]: `${BUILD_IMAGES_PREFIX}fishing_village.png`,
  [BuildingType.ResourceKnightT1]: `${BUILD_IMAGES_PREFIX}barracks.png`,
  [BuildingType.ResourceKnightT2]: `${BUILD_IMAGES_PREFIX}barracks.png`,
  [BuildingType.ResourceKnightT3]: `${BUILD_IMAGES_PREFIX}barracks.png`,
  [BuildingType.ResourcePaladinT1]: `${BUILD_IMAGES_PREFIX}stable.png`,
  [BuildingType.ResourcePaladinT2]: `${BUILD_IMAGES_PREFIX}stable.png`,
  [BuildingType.ResourcePaladinT3]: `${BUILD_IMAGES_PREFIX}stable.png`,
  [BuildingType.ResourceDonkey]: `${BUILD_IMAGES_PREFIX}market.png`,
  [BuildingType.ResourceArcherT1]: `${BUILD_IMAGES_PREFIX}archery.png`,
  [BuildingType.ResourceArcherT2]: `${BUILD_IMAGES_PREFIX}archery.png`,
  [BuildingType.ResourceArcherT3]: `${BUILD_IMAGES_PREFIX}archery.png`,
  [BuildingType.WorkersHut]: `${BUILD_IMAGES_PREFIX}workers_hut.png`,
  [BuildingType.Storehouse]: `${BUILD_IMAGES_PREFIX}storehouse.png`,
  [BuildingType.ResourceResearch]: `${BUILD_IMAGES_PREFIX}castle.png`,
  [BuildingType.RationsDepot]: `${BUILD_IMAGES_PREFIX}rations-depot.png`,
  [BuildingType.SupplyYard]: `${BUILD_IMAGES_PREFIX}market.png`,
  [BuildingType.ScoutsLodge]: `${BUILD_IMAGES_PREFIX}stable.png`,
  [BuildingType.ConscriptionCamp]: `${BUILD_IMAGES_PREFIX}barracks.png`,
  [BuildingType.LaborStore]: `${BUILD_IMAGES_PREFIX}labor-store.png`,
  [BuildingType.WheatStore]: `${BUILD_IMAGES_PREFIX}wheat-store.png`,
  [BuildingType.TroopStore]: `${BUILD_IMAGES_PREFIX}troop-store.png`,
  [BuildingType.Pond]: `${BUILD_IMAGES_PREFIX}pond.png`,
  [BuildingType.Garden]: `${BUILD_IMAGES_PREFIX}garden.png`,
  [BuildingType.Meadow]: `${BUILD_IMAGES_PREFIX}meadow.png`,
  [BuildingType.Orchard]: `${BUILD_IMAGES_PREFIX}orchard.png`,
  [BuildingType.Grove]: `${BUILD_IMAGES_PREFIX}grove.png`,
  [BuildingType.Pasture]: `${BUILD_IMAGES_PREFIX}pasture.png`,
  [BuildingType.DonkeyStable]: `${BUILD_IMAGES_PREFIX}donkey-stable.png`,
  [BuildingType.Armory]: `${BUILD_IMAGES_PREFIX}armory.png`,
  [BuildingType.Tavern]: `${BUILD_IMAGES_PREFIX}tavern.png`,
} satisfies Record<BuildingType, string>;

/** Construction cards show the model a player places; action and resource symbols use the semantic icon renderer. */
export function BuildingThumbnail({
  building,
  alt = "",
  className,
}: {
  building: BuildingType;
  alt?: string;
  className?: string;
}) {
  return (
    <img data-building-thumbnail={building} src={BUILDING_IMAGES_PATH[building]} alt={alt} className={className} />
  );
}
