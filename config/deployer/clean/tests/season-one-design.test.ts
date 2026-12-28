import { describe, expect, test } from "bun:test";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import {
  nativeAchievementConstants as achievementIds,
  nativeFragmentConstants as fragments,
  nativeOathConstants as oaths,
  nativeQuestConstants as questRules,
  nativeResearchConstants as research,
  nativeRuleConstants as rules,
  nativeStructureConstants as structures,
} from "../../../../contracts/l3/world-native/schema/balance.gen";
import { BuildingType, RealmLevels, RESOURCE_PRECISION, ResourcesIds } from "../../../../packages/types/src/constants";
import { beastOfPetKind } from "../../../../packages/types/src/words/nouns";
import { seasonOneDesign } from "../../../source/frontier/season-one-design";
import { FRONTIER_S1_PRESET_ID } from "../../../source/common/native-preset-modes";
import { gameClockScale } from "../../../source/common/season-clock";
import { nativePresetForId } from "../../../source/native";
import { researchRowIds } from "../../../source/frontier/native";

type Amount = { resource_type: number; amount: string };
type Design = typeof seasonOneDesign;

const definition = release.definition;
const board = definition.structures.board.Some;
const researchRules = definition.structures.research_rules.Some;
const deep = definition.economy.deep.Some;
const deepRings = definition.economy.deep_rings;
const siteRings = (rings: (typeof deepRings)[number]) => rings.filter(({ sites }) => sites.length > 0);
const quests = definition.economy.quests.Some;
const questTargets = (kind: number) => quests.base_counts.slice(kind * 4, kind * 4 + 4);
const { boons, race_goal: raceGoal } = definition.economy;
const gloryRules = definition.economy.glory.Some;
const stamina = definition.rules.troop_stamina_config;
const limits = definition.rules.troop_limit_config;
const damage = definition.rules.troop_damage_config;
const rings = definition.settlement.rings;

const FIXED_ONE = 2n ** 64n;
const SECONDS_PER_HOUR = 3600;
const STAMINA_TICKS_PER_HOUR = SECONDS_PER_HOUR / definition.rules.tick_config.armies_tick_in_seconds;

const whole = (precise: string | number) => Number(precise) / RESOURCE_PRECISION;
const fixed = (value: string | number) => Number(BigInt(value)) / Number(FIXED_ONE);
const percent = (bps: number) => bps / 100;
const hundredths = (value: number) => Math.round(value * 100) / 100;
const perHour = (perSecond: string | number) => hundredths(whole(perSecond) * SECONDS_PER_HOUR);
const amountOf = (amounts: Amount[], resource: ResourcesIds) =>
  whole(amounts.find(({ resource_type }) => resource_type === resource)?.amount ?? 0);
const named = <Name extends string>(names: Record<Name, number>, id: number) =>
  (Object.keys(names) as Name[]).find((name) => names[name] === id) ?? `unnamed ${id}`;
const realmMax = definition.structures.upgrade_limits.realm_max;
const castles = [RealmLevels.Settlement, RealmLevels.City, RealmLevels.Kingdom, RealmLevels.Empire];
const opensAt = () =>
  Object.fromEntries(
    structures.OPENS_AT_LEVELS.map((level, index) => [index + 1, level > realmMax ? null : level]),
  ) as Design["buildings"]["opensAt"];
const opensAtOf = (category: number) => structures.OPENS_AT_LEVELS[category - 1];
const firstLaborByCastle = () =>
  castles.map((castle) => {
    const prices = new Set(
      definition.structures.buildings
        .filter(({ category }) => opensAtOf(category) === castle)
        .map(({ rule }) => amountOf(rule.simple_cost, ResourcesIds.Labor)),
    );
    if (prices.size !== 1) throw new Error(`The buildings a castle ${castle} opens cost ${[...prices].join(", ")}`);
    return [...prices][0]!;
  });
