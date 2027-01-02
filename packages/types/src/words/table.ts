import { nativeQuestConstants as quest } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { DeepSiteFamily } from "../constants/deep-sites";
import type { ArmyRelicKind } from "../constants/army-relics";
import type { QuestId } from "../constants/quests";
import { RealmLevels } from "../constants/realmLevels";
import { ResourcesIds } from "../constants/resource-ids";
import type { ResourceTier } from "../constants/resources";
import { StructureType } from "../constants/structure-type";
import {
  type BlitzBuilding,
  BuildingType,
  FRAGMENT_MINE_KIND,
  type MineKind,
  RIFT_MINE_KIND,
} from "../constants/structures";
import { GuardSlot } from "../constants/troops";
import type { TroopResource, TroopTier, TroopType } from "../types/common";
import type { PluralForms } from "./count";
import type { BeastFamily } from "./nouns";
import { LANGUAGE, message, onLanguageChange, otherForms, type Translation } from "./language";
import { ALERT_WORDS } from "./alerts";
import { FACTION } from "./faction";
function makeSharedWords() {
  const UNKNOWN = "—";
  const BRAND = message("table.BRAND");
  const WORD_GAP = LANGUAGE === "zh-Hans" || LANGUAGE === "ja" ? "" : " ";
  const LORDS = message("table.LORDS");
  const FRAGMENTS = {
    one: message("table.FRAGMENTS.one"),
    ...otherForms("table.FRAGMENTS.other"),
  } as const satisfies PluralForms;
  const SEASON_PASS = {
    one: message("table.SEASON_PASS.one"),
    ...otherForms("table.SEASON_PASS.other"),
  } as const satisfies PluralForms;
  const TRAINING_FOCUS = message("table.TRAINING_FOCUS");
  const TIER_WORDS = [
    message("table.TIER.0"),
    message("table.TIER.1"),
    message("table.TIER.2"),
    message("table.TIER.3"),
    message("table.TIER.4"),
  ] as const;
  const SHRINE_USED_LINE = message("table.SHRINE_USED_LINE");
  const SHRINE_USED = message("table.SHRINE_USED");
  const wellUsedLine = (amount: string) => message("table.wellUsedLine", { amount });
  const POINTS = {
    one: message("table.POINTS.one"),
    ...otherForms("table.POINTS.other"),
  } as const satisfies PluralForms;
  const TROOP_WORDS = {
    Knight: {
      T1: { one: message("table.TROOP.Knight.T1.one"), ...otherForms("table.TROOP.Knight.T1.other") },
      T2: { one: message("table.TROOP.Knight.T2.one"), ...otherForms("table.TROOP.Knight.T2.other") },
      T3: { one: message("table.TROOP.Knight.T3.one"), ...otherForms("table.TROOP.Knight.T3.other") },
    },
    Archer: {
      T1: { one: message("table.TROOP.Archer.T1.one"), ...otherForms("table.TROOP.Archer.T1.other") },
      T2: { one: message("table.TROOP.Archer.T2.one"), ...otherForms("table.TROOP.Archer.T2.other") },
      T3: { one: message("table.TROOP.Archer.T3.one"), ...otherForms("table.TROOP.Archer.T3.other") },
    },
    Paladin: {
      T1: { one: message("table.TROOP.Paladin.T1.one"), ...otherForms("table.TROOP.Paladin.T1.other") },
      T2: { one: message("table.TROOP.Paladin.T2.one"), ...otherForms("table.TROOP.Paladin.T2.other") },
      T3: { one: message("table.TROOP.Paladin.T3.one"), ...otherForms("table.TROOP.Paladin.T3.other") },
    },
  } as const satisfies Record<TroopType, Record<TroopTier, PluralForms>>;
  const FRONTIER_TROOP_NAMES = {
    Knight: TROOP_WORDS.Knight.T1,
    Paladin: TROOP_WORDS.Paladin.T1,
    Archer: TROOP_WORDS.Archer.T1,
  } as const satisfies Record<TroopType, PluralForms>;
  const COMBAT_CLASS_WORDS = {
    blade: message("table.COMBAT_CLASS.blade"),
    bow: message("table.COMBAT_CLASS.bow"),
  } as const;
  const FRONTIER_BUILDING_NAMES = {
    [BuildingType.ResourceWheat]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.ResourceWheat.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.ResourceWheat.other"),
    },
    [BuildingType.ResourceLabor]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.ResourceLabor.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.ResourceLabor.other"),
    },
    [BuildingType.SupplyYard]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.SupplyYard.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.SupplyYard.other"),
    },
    [BuildingType.RationsDepot]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.RationsDepot.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.RationsDepot.other"),
    },
    [BuildingType.ConscriptionCamp]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.ConscriptionCamp.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.ConscriptionCamp.other"),
    },
    [BuildingType.ResourceKnightT1]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.ResourceKnightT1.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.ResourceKnightT1.other"),
    },
    [BuildingType.ScoutsLodge]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.ScoutsLodge.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.ScoutsLodge.other"),
    },
    [BuildingType.ResourceArcherT1]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.ResourceArcherT1.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.ResourceArcherT1.other"),
    },
    [BuildingType.Storehouse]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.Storehouse.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.Storehouse.other"),
    },
    [BuildingType.LaborStore]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.LaborStore.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.LaborStore.other"),
    },
    [BuildingType.WheatStore]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.WheatStore.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.WheatStore.other"),
    },
    [BuildingType.TroopStore]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.TroopStore.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.TroopStore.other"),
    },
    [BuildingType.Pond]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.Pond.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.Pond.other"),
    },
    [BuildingType.Garden]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.Garden.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.Garden.other"),
    },
    [BuildingType.Meadow]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.Meadow.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.Meadow.other"),
    },
    [BuildingType.Orchard]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.Orchard.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.Orchard.other"),
    },
    [BuildingType.Grove]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.Grove.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.Grove.other"),
    },
    [BuildingType.Pasture]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.Pasture.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.Pasture.other"),
    },
    [BuildingType.DonkeyStable]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.DonkeyStable.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.DonkeyStable.other"),
    },
    [BuildingType.Armory]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.Armory.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.Armory.other"),
    },
    [BuildingType.Tavern]: {
      one: message("table.FRONTIER_BUILDING_NAMES.BuildingType.Tavern.one"),
      ...otherForms("table.FRONTIER_BUILDING_NAMES.BuildingType.Tavern.other"),
    },
  } as const satisfies Partial<Record<BuildingType, PluralForms>>;
  const LAYER_NAMES = [
    message("table.LAYER_NAMES.0"),
    message("table.LAYER_NAMES.1"),
    message("table.LAYER_NAMES.2"),
    message("table.LAYER_NAMES.3"),
  ] as const;
  const ETERNUM_MAP_NAMES = [LAYER_NAMES[0], message("table.ETERNUM_MAP_NAMES.1")] as const;
  const BEAST_FAMILY_NAMES = {
    herd: message("table.BEAST_FAMILY_NAMES.herd"),
    band: message("table.BEAST_FAMILY_NAMES.band"),
    camp: message("table.BEAST_FAMILY_NAMES.camp"),
    rift: message("table.BEAST_FAMILY_NAMES.rift"),
    ruin: message("table.BEAST_FAMILY_NAMES.ruin"),
  } as const satisfies Record<BeastFamily, string>;
  const PET_NAMES = {
    cyclops: message("table.PET_NAMES.cyclops"),
    hydra: message("table.PET_NAMES.hydra"),
    tarrasque: message("table.PET_NAMES.tarrasque"),
    wraith: message("table.PET_NAMES.wraith"),
    banshee: message("table.PET_NAMES.banshee"),
    basilisk: message("table.PET_NAMES.basilisk"),
    lich: message("table.PET_NAMES.lich"),
    troll: message("table.PET_NAMES.troll"),
    golem: message("table.PET_NAMES.golem"),
    ettin: message("table.PET_NAMES.ettin"),
    fairy: message("table.PET_NAMES.fairy"),
    kappa: message("table.PET_NAMES.kappa"),
    kitsune: message("table.PET_NAMES.kitsune"),
    wyvern: message("table.PET_NAMES.wyvern"),
    ammit: message("table.PET_NAMES.ammit"),
    minotaur: message("table.PET_NAMES.minotaur"),
  } as const;
  const BEAST_NAMES = {
    ...PET_NAMES,
    cyclops: BEAST_FAMILY_NAMES.herd,
    wraith: BEAST_FAMILY_NAMES.band,
    troll: BEAST_FAMILY_NAMES.camp,
    fairy: BEAST_FAMILY_NAMES.rift,
    darkFey: PET_NAMES.fairy,
  } as const;
  const STRAGGLER_NAMES = {
    Paladin: {
      one: message("table.STRAGGLER_NAMES.Paladin.one"),
      ...otherForms("table.STRAGGLER_NAMES.Paladin.other"),
    },
    Knight: { one: message("table.STRAGGLER_NAMES.Knight.one"), ...otherForms("table.STRAGGLER_NAMES.Knight.other") },
    Archer: { one: message("table.STRAGGLER_NAMES.Archer.one"), ...otherForms("table.STRAGGLER_NAMES.Archer.other") },
  } as const satisfies Record<TroopType, PluralForms>;
  const DEEP_BEAST_NAMES = {
    foundation: message("table.DEEP_BEAST_NAMES.foundation"),
    core: message("table.DEEP_BEAST_NAMES.core"),
    mine: message("table.DEEP_BEAST_NAMES.mine"),
    altar: BEAST_NAMES.lich,
  } as const satisfies Record<DeepSiteFamily, string>;
  const DEEP_CAPTURE_LINES = {
    slew: (aspect: string, beast: string, site: string) =>
      message("table.DEEP_CAPTURE_LINES.slew", { aspect, beast, site }),
    seized: (aspect: string, site: string, previousAspect: string) =>
      message("table.DEEP_CAPTURE_LINES.seized", { aspect, site, previousAspect }),
  };
  const VICTORY = message("table.VICTORY");
  const ARMY_LOST = message("table.ARMY_LOST");
  const GUARD_HOLDS = message("table.GUARD_HOLDS");
  const ARMY_RELIC_KIND_NAMES = {
    Blade: message("table.ARMY_RELIC_KIND_NAMES.Blade"),
    Ward: message("table.ARMY_RELIC_KIND_NAMES.Ward"),
    StaminaRegen: message("table.ARMY_RELIC_KIND_NAMES.StaminaRegen"),
    Antidote: message("table.ARMY_RELIC_KIND_NAMES.Antidote"),
  } as const satisfies Record<ArmyRelicKind, string>;
  const AGES = {
    blitz: { game: message("table.AGES.blitz.game"), age: message("table.AGES.blitz.age") },
    frontier: { game: message("table.AGES.frontier.game"), age: message("table.AGES.frontier.age") },
    eternum: { game: message("table.AGES.eternum.game"), age: message("table.AGES.eternum.age") },
  } as const;
  const ageLine = (game: string, age: string) => message("table.ageLine", { game, age });
  const GAME_MODE_NAMES = {
    blitz: AGES.blitz.game,
    frontier: AGES.frontier.game,
    eternum: AGES.eternum.game,
  } as const;
  const TIME_WORDS = {
    justNow: message("table.TIME.justNow"),
    ago: (elapsed: string) => message("table.TIME.ago", { elapsed }),
    seconds: (count: number | string) => message("table.TIME.seconds", { count }),
    minutes: (count: number | string) => message("table.TIME.minutes", { count }),
    hours: (count: number | string) => message("table.TIME.hours", { count }),
    days: (count: number | string) => message("table.TIME.days", { count }),
    weeks: (count: number | string) => message("table.TIME.weeks", { count }),
    years: (count: number | string) => message("table.TIME.years", { count }),
    pastYears: message("table.TIME.pastYears"),
  };
  const AMOUNT_WORDS = {
    underOne: message("table.AMOUNT.underOne"),
    thousands: message("table.AMOUNT.thousands"),
    millions: message("table.AMOUNT.millions"),
    billions: message("table.AMOUNT.billions"),
    trillions: message("table.AMOUNT.trillions"),
    perMinute: (figure: string) => message("table.AMOUNT.perMinute", { figure }),
    ordinalEndings: {
      one: message("table.AMOUNT.ordinalEndings.one"),
      two: message("table.AMOUNT.ordinalEndings.two"),
      few: message("table.AMOUNT.ordinalEndings.few"),
      other: message("table.AMOUNT.ordinalEndings.other"),
    },
    population: (used: string, capacity: string) => message("table.AMOUNT.population", { used, capacity }),
  } as const;
  const RESOURCE_NAMES = {
    [ResourcesIds.Stone]: message("table.RESOURCE_NAMES.ResourcesIds.Stone"),
    [ResourcesIds.Coal]: message("table.RESOURCE_NAMES.ResourcesIds.Coal"),
    [ResourcesIds.Wood]: message("table.RESOURCE_NAMES.ResourcesIds.Wood"),
    [ResourcesIds.Copper]: message("table.RESOURCE_NAMES.ResourcesIds.Copper"),
    [ResourcesIds.Ironwood]: message("table.RESOURCE_NAMES.ResourcesIds.Ironwood"),
    [ResourcesIds.Obsidian]: message("table.RESOURCE_NAMES.ResourcesIds.Obsidian"),
    [ResourcesIds.Gold]: message("table.RESOURCE_NAMES.ResourcesIds.Gold"),
    [ResourcesIds.Silver]: message("table.RESOURCE_NAMES.ResourcesIds.Silver"),
    [ResourcesIds.Mithral]: message("table.RESOURCE_NAMES.ResourcesIds.Mithral"),
    [ResourcesIds.AlchemicalSilver]: message("table.RESOURCE_NAMES.ResourcesIds.AlchemicalSilver"),
    [ResourcesIds.ColdIron]: message("table.RESOURCE_NAMES.ResourcesIds.ColdIron"),
    [ResourcesIds.DeepCrystal]: message("table.RESOURCE_NAMES.ResourcesIds.DeepCrystal"),
    [ResourcesIds.Ruby]: message("table.RESOURCE_NAMES.ResourcesIds.Ruby"),
    [ResourcesIds.Diamonds]: message("table.RESOURCE_NAMES.ResourcesIds.Diamonds"),
    [ResourcesIds.Hartwood]: message("table.RESOURCE_NAMES.ResourcesIds.Hartwood"),
    [ResourcesIds.Ignium]: message("table.RESOURCE_NAMES.ResourcesIds.Ignium"),
    [ResourcesIds.TwilightQuartz]: message("table.RESOURCE_NAMES.ResourcesIds.TwilightQuartz"),
    [ResourcesIds.TrueIce]: message("table.RESOURCE_NAMES.ResourcesIds.TrueIce"),
    [ResourcesIds.Adamantine]: message("table.RESOURCE_NAMES.ResourcesIds.Adamantine"),
    [ResourcesIds.Sapphire]: message("table.RESOURCE_NAMES.ResourcesIds.Sapphire"),
    [ResourcesIds.EtherealSilica]: message("table.RESOURCE_NAMES.ResourcesIds.EtherealSilica"),
    [ResourcesIds.Dragonhide]: message("table.RESOURCE_NAMES.ResourcesIds.Dragonhide"),
    [ResourcesIds.Labor]: message("table.RESOURCE_NAMES.ResourcesIds.Labor"),
    [ResourcesIds.AncientFragment]: FRAGMENTS.other,
    [ResourcesIds.Donkey]: message("table.RESOURCE_NAMES.ResourcesIds.Donkey"),
    [ResourcesIds.Wheat]: message("table.RESOURCE_NAMES.ResourcesIds.Wheat"),
    [ResourcesIds.Fish]: message("table.RESOURCE_NAMES.ResourcesIds.Fish"),
    [ResourcesIds.Essence]: message("table.RESOURCE_NAMES.ResourcesIds.Essence"),
    [ResourcesIds.Research]: message("table.RESOURCE_NAMES.ResourcesIds.Research"),
    [ResourcesIds.SAT]: message("table.RESOURCE_NAMES.ResourcesIds.SAT"),
    [ResourcesIds.StaminaRelic1]: message("table.RESOURCE_NAMES.ResourcesIds.StaminaRelic1"),
    [ResourcesIds.StaminaRelic2]: message("table.RESOURCE_NAMES.ResourcesIds.StaminaRelic2"),
    [ResourcesIds.DamageRelic1]: message("table.RESOURCE_NAMES.ResourcesIds.DamageRelic1"),
    [ResourcesIds.DamageRelic2]: message("table.RESOURCE_NAMES.ResourcesIds.DamageRelic2"),
    [ResourcesIds.DamageReductionRelic1]: message("table.RESOURCE_NAMES.ResourcesIds.DamageReductionRelic1"),
    [ResourcesIds.DamageReductionRelic2]: message("table.RESOURCE_NAMES.ResourcesIds.DamageReductionRelic2"),
    [ResourcesIds.ExplorationRelic1]: message("table.RESOURCE_NAMES.ResourcesIds.ExplorationRelic1"),
    [ResourcesIds.ExplorationRelic2]: message("table.RESOURCE_NAMES.ResourcesIds.ExplorationRelic2"),
    [ResourcesIds.ExplorationRewardRelic1]: message("table.RESOURCE_NAMES.ResourcesIds.ExplorationRewardRelic1"),
    [ResourcesIds.ExplorationRewardRelic2]: message("table.RESOURCE_NAMES.ResourcesIds.ExplorationRewardRelic2"),
    [ResourcesIds.StructureDamageReductionRelic1]: message(
      "table.RESOURCE_NAMES.ResourcesIds.StructureDamageReductionRelic1",
    ),
    [ResourcesIds.StructureDamageReductionRelic2]: message(
      "table.RESOURCE_NAMES.ResourcesIds.StructureDamageReductionRelic2",
    ),
    [ResourcesIds.ProductionRelic1]: message("table.RESOURCE_NAMES.ResourcesIds.ProductionRelic1"),
    [ResourcesIds.ProductionRelic2]: message("table.RESOURCE_NAMES.ResourcesIds.ProductionRelic2"),
    [ResourcesIds.LaborProductionRelic1]: message("table.RESOURCE_NAMES.ResourcesIds.LaborProductionRelic1"),
    [ResourcesIds.LaborProductionRelic2]: message("table.RESOURCE_NAMES.ResourcesIds.LaborProductionRelic2"),
    [ResourcesIds.TroopProductionRelic1]: message("table.RESOURCE_NAMES.ResourcesIds.TroopProductionRelic1"),
    [ResourcesIds.TroopProductionRelic2]: message("table.RESOURCE_NAMES.ResourcesIds.TroopProductionRelic2"),
  } as const satisfies Record<Exclude<ResourcesIds, TroopResource | ResourcesIds.Lords>, string>;
  const RESOURCE_TIER_NAMES = {
    lords: message("table.RESOURCE_TIER_NAMES.lords"),
    relics: message("table.RESOURCE_TIER_NAMES.relics"),
    essence: message("table.RESOURCE_TIER_NAMES.essence"),
    labor: message("table.RESOURCE_TIER_NAMES.labor"),
    military: message("table.RESOURCE_TIER_NAMES.military"),
    transport: message("table.RESOURCE_TIER_NAMES.transport"),
    food: message("table.RESOURCE_TIER_NAMES.food"),
    materials: message("table.RESOURCE_TIER_NAMES.materials"),
  } as const satisfies Record<ResourceTier, string>;
  const STRUCTURE_NAMES = {
    [StructureType.Realm]: {
      one: message("table.STRUCTURE_NAMES.StructureType.Realm.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.Realm.other"),
    },
    [StructureType.Hyperstructure]: {
      one: message("table.STRUCTURE_NAMES.StructureType.Hyperstructure.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.Hyperstructure.other"),
    },
    [StructureType.Bank]: {
      one: message("table.STRUCTURE_NAMES.StructureType.Bank.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.Bank.other"),
    },
    [StructureType.Mine]: {
      one: message("table.STRUCTURE_NAMES.StructureType.Mine.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.Mine.other"),
    },
    [StructureType.Village]: {
      one: message("table.STRUCTURE_NAMES.StructureType.Village.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.Village.other"),
    },
    [StructureType.Camp]: {
      one: message("table.STRUCTURE_NAMES.StructureType.Camp.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.Camp.other"),
    },
    [StructureType.Rift]: {
      one: message("table.STRUCTURE_NAMES.StructureType.Rift.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.Rift.other"),
    },
    [StructureType.Ruin]: {
      one: message("table.STRUCTURE_NAMES.StructureType.Ruin.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.Ruin.other"),
    },
    [StructureType.Beasts]: {
      one: message("table.STRUCTURE_NAMES.StructureType.Beasts.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.Beasts.other"),
    },
    [StructureType.DeepSite]: {
      one: message("table.STRUCTURE_NAMES.StructureType.DeepSite.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.DeepSite.other"),
    },
    [StructureType.VeilBoss]: {
      one: message("table.STRUCTURE_NAMES.StructureType.VeilBoss.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.VeilBoss.other"),
    },
    [StructureType.DeepShadow]: {
      one: message("table.STRUCTURE_NAMES.StructureType.DeepShadow.one"),
      ...otherForms("table.STRUCTURE_NAMES.StructureType.DeepShadow.other"),
    },
  } as const satisfies Record<StructureType, PluralForms>;
  const REVERT_WORDS = {
    refused: message("table.REVERT.refused"),
    staleRelease: message("table.REVERT.staleRelease"),
    insufficientResources: message("table.REVERT.insufficientResources"),
    tileOccupied: message("table.REVERT.tileOccupied"),
    deepSettling: message("table.REVERT.deepSettling", { value: LAYER_NAMES[3] }),
    deepClosed: message("table.REVERT.deepClosed", {
      value: LAYER_NAMES[3],
      STRUCTURE_NAMES_StructureType_DeepShadow_one: STRUCTURE_NAMES[StructureType.DeepShadow].one,
    }),
    oathHeld: message("table.REVERT.oathHeld"),
    refillsSpent: message("table.REVERT.refillsSpent"),
    mapEdge: message("table.REVERT.mapEdge"),
    buildingPlace: message("table.REVERT.buildingPlace"),
    buildingClosed: message("table.REVERT.buildingClosed"),
    buildingTop: message("table.REVERT.buildingTop"),
    noMaker: message("table.REVERT.noMaker"),
    castleFirst: message("table.REVERT.castleFirst"),
    troopChoice: message("table.REVERT.troopChoice", { TRAINING_FOCUS }),
    armyLimit: message("table.REVERT.armyLimit"),
    castleStays: message("table.REVERT.castleStays"),
    noRealm: message("table.REVERT.noRealm"),
    gearAtMatchEnd: message("table.REVERT.gearAtMatchEnd"),
    seasonShopOnly: message("table.REVERT.seasonShopOnly"),
    noBlitzSeason: message("table.REVERT.noBlitzSeason"),
    campNotYours: message("table.REVERT.campNotYours"),
    skinUnavailable: message("table.REVERT.skinUnavailable"),
    notOneAccount: message("table.REVERT.notOneAccount"),
    pastureLimit: message("table.REVERT.pastureLimit"),
    pastureFull: message("table.REVERT.pastureFull"),
    noPasture: message("table.REVERT.noPasture"),
    questClaimed: message("table.REVERT.questClaimed"),
  } as const;
  const MINE_NAMES = {
    [RIFT_MINE_KIND]: {
      one: message("table.MINE_NAMES.RIFT_MINE_KIND.one"),
      ...otherForms("table.MINE_NAMES.RIFT_MINE_KIND.other"),
    },
    [FRAGMENT_MINE_KIND]: {
      one: message("table.MINE_NAMES.FRAGMENT_MINE_KIND.one"),
      ...otherForms("table.MINE_NAMES.FRAGMENT_MINE_KIND.other"),
    },
  } as const satisfies Record<MineKind, PluralForms>;
  const SCOUTS_LODGE = message("table.SCOUTS_LODGE");
  const BLITZ_BUILDING_NAMES = {
    [BuildingType.ResourceWheat]: FRONTIER_BUILDING_NAMES[BuildingType.ResourceWheat],
    [BuildingType.ResourceFish]: {
      one: message("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceFish.one"),
      ...otherForms("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceFish.other"),
    },
    [BuildingType.ResourceLabor]: FRONTIER_BUILDING_NAMES[BuildingType.ResourceLabor],
    [BuildingType.ResourceWood]: {
      one: message("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceWood.one"),
      ...otherForms("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceWood.other"),
    },
    [BuildingType.ResourceColdIron]: {
      one: message("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceColdIron.one"),
      ...otherForms("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceColdIron.other"),
    },
    [BuildingType.ResourceIronwood]: {
      one: message("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceIronwood.one"),
      ...otherForms("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceIronwood.other"),
    },
    [BuildingType.ResourceGold]: {
      one: message("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceGold.one"),
      ...otherForms("table.BLITZ_BUILDING_NAMES.BuildingType.ResourceGold.other"),
    },
    [BuildingType.ResourceKnightT1]: FRONTIER_BUILDING_NAMES[BuildingType.ResourceKnightT1],
    [BuildingType.ResourceArcherT1]: FRONTIER_BUILDING_NAMES[BuildingType.ResourceArcherT1],
    [BuildingType.ResourcePaladinT1]: {
      one: SCOUTS_LODGE,
      ...otherForms("table.BLITZ_BUILDING_NAMES.BuildingType.ResourcePaladinT1.other"),
    },
  } as const satisfies Record<BlitzBuilding, PluralForms>;
  const BUILDING_NAMES = {
    [BuildingType.None]: message("table.BUILDING_NAMES.BuildingType.None"),
    [BuildingType.WorkersHut]: message("table.BUILDING_NAMES.BuildingType.WorkersHut"),
    [BuildingType.Storehouse]: message("table.BUILDING_NAMES.BuildingType.Storehouse"),
    [BuildingType.ResourceStone]: message("table.BUILDING_NAMES.BuildingType.ResourceStone"),
    [BuildingType.ResourceCoal]: message("table.BUILDING_NAMES.BuildingType.ResourceCoal"),
    [BuildingType.ResourceWood]: BLITZ_BUILDING_NAMES[BuildingType.ResourceWood].one,
    [BuildingType.ResourceCopper]: message("table.BUILDING_NAMES.BuildingType.ResourceCopper"),
    [BuildingType.ResourceIronwood]: BLITZ_BUILDING_NAMES[BuildingType.ResourceIronwood].one,
    [BuildingType.ResourceObsidian]: message("table.BUILDING_NAMES.BuildingType.ResourceObsidian"),
    [BuildingType.ResourceGold]: BLITZ_BUILDING_NAMES[BuildingType.ResourceGold].one,
    [BuildingType.ResourceSilver]: message("table.BUILDING_NAMES.BuildingType.ResourceSilver"),
    [BuildingType.ResourceMithral]: message("table.BUILDING_NAMES.BuildingType.ResourceMithral"),
    [BuildingType.ResourceAlchemicalSilver]: message("table.BUILDING_NAMES.BuildingType.ResourceAlchemicalSilver"),
    [BuildingType.ResourceColdIron]: BLITZ_BUILDING_NAMES[BuildingType.ResourceColdIron].one,
    [BuildingType.ResourceDeepCrystal]: message("table.BUILDING_NAMES.BuildingType.ResourceDeepCrystal"),
    [BuildingType.ResourceRuby]: message("table.BUILDING_NAMES.BuildingType.ResourceRuby"),
    [BuildingType.ResourceDiamonds]: message("table.BUILDING_NAMES.BuildingType.ResourceDiamonds"),
    [BuildingType.ResourceHartwood]: message("table.BUILDING_NAMES.BuildingType.ResourceHartwood"),
    [BuildingType.ResourceIgnium]: message("table.BUILDING_NAMES.BuildingType.ResourceIgnium"),
    [BuildingType.ResourceTwilightQuartz]: message("table.BUILDING_NAMES.BuildingType.ResourceTwilightQuartz"),
    [BuildingType.ResourceTrueIce]: message("table.BUILDING_NAMES.BuildingType.ResourceTrueIce"),
    [BuildingType.ResourceAdamantine]: message("table.BUILDING_NAMES.BuildingType.ResourceAdamantine"),
    [BuildingType.ResourceSapphire]: message("table.BUILDING_NAMES.BuildingType.ResourceSapphire"),
    [BuildingType.ResourceEtherealSilica]: message("table.BUILDING_NAMES.BuildingType.ResourceEtherealSilica"),
    [BuildingType.ResourceDragonhide]: message("table.BUILDING_NAMES.BuildingType.ResourceDragonhide"),
    [BuildingType.ResourceLabor]: BLITZ_BUILDING_NAMES[BuildingType.ResourceLabor].one,
    [BuildingType.ResourceAncientFragment]: FRAGMENTS.other,
    [BuildingType.ResourceDonkey]: message("table.BUILDING_NAMES.BuildingType.ResourceDonkey"),
    [BuildingType.ResourceKnightT1]: BLITZ_BUILDING_NAMES[BuildingType.ResourceKnightT1].one,
    [BuildingType.ResourceKnightT2]: TROOP_WORDS.Knight.T2.other,
    [BuildingType.ResourceKnightT3]: TROOP_WORDS.Knight.T3.other,
    [BuildingType.ResourceArcherT1]: BLITZ_BUILDING_NAMES[BuildingType.ResourceArcherT1].one,
    [BuildingType.ResourceArcherT2]: TROOP_WORDS.Archer.T2.other,
    [BuildingType.ResourceArcherT3]: TROOP_WORDS.Archer.T3.other,
    [BuildingType.ResourcePaladinT1]: BLITZ_BUILDING_NAMES[BuildingType.ResourcePaladinT1].one,
    [BuildingType.ResourcePaladinT2]: TROOP_WORDS.Paladin.T2.other,
    [BuildingType.ResourcePaladinT3]: TROOP_WORDS.Paladin.T3.other,
    [BuildingType.ResourceWheat]: BLITZ_BUILDING_NAMES[BuildingType.ResourceWheat].one,
    [BuildingType.ResourceFish]: BLITZ_BUILDING_NAMES[BuildingType.ResourceFish].one,
    [BuildingType.ResourceEssence]: message("table.BUILDING_NAMES.BuildingType.ResourceEssence"),
    [BuildingType.ResourceResearch]: message("table.BUILDING_NAMES.BuildingType.ResourceResearch"),
    [BuildingType.RationsDepot]: FRONTIER_BUILDING_NAMES[BuildingType.RationsDepot].one,
    [BuildingType.SupplyYard]: message("table.BUILDING_NAMES.BuildingType.SupplyYard"),
    [BuildingType.ScoutsLodge]: SCOUTS_LODGE,
    [BuildingType.ConscriptionCamp]: FRONTIER_BUILDING_NAMES[BuildingType.ConscriptionCamp].one,
    [BuildingType.LaborStore]: FRONTIER_BUILDING_NAMES[BuildingType.LaborStore].one,
    [BuildingType.WheatStore]: FRONTIER_BUILDING_NAMES[BuildingType.WheatStore].one,
    [BuildingType.TroopStore]: FRONTIER_BUILDING_NAMES[BuildingType.TroopStore].one,
    [BuildingType.Pond]: FRONTIER_BUILDING_NAMES[BuildingType.Pond].one,
    [BuildingType.Garden]: FRONTIER_BUILDING_NAMES[BuildingType.Garden].one,
    [BuildingType.Meadow]: FRONTIER_BUILDING_NAMES[BuildingType.Meadow].one,
    [BuildingType.Orchard]: FRONTIER_BUILDING_NAMES[BuildingType.Orchard].one,
    [BuildingType.Grove]: FRONTIER_BUILDING_NAMES[BuildingType.Grove].one,
    [BuildingType.Pasture]: FRONTIER_BUILDING_NAMES[BuildingType.Pasture].one,
    [BuildingType.DonkeyStable]: FRONTIER_BUILDING_NAMES[BuildingType.DonkeyStable].one,
    [BuildingType.Armory]: FRONTIER_BUILDING_NAMES[BuildingType.Armory].one,
    [BuildingType.Tavern]: FRONTIER_BUILDING_NAMES[BuildingType.Tavern].one,
  } as const satisfies Record<BuildingType, string>;
  const REALM_LEVEL_NAMES = {
    [RealmLevels.Settlement]: message("table.REALM_LEVEL_NAMES.RealmLevels.Settlement"),
    [RealmLevels.City]: message("table.REALM_LEVEL_NAMES.RealmLevels.City"),
    [RealmLevels.Kingdom]: message("table.REALM_LEVEL_NAMES.RealmLevels.Kingdom"),
    [RealmLevels.Empire]: message("table.REALM_LEVEL_NAMES.RealmLevels.Empire"),
  } as const satisfies Record<RealmLevels, string>;
  const GUARD_SLOT_NAMES = {
    [GuardSlot.Delta]: message("table.GUARD_SLOT_NAMES.GuardSlot.Delta"),
    [GuardSlot.Gamma]: message("table.GUARD_SLOT_NAMES.GuardSlot.Gamma"),
    [GuardSlot.Beta]: message("table.GUARD_SLOT_NAMES.GuardSlot.Beta"),
    [GuardSlot.Alpha]: message("table.GUARD_SLOT_NAMES.GuardSlot.Alpha"),
  } as const satisfies Record<GuardSlot, string>;
  const QUEST_WORDS = {
    [quest.DEPLOY]: {
      name: message("table.QUEST.quest.DEPLOY.name"),
      verb: message("table.QUEST.quest.DEPLOY.verb"),
      unit: { one: message("table.QUEST.quest.DEPLOY.unit.one"), ...otherForms("table.QUEST.quest.DEPLOY.unit.other") },
    },
    [quest.MAP]: {
      name: message("table.QUEST.quest.MAP.name"),
      verb: message("table.QUEST.quest.MAP.verb"),
      unit: { one: message("table.QUEST.quest.MAP.unit.one"), ...otherForms("table.QUEST.quest.MAP.unit.other") },
    },
    [quest.HUNT]: {
      name: message("table.QUEST.quest.HUNT.name"),
      verb: message("table.QUEST.quest.HUNT.verb"),
      unit: { one: message("table.QUEST.quest.HUNT.unit.one"), ...otherForms("table.QUEST.quest.HUNT.unit.other") },
    },
    [quest.UPGRADE]: {
      name: message("table.QUEST.quest.UPGRADE.name"),
      verb: message("table.QUEST.quest.UPGRADE.verb"),
      unit: {
        one: message("table.QUEST.quest.UPGRADE.unit.one"),
        ...otherForms("table.QUEST.quest.UPGRADE.unit.other"),
      },
    },
  } as const satisfies Record<QuestId, { name: string; verb: string; unit: PluralForms }>;
  const BOON_NAMES = {
    Traveller: { boon: message("table.BOON_NAMES.Traveller.boon"), bane: message("table.BOON_NAMES.Traveller.bane") },
    Hunter: { boon: message("table.BOON_NAMES.Hunter.boon"), bane: message("table.BOON_NAMES.Hunter.bane") },
    Worker: { boon: message("table.BOON_NAMES.Worker.boon"), bane: message("table.BOON_NAMES.Worker.bane") },
    Warrior: { boon: message("table.BOON_NAMES.Warrior.boon"), bane: message("table.BOON_NAMES.Warrior.bane") },
  } as const satisfies Record<NativeRows["BoonDay"]["banes"][number]["kind"], { boon: string; bane: string }>;
  const en = {
    unknown: UNKNOWN,
    brand: BRAND,
    wordGap: WORD_GAP,
    lords: LORDS,
    fragments: FRAGMENTS,
    ancientSeal: SEASON_PASS,
    trainingFocus: TRAINING_FOCUS,
    faction: FACTION,
    tier: TIER_WORDS,
    shrineUsedLine: SHRINE_USED_LINE,
    petFreedLine: (beast: string) => message("table.petFreedLine", { beast }),
    shrineUsed: SHRINE_USED,
    wellUsedLine,
    points: POINTS,
    troop: TROOP_WORDS,
    frontierTroopNames: FRONTIER_TROOP_NAMES,
    combatClass: COMBAT_CLASS_WORDS,
    frontierBuildingNames: FRONTIER_BUILDING_NAMES,
    blitzBuildingNames: BLITZ_BUILDING_NAMES,
    layerNames: LAYER_NAMES,
    eternumMapNames: ETERNUM_MAP_NAMES,
    petNames: PET_NAMES,
    beastNames: BEAST_NAMES,
    beastFamilyNames: BEAST_FAMILY_NAMES,
    deepBeastNames: DEEP_BEAST_NAMES,
    stragglerNames: STRAGGLER_NAMES,
    deepCaptureLines: DEEP_CAPTURE_LINES,
    victory: VICTORY,
    armyLost: ARMY_LOST,
    guardHolds: GUARD_HOLDS,
    armyRelicKindNames: ARMY_RELIC_KIND_NAMES,
    revert: REVERT_WORDS,
    ages: AGES,
    ageLine,
    gameModeNames: GAME_MODE_NAMES,
    time: TIME_WORDS,
    amount: AMOUNT_WORDS,
    resourceNames: RESOURCE_NAMES,
    resourceTierNames: RESOURCE_TIER_NAMES,
    site: message("table.site"),
    structureNames: STRUCTURE_NAMES,
    mineNames: MINE_NAMES,
    buildingNames: BUILDING_NAMES,
    realmLevelNames: REALM_LEVEL_NAMES,
    guardSlotNames: GUARD_SLOT_NAMES,
    quests: QUEST_WORDS,
    boons: BOON_NAMES,
    alerts: ALERT_WORDS,
    seasonName: (season: number) => message("table.seasonName", { season }),
  } as const;
  return en;
}
export let sharedWords: Translation<ReturnType<typeof makeSharedWords>> = makeSharedWords();
onLanguageChange(() => {
  sharedWords = makeSharedWords();
});