const generatedResearch = () => ({
  firstEssence: researchRules.first_essence.map(whole),
  doctrineStepPercent: percent(researchRules.doctrine_step_bps),
  homecomingStepPercent: percent(researchRules.homecoming_step_bps),
  rows: Object.fromEntries(
    researchRules.rows.map(({ row, opens_at, last_level, ladder }) => [
      named(researchRowIds, row),
      { opensAt: opens_at, lastLevel: last_level, ladder },
    ]),
  ) as Design["research"]["rows"],
});
const natureGainPercent = () => {
  const gains: Record<number, Record<number, number>> = {};
  for (const { place, building, gain_bps } of definition.structures.nature_rules.Some.gains)
    (gains[place] ??= {})[building] = percent(gain_bps);
  return gains as Design["buildings"]["natureGainPercent"];
};
const placeRules = () => {
  const { far_bps, copy_bps, joined_bps, rooms, growing, likings } = definition.structures.place_rules.Some;
  const neighbourOf = (id: number) =>
    id === research.CASTLE_NEIGHBOUR ? "castle" : id === research.EDGE_NEIGHBOUR ? "edge" : id;
  const likingOf = (place: number) => {
    const rows = likings.filter((row) => row.place === place);
    const named = (liked: boolean) =>
      rows.filter((row) => row.liked === liked).map(({ neighbour }) => neighbourOf(neighbour));
    return { likes: named(true), dislikes: named(false), stepPercent: percent(rows[0]!.step_bps) };
  };
  const likingsByPlace: Record<number, ReturnType<typeof likingOf>> = {};
  for (const { place } of likings) likingsByPlace[place] ??= likingOf(place);
  return {
    likings: likingsByPlace as Design["buildings"]["placeRules"]["likings"],
    farPercent: percent(far_bps),
    copyPercent: percent(copy_bps),
    joinedPercent: percent(joined_bps),
    roomsPerTile: rooms,
    growing,
  };
};
const generatedPets = () => {
  const pets = definition.structures.pet_rules.Some;
  return {
    chancePercent: percent(pets.chance_bps),
    newKindChancePercent: percent(pets.new_chance_bps),
    newKindByWin: pets.new_by_win,
    percentPerKindFreed: percent(pets.kind_bps),
    percentPerFamilyFreed: percent(pets.family_bps),
    strengthPercent: Object.fromEntries(
      pets.kind_strengths_bps.map((strength, index) => [beastOfPetKind(index + 1).model, percent(strength)]),
    ) as Design["pets"]["strengthPercent"],
  };
};
const generatedFishing = () => {
  const { wait_seconds, shimmer_bps, strengths_bps, chances_bps } = definition.structures.fish_rules.Some;
  const bySize = ([small, deepWater, rare]: number[]) => ({
    small: percent(small!),
    deep: percent(deepWater!),
    rare: percent(rare!),
  });
  return {
    secondsBetweenCatches: wait_seconds,
    strengthPercentBySize: bySize(strengths_bps),
    chancePercentByLake: [0, 3, 6].map((first) => bySize(chances_bps.slice(first, first + 3))),
    shimmerPercent: percent(shimmer_bps),
  };
};
const hasPopulation = () =>
  definition.rules.building_config.base_population > 0 ||
  definition.structures.buildings.some(({ rule }) => rule.population_cost > 0 || rule.capacity_grant > 0);
const realmRatePerHour = (resource: ResourcesIds) =>
  perHour(definition.resources.resources.find(({ resource_type }) => resource_type === resource)!.realm_rate);
const contractName = (achievement: string) =>
  achievement.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase() as keyof typeof achievementIds;
const stepsOf = (achievement: string) => {
  const length = gloryRules.glory_by_steps.length;
  const first = (Number(achievementIds[contractName(achievement)]) - 1) * length;
  return gloryRules.achievement_steps.slice(first, first + length).filter((step) => Number(step) > 0);
};
const generatedAchievements = () =>
  Object.fromEntries(
    Object.entries(seasonOneDesign.glory.achievements).map(([achievement, steps]) => [
      achievement,
      "times" in steps ? { times: stepsOf(achievement).map(Number) } : { amounts: stepsOf(achievement).map(whole) },
    ]),
  ) as Design["glory"]["achievements"];
function generatedSeasonOne(): Design {
  return {
    clock: {
      armyTickSeconds: definition.rules.tick_config.armies_tick_in_seconds,
      staminaPerTick: stamina.stamina_gain_per_tick,
      staminaBar: stamina.stamina_initial,
      dayUnitSeconds: definition.rules.day_unit_seconds,
      seasonDays: Number(raceGoal.season_days),
      speed: gameClockScale(nativePresetForId(FRONTIER_S1_PRESET_ID)),
    },
    realm: {
      upgradeLabor: definition.structures.upgrades.map(({ costs }) => amountOf(costs, ResourcesIds.Labor)),
      baseStore: [
        board.settlement_resource_cap,
        board.city_resource_cap,
        board.kingdom_resource_cap,
        board.empire_resource_cap,
      ],
      castleLaborPerHour: realmRatePerHour(ResourcesIds.Labor),
      storeBuildingPercent: percent(board.storage_step_bps),
      population: hasPopulation(),
    },
    start: {
      knights: amountOf(definition.settlement.realms.resources, ResourcesIds.Knight),
      wheat: amountOf(definition.settlement.realms.resources, ResourcesIds.Wheat),
      labor: amountOf(definition.settlement.realms.resources, ResourcesIds.Labor),
    },
    buildings: {
      opensAt: opensAt(),
      firstLaborByCastle: firstLaborByCastle(),
      copySurchargePercent: percent(definition.rules.building_config.base_cost_percent_increase),
      demolitionRefundPercent: percent(board.demolition_refund_bps),
      natureGainPercent: natureGainPercent(),
      placeRules: placeRules(),
    },
    pets: generatedPets(),
    fishing: generatedFishing(),
    ratesPerHour: {
      farmWheat: realmRatePerHour(ResourcesIds.Wheat),
      workshopLabor: perHour(board.workshop_rate),
      barracksKnights: realmRatePerHour(ResourcesIds.Knight),
      rangeArchers: realmRatePerHour(ResourcesIds.Archer),
      lodgeScouts: realmRatePerHour(ResourcesIds.Paladin),
      researchStepPercent: percent(board.output_step_bps),
      rationStepWheat: whole(board.ration_step),
      wheatPerTroopMade: amountOf(
        definition.resources.production.find(({ resource_type }) => resource_type === ResourcesIds.Knight)!.recipe
          .simple_inputs,
        ResourcesIds.Wheat,
      ),
    },
    research: generatedResearch(),
    armies: {
      armiesByLevel: [limits.settlement_armies, limits.city_armies, limits.kingdom_armies, limits.empire_armies],
      largestByLevel: [
        limits.settlement_deployment_cap,
        limits.city_deployment_cap,
        limits.kingdom_deployment_cap,
        limits.empire_deployment_cap,
      ],
      wheatPerTroopPerTile: whole(stamina.stamina_travel_wheat_cost),
      wheatPerTroopPerReveal: whole(stamina.stamina_explore_wheat_cost),
      oathSlotsAtStart: research.OATH_SLOTS_FIRST,
    },
    troops: {
      knightDamage: fixed(damage.t1_damage_value),
      damageFactor: fixed(damage.damage_scaling_factor),
      terrainBonus: damage.damage_biome_bonus_num,
      archerDamagePercent: rules.FRONTIER_ARCHER_DAMAGE_PERCENT,
      scoutDamagePercent: rules.FRONTIER_SCOUT_DAMAGE_PERCENT,
      scoutRevealStamina: rules.SCOUT_EXPLORE_STAMINA,
    },
    stamina: {
      reveal: stamina.stamina_explore_stamina_cost,
      move: stamina.stamina_travel_stamina_cost,
      attack: stamina.stamina_attack_req,
      defence: stamina.stamina_defense_req,
      wellPercent: rules.WELL_REFILL_PERCENT,
      researchStepStamina: rules.RESEARCH_STEP_STAMINA,
    },
    oaths: {
      count: definition.settlement.order_aspects.length,
      powerDamagePercent: oaths.POWER_DAMAGE_PERCENT,
      skillDamagePercent: oaths.SKILL_DAMAGE_PERCENT,
      skillBelowStamina: oaths.SKILL_BELOW_STAMINA,
      twinsDamagePercent: oaths.TWINS_DAMAGE_PERCENT,
      giantsReductionPercent: oaths.GIANTS_REDUCTION_PERCENT,
      protectionReductionPercent: oaths.PROTECTION_REDUCTION_PERCENT,
      vitriolReductionTroops: oaths.VITRIOL_TROOPS_PER_TICK,
      angerAttackStamina: oaths.ANGER_ATTACK_STAMINA,
      furyRefundPercent: oaths.FURY_REFUND_PERCENT,
      titansStamina: oaths.TITANS_STAMINA,
      enlightenmentStaminaPerHour:
        stamina.stamina_gain_per_tick * STAMINA_TICKS_PER_HOUR + oaths.ENLIGHTENMENT_REGEN_STAMINA,
      foxRevealDiscountPercent: oaths.FOX_REVEAL_DISCOUNT_PERCENT,
      reflectionWellPercent: oaths.REFLECTION_WELL_PERCENT,
      detectionEmptyRevealLimit: oaths.DETECTION_EMPTY_REVEAL_LIMIT,
      brilliancePayPercent: oaths.BRILLIANCE_PAY_PERCENT,
      ragePayPercent: oaths.RAGE_PAY_PERCENT,
      perfectionPayPercent: oaths.PERFECTION_PAY_PERCENT,
      perfectionLossPercent: oaths.PERFECTION_LOSS_PERCENT,
    },
    relics: {
      bladePercentPerTier: percent(rules.RELIC_BLADE_BPS),
      wardPercentPerTier: percent(rules.RELIC_WARD_BPS),
      staminaRegenPercentPerTier: rules.STAMINA_REGEN_RELIC_STEP_PERCENT,
      antidoteTroopsPerTier: rules.RELIC_ANTIDOTE_TROOPS_PER_RANK,
      secondsPerTier: definition.rules.relic_seconds_per_rank,
      tiers: rules.ATTRIBUTE_CAP,
    },
    exploration: {
      siteOddsPercentByLayerAndRing: rings.rules.map((layer) =>
        layer.map(({ discovery }) => ({
          herd: percent(discovery.herd_bps),
          band: percent(discovery.band_bps),
          camp: percent(discovery.camp_bps),
          rift: percent(discovery.rift_bps),
          shrine: percent(discovery.shrine_bps),
          well: percent(discovery.well_bps),
        })),
      ),
      emptyRevealsBeforeFind: Math.max(...rings.rules.flat().map(({ discovery }) => discovery.empty_reveal_limit)),
      spireFoundByReveal: rules.SPIRE_REVEAL_LIMIT,
      guardPayPercentByLayerAndRing: rings.rules.map((layer) => layer.map(({ pay_percent }) => pay_percent)),
      emptyTilePayPercentByLayer: rings.rules.map((layer) =>
        Math.max(...layer.map(({ reveal_percent }) => reveal_percent)),
      ),
    },
    beasts: {
      ringWidth: rings.width,
      troopsByLayerAndRing: rings.rules.map((layer) => layer.map(({ troops }) => troops)),
      spreadPercent: Math.max(...rings.rules.flat().map(({ spread_percent }) => spread_percent)),
      darkGrowthPercentByLayer: rings.rules.map((layer) => layer.at(-1)!.growth_percent),
      veilBoss: {
        firstPoints: rings.veil_boss.points_base,
        lastPoints: rings.veil_boss.points_limit,
        troopsPerPoint: rings.veil_boss.troops_per_point,
        firstRingCountPercent: rings.veil_boss.first_ring_percent,
      },
      bossPowers: {
        venomTroopsPerPoint: rings.boss_powers.venom_troops,
        drainStaminaPerPoint: rings.boss_powers.drain_stamina,
        charmPercentPerPoint: rings.boss_powers.charm_bps / 100,
        executionPercentPerPoint: rings.boss_powers.execution_bps / 100,
        infernoPercentPerPoint: rings.boss_powers.inferno_bps / 100,
        infernoSteps: rings.boss_powers.inferno_steps,
        thickHidePercentPerPoint: rings.boss_powers.thick_hide_bps / 100,
      },
      deepShadow: {
        deepGuardsPercent: rings.deep_shadow.guards_percent,
        deadPercent: rings.deep_shadow.dead_percent,
        stragglerPercent: rings.deep_shadow.straggler_percent,
      },
      stragglersPerRelic: rings.stragglers_per_relic,
    },
    fragments: {
      sealDailyQuest: fragments.SEAL_DAILY_QUEST_FRAGMENTS,
      welcomeDailyQuest: fragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS,
      oathReroll: fragments.ITEM_PRICE_OATH_REROLL,
      ancientSeal: fragments.SEAL_FRAGMENTS,
    },
    quest: {
      deploy: questTargets(questRules.DEPLOY),
      map: questTargets(questRules.MAP),
      hunt: questTargets(questRules.HUNT),
      upgrade: questTargets(questRules.UPGRADE),
      upgradeDaysBefore: questRules.UPGRADE_DAYS_BEFORE,
      labor: Number(quests.labor),
      essence: Number(quests.essence),
      bonusPercent: quests.bonus_percent,
      realmBonusPercent: questRules.REALM_BONUS_PERCENT,
    },
    boons: {
      bar: deep.altar_threshold,
      travellerPercent: boons.traveller_percent,
      hunterPercent: boons.hunter_percent,
      workerPercent: boons.worker_percent,
      warriorPercent: boons.warrior_percent,
    },
    deep: {
      ringSpacing: deep.ring_spacing,
      growth: deep.growth,
      sites: deepRings.map((rings) => rings.flatMap(({ sites }) => sites).length),
      guardTroops: deepRings.map((rings) => siteRings(rings).map(({ guard }) => whole(guard))),
      poisonPerTick: deepRings.map((rings) => rings.map(({ poison }) => whole(poison))),
      payPerTick: deepRings.map((rings) => siteRings(rings).map(({ pay }) => whole(pay))),
      buildingPay: deep.building_pay,
      slots: rules.DEEP_GUARD_SLOTS,
    },
    race: { height: raceGoal.height },
    glory: {
      byStep: gloryRules.glory_by_steps,
      questRenownPercent: gloryRules.quest_renown_percent,
      renownQuestLimit: gloryRules.renown_quest_limit,
      gardenPlaceKinds: gloryRules.garden_place_kinds,
      tacticianFoePercent: gloryRules.tactician_foe_percent,
      tacticianLossPercent: gloryRules.tactician_loss_percent,
      raiderHeldTicks: gloryRules.raider_held_ticks,
      warlordTroopsPerRealm: whole(gloryRules.warlord_troops_per_realm),
      achievements: generatedAchievements(),
    },
  };
}

describe("the Season 1 release against the design of record", () => {
  const generated = generatedSeasonOne();
  const systems = Object.keys(seasonOneDesign) as (keyof Design)[];

  test.each(systems)("%s holds the design's numbers", (system) => {
    expect(generated[system]).toEqual(seasonOneDesign[system]);
  });

  test("a place alone raises its own buildings by a twentieth, and a Garden every building by a tenth", () => {
    const raised = (place: BuildingType) =>
      definition.structures.nature_rules.Some.gains
        .filter((gain) => gain.place === place)
        .map(({ building, gain_bps }) => [building, percent(gain_bps)]);
    const troops = [BuildingType.ResourceKnightT1, BuildingType.ResourceArcherT1, BuildingType.ScoutsLodge];
    const every = [BuildingType.ResourceLabor, BuildingType.ResourceWheat, ...troops];
    expect(raised(BuildingType.Pond)).toEqual([[BuildingType.ResourceWheat, 5]]);
    expect(raised(BuildingType.Tavern)).toEqual([[BuildingType.ResourceLabor, 5]]);
    expect(new Map(raised(BuildingType.Pasture) as [number, number][])).toEqual(new Map(troops.map((b) => [b, 5])));
    expect(new Map(raised(BuildingType.Garden) as [number, number][])).toEqual(new Map(every.map((b) => [b, 10])));
  });

  test("the starting labor covers one of each building a Settlement opens", () => {
    const { opensAt: castleOf, firstLaborByCastle: firstLabor } = generated.buildings;
    const settlementKinds = Object.values(castleOf).filter((castle) => castle === RealmLevels.Settlement).length;
    expect(generated.start.labor).toBeGreaterThanOrEqual(settlementKinds * firstLabor[RealmLevels.Settlement]!);
  });
});
