import { nativeQuestConstants as quest } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { DAYS_PER_BAG } from "@bibliothecadao/eternum/expeditions";
import type { AchievementSteps, FindKind } from "../../../source/common/native-preset";
import { buildingIds } from "../../../source/frontier/native";
import { nativePresetForId, nativePresetIdFor } from "../../../source/native";
import { loadNativePresetConfiguration } from "../registrar/native-preset";
import {
  RESOURCE_PRECISION,
  ResourcesIds,
  VICTORY_POINTS_MULTIPLIER,
  deepSites,
  type Config,
} from "@bibliothecadao/types";
import { CairoCustomEnum, CairoOption, CairoOptionVariant } from "starknet";
import {
  buildBiomeClimateConfig,
  buildCapacityConfig,
  buildMapConfig,
  buildStructureCapacityConfig,
  buildTroopDamageConfig,
  buildTroopLimitConfig,
  buildTroopStaminaConfig,
} from "../registrar/preset";
import { villageResourcePool, withdrawalRetention } from "../../../source/common/native-data";

function required<T>(values: Record<number, T> | Record<string, T>, key: number, name: string): T {
  const value = (values as Record<number, T | undefined>)[key];
  if (value === undefined) throw new Error(`Missing ${name} for ${key}`);
  return value;
}

function scaled(value: number, precision = RESOURCE_PRECISION): bigint {
  if (Number.isSafeInteger(value) && value >= 0) return BigInt(value) * BigInt(precision);
  const amount = Math.round(value * precision);
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error(`Invalid resource amount ${value}`);
  return BigInt(amount);
}

function amounts(resources: Array<{ resource: number; amount: number }>, precision: number) {
  return resources.map(({ resource, amount }) => ({ resource_type: resource, amount: scaled(amount, precision) }));
}

function hasNoProduction(resource: number) {
  return (resource >= 39 && resource <= 56) || resource === 58;
}

function buildRules(config: Config, preset: ReturnType<typeof nativePresetForId>) {
  const cooldownSeconds = config.battle.cooldownSeconds;
  if (!Number.isSafeInteger(cooldownSeconds) || cooldownSeconds < 0 || cooldownSeconds > 0xffff_ffff)
    throw new Error("Native battle cooldownSeconds must be an explicit u32");
  return {
    battle_config: {
      regular_immunity_ticks: config.battle.regularImmunityTicks,
      village_immunity_ticks: config.battle.villageImmunityTicks,
      cooldown_seconds: cooldownSeconds,
    },
    map_config: buildMapConfig(config),
    biome_climate_config: buildBiomeClimateConfig(config),
    tick_config: {
      armies_tick_in_seconds: config.tick.armiesTickIntervalInSeconds,
      delivery_tick_in_seconds: config.tick.deliveryTickIntervalInSeconds,
    },
    troop_damage_config: buildTroopDamageConfig(config),
    troop_stamina_config: buildTroopStaminaConfig(config),
    troop_limit_config: buildTroopLimitConfig(config),
    capacity_config: buildCapacityConfig(config),
    structure_capacity_config: buildStructureCapacityConfig(config),
    building_config: {
      base_population: config.populationCapacity.basePopulation,
      base_cost_percent_increase: config.buildings.buildingFixedCostScalePercent,
    },
    map_center_offset: config.settlement.center,
    spire_travel_essence_cost: scaled(config.spireTravelEssenceCost),
    command_mask: preset.commandMask,
    day_unit_seconds: preset.dayUnitSeconds,
    mode_rules: preset.modeRules,
    entry_rule: preset.entryRule,
    speed_config: {
      donkey_sec_per_km: config.speed.donkey_for_resources,
      donkey_sec_per_km_troops: config.speed.donkey_for_troops,
    },
    relic_seconds_per_rank: preset.relicSecondsPerRank,
  };
}

/**
 * A resource's labor-paid recipe. A mode whose sheet gives none (the arena modes) has no such path, and the chain refuses
 * a refill without inputs; where a recipe exists its output is required.
 */
function buildLaborPath(balances: Config["resources"], resource_type: number, precision: number) {
  const recipe = (balances.productionBySimpleRecipe as Record<number, Array<{ resource: number; amount: number }>>)[
    resource_type
  ];
  if (!recipe?.length) return { simple_output: 0n, simple_inputs: [] };
  return {
    simple_output: scaled(
      required(balances.productionBySimpleRecipeOutputs, resource_type, "simple output"),
      precision,
    ),
    simple_inputs: amounts(recipe, precision),
  };
}

function buildResources(config: Config) {
  const balances = config.resources;
  if (!config.mines) throw new Error("Mine balance config is required");
  const precision = balances.resourcePrecision;
  const resources = Array.from({ length: 58 }, (_, index) => {
    const resource_type = index + 1;
    // Relics and SAT have no production recipe or carried weight in the pinned rules.
    if (hasNoProduction(resource_type)) {
      return { resource_type, unit_weight: 0, realm_rate: 0n, village_rate: 0n };
    }
    const output = scaled(required(balances.productionByComplexRecipeOutputs, resource_type, "output"), precision);
    return {
      resource_type,
      unit_weight: required(balances.resourceWeightsGrams, resource_type, "resource weight"),
      realm_rate: output,
      village_rate: output / 2n,
    };
  });
  const production = resources.map(({ resource_type }) => ({
    resource_type,
    recipe: hasNoProduction(resource_type)
      ? { simple_output: 0n, complex_output: 0n, simple_inputs: [], complex_inputs: [] }
      : {
          ...buildLaborPath(balances, resource_type, precision),
          complex_output: scaled(
            required(balances.productionByComplexRecipeOutputs, resource_type, "complex output"),
            precision,
          ),
          complex_inputs: amounts(
            required(balances.productionByComplexRecipe, resource_type, "complex recipe"),
            precision,
          ),
        },
  }));
  return { resources, production, ...buildMines(config) };
}

function buildMines(config: Config) {
  const mines = config.mines;
  if (!mines) throw new Error("Mine balance config is required");
  return {
    mine_kinds: Object.entries(mines.kinds).map(
      ([kind, { resourceType, buildingCategory, productionRate, capMinimum, capSteps }]) => ({
        kind: Number(kind),
        config: {
          resource_type: resourceType,
          building_category: buildingCategory,
          production_rate: scaled(productionRate, config.resources.resourcePrecision),
          cap_min: scaled(capMinimum, config.resources.resourcePrecision),
          cap_steps: capSteps,
        },
      }),
    ),
    surface_mines: mines.surfacePool.map((entry) => ({ ...entry })),
  };
}

function buildTroops(config: Config) {
  return {
    stamina_tiers: {
      t2_max_bonus: config.troop.stamina.staminaT2MaxBonus,
      t3_max_bonus: config.troop.stamina.staminaT3MaxBonus,
    },
    army_slots: config.troop.limit.armySlots ?? null,
  };
}

function buildResearchRules(
  rules: NonNullable<ReturnType<typeof nativePresetForId>["researchRules"]>,
  precision: Config["resources"]["resourcePrecision"],
) {
  return {
    first_essence: rules.firstEssence.map((essence) => scaled(essence, precision)),
    doctrine_step_bps: rules.doctrineStepBps,
    homecoming_step_bps: rules.homecomingStepBps,
    rows: rules.rows.map(({ row, opensAt, lastLevel, ladder }) => ({
      row,
      opens_at: opensAt,
      last_level: lastLevel,
      ladder,
    })),
  };
}

function buildNatureRules(gains: NonNullable<ReturnType<typeof nativePresetForId>["natureGains"]>) {
  return { gains: gains.map(({ place, building, gainBps }) => ({ place, building, gain_bps: gainBps })) };
}

function buildPlaceRules(rules: NonNullable<ReturnType<typeof nativePresetForId>["placeRules"]>) {
  return {
    far_bps: rules.farBps,
    copy_bps: rules.copyBps,
    joined_bps: rules.joinedBps,
    rooms: rules.rooms,
    growing: [...rules.growing],
    likings: rules.likings.map(({ place, neighbour, liked, stepBps }) => ({
      place,
      neighbour,
      liked,
      step_bps: stepBps,
    })),
  };
}

function buildPetRules(rules: NonNullable<ReturnType<typeof nativePresetForId>["petRules"]>) {
  return {
    chance_bps: rules.chanceBps,
    new_chance_bps: rules.newChanceBps,
    new_by_win: rules.newByWin,
    kind_bps: rules.kindBps,
    family_bps: rules.familyBps,
    kind_strengths_bps: [...rules.kindStrengthsBps],
  };
}

function buildFishRules(rules: NonNullable<ReturnType<typeof nativePresetForId>["fishRules"]>) {
  return {
    wait_seconds: rules.waitSeconds,
    shimmer_bps: rules.shimmerBps,
    strengths_bps: [...rules.strengthsBps],
    chances_bps: [...rules.chancesBps],
  };
}

function buildStructures(config: Config, preset: ReturnType<typeof nativePresetForId>) {
  const precision = config.resources.resourcePrecision;
  const board = preset.board;
  return {
    board:
      board === null
        ? new CairoOption(CairoOptionVariant.None)
        : new CairoOption(CairoOptionVariant.Some, {
            demolition_refund_bps: board.demolitionRefundBps,
            workshop_rate: scaled(board.workshopRate, precision),
            output_step_bps: board.outputStepBps,
            storage_step_bps: board.storageStepBps,
            ration_step: scaled(board.rationStep, precision),
            troop_store_deploys: 0,
            settlement_resource_cap: board.resourceStoreCaps[0],
            city_resource_cap: board.resourceStoreCaps[1],
            kingdom_resource_cap: board.resourceStoreCaps[2],
            empire_resource_cap: board.resourceStoreCaps[3],
          }),
    research_rules: new CairoOption<ReturnType<typeof buildResearchRules>>(
      preset.researchRules === null ? CairoOptionVariant.None : CairoOptionVariant.Some,
      preset.researchRules === null ? undefined : buildResearchRules(preset.researchRules, precision),
    ),
    nature_rules: new CairoOption<ReturnType<typeof buildNatureRules>>(
      preset.natureGains === null ? CairoOptionVariant.None : CairoOptionVariant.Some,
      preset.natureGains === null ? undefined : buildNatureRules(preset.natureGains),
    ),
    place_rules: new CairoOption<ReturnType<typeof buildPlaceRules>>(
      preset.placeRules === null ? CairoOptionVariant.None : CairoOptionVariant.Some,
      preset.placeRules === null ? undefined : buildPlaceRules(preset.placeRules),
    ),
    pet_rules: new CairoOption<ReturnType<typeof buildPetRules>>(
      preset.petRules === null ? CairoOptionVariant.None : CairoOptionVariant.Some,
      preset.petRules === null ? undefined : buildPetRules(preset.petRules),
    ),
    fish_rules: new CairoOption<ReturnType<typeof buildFishRules>>(
      preset.fishRules === null ? CairoOptionVariant.None : CairoOptionVariant.Some,
      preset.fishRules === null ? undefined : buildFishRules(preset.fishRules),
    ),
    buildings: buildingIds.map((category: number) => {
      // Essence is mine-only, and only a realm board has training buildings; legacy presets have no storehouse recipe.
      const isNotBuilt = category === 39 || (category > 40 && board === null);
      const hasNoRecipe = isNotBuilt || (category === 2 && board === null);
      return {
        category,
        rule: {
          population_cost: isNotBuilt
            ? 0
            : required(config.buildings.buildingPopulation, category, "building population"),
          capacity_grant: isNotBuilt ? 0 : required(config.buildings.buildingCapacity, category, "building capacity"),
          simple_cost: hasNoRecipe
            ? []
            : amounts(required(config.buildings.simpleBuildingCost, category, "simple building cost"), precision),
          complex_cost: hasNoRecipe
            ? []
            : amounts(required(config.buildings.complexBuildingCosts, category, "complex building cost"), precision),
        },
      };
    }),
    camps: {
      labor_rate: scaled(config.campLaborPerSecond, precision),
    },
    upgrade_limits: { realm_max: config.realmMaxLevel - 1, village_max: config.villageMaxLevel - 1 },
    upgrades: Array.from({ length: Math.max(config.realmMaxLevel, config.villageMaxLevel) - 1 }, (_, index) => ({
      costs: amounts(required(config.realmUpgradeCosts, index + 1, "upgrade cost"), precision),
    })),
  };
}

function buildRings(rings: NonNullable<ReturnType<typeof nativePresetForId>["rings"]>) {
  return {
    width: rings.width,
    veil_boss: {
      points_base: rings.veilBoss.firstPoints,
      points_limit: rings.veilBoss.lastPoints,
      troops_per_point: rings.veilBoss.troopsPerPoint,
      first_ring_percent: rings.veilBoss.firstRingCountPercent,
    },
    boss_powers: {
      venom_troops: rings.bossPowers.venomTroopsPerPoint,
      drain_stamina: rings.bossPowers.drainStaminaPerPoint,
      charm_bps: rings.bossPowers.charmPercentPerPoint * 100,
      execution_bps: rings.bossPowers.executionPercentPerPoint * 100,
      inferno_bps: rings.bossPowers.infernoPercentPerPoint * 100,
      inferno_steps: rings.bossPowers.infernoSteps,
      thick_hide_bps: rings.bossPowers.thickHidePercentPerPoint * 100,
    },
    deep_shadow: {
      guards_percent: rings.deepShadow.deepGuardsPercent,
      dead_percent: rings.deepShadow.deadPercent,
      straggler_percent: rings.deepShadow.stragglerPercent,
    },
    stragglers_per_relic: rings.stragglersPerRelic,
    rules: rings.layers.map((layer) =>
      layer.guards.map((troops, ring) => ({
        troops,
        spread_percent: layer.spreadPercent,
        growth_percent: ring === layer.guards.length - 1 ? layer.darkGrowthPercent : 0,
        pay_percent: required(layer.guardPayPercents, ring, "guard pay"),
        reveal_percent: layer.emptyTilePayPercent,
        discovery: buildRingFinds(required(layer.findPercents, ring, "find odds"), rings.emptyRevealLimit),
      })),
    ),
  };
}

function buildRingFinds(percents: Record<FindKind, number>, emptyRevealLimit: number) {
  return {
    herd_bps: percents.herd * 100,
    band_bps: percents.band * 100,
    camp_bps: percents.camp * 100,
    rift_bps: percents.rift * 100,
    ruin_bps: 0,
    shrine_bps: percents.shrine * 100,
    well_bps: percents.well * 100,
    empty_reveal_limit: emptyRevealLimit,
  };
}

function buildSettlement(config: Config, preset: ReturnType<typeof nativePresetForId>) {
  return {
    mode: new CairoCustomEnum({ Single: {} }),
    spacing: preset.spacing,
    order_aspects: [...preset.orderAspects],
    depths: preset.depths.map((depth) => ({
      reveal_percent: 0,
      reveal_cap: 0,
      camp_labor_bps: 0,
      rift_essence_bps: 0,
      site_guard_lower: depth.siteGuardLower,
      site_guard_upper: depth.siteGuardUpper,
      rift_guard_lower: depth.riftGuardLower,
      rift_guard_upper: depth.riftGuardUpper,
      reveal_site_neighbors: depth.revealSiteNeighbors,
      chest: { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 },
      guard_step: depth.guardStep,
      beast_weak_lower: depth.beastWeakLower,
      beast_weak_upper: depth.beastWeakUpper,
      beast_strong_lower: depth.beastStrongLower,
      beast_strong_upper: depth.beastStrongUpper,
    })),
    ...(preset.rings && { rings: buildRings(preset.rings) }),
    realms: {
      resources: amounts(config.startingResources, config.resources.resourcePrecision),
      starting_troops: preset.startingTroops.map((name) => new CairoCustomEnum({ [name]: {} })),
      realm_resources: [...preset.realmResources],
    },
    villages: {
      troop_delay_ticks: config.battle.delaySeconds,
      resources: amounts(config.villageStartingResources, config.resources.resourcePrecision),
      resource_pool: villageResourcePool.map((choice) => ({ ...choice })),
    },
    spires: new CairoOption(CairoOptionVariant.None),
  };
}

function buildEconomy(
  config: Config,
  preset: ReturnType<typeof nativePresetForId>,
  tokens: Array<{ resource_type: number; token: string }>,
) {
  const labor = preset.labor;
  if (
    (labor !== null || preset.dailyQuest !== null) !== (preset.dayUnitSeconds !== 0) ||
    (labor !== null &&
      (!Number.isSafeInteger(labor.amount) ||
        labor.amount <= 0 ||
        !Number.isSafeInteger(labor.goldenAmount) ||
        labor.goldenAmount <= 0 ||
        [labor.campaignEssence, labor.goldenEssence].some((amount) => !Number.isSafeInteger(amount) || amount < 0)))
  )
    throw new Error("Invalid Realm labor rules");
  return {
    labor:
      preset.labor === null
        ? new CairoOption(CairoOptionVariant.None)
        : new CairoOption(CairoOptionVariant.Some, {
            amount: BigInt(preset.labor.amount),
            campaign_essence: BigInt(preset.labor.campaignEssence),
            golden_amount: BigInt(preset.labor.goldenAmount),
            golden_essence: BigInt(preset.labor.goldenEssence),
          }),
    deep: buildDeep(preset),
    ...(preset.deep && { deep_rings: buildDeepRings(preset.deep) }),
    discovery: new CairoOption(CairoOptionVariant.None),
    quests: buildQuests(preset),
    banes: new CairoOption(CairoOptionVariant.None),
    race: new CairoOption(CairoOptionVariant.None),
    ...(preset.boons && { boons: buildBoons(preset.boons) }),
    ...(preset.race && { race_goal: buildRaceGoal(preset.race, preset.deep) }),
    blitz: buildBlitzRules(preset),
    glory: buildGlory(preset),
    withdrawals: new CairoOption<ReturnType<typeof buildWithdrawals>>(
      tokens.length === 0 ? CairoOptionVariant.None : CairoOptionVariant.Some,
      tokens.length === 0 ? undefined : buildWithdrawals(config, tokens),
    ),
  };
}

function buildWithdrawals(config: Config, tokens: Array<{ resource_type: number; token: string }>) {
  const bridge = config.bridge;
  return {
    deposits: {
      paused: false,
      realm_fee_bps: bridge.realm_fee_dpt_percent,
      velords_fee_bps: bridge.velords_fee_on_dpt_percent,
      season_fee_bps: bridge.season_pool_fee_on_dpt_percent,
      client_fee_bps: bridge.client_fee_on_dpt_percent,
    },
    rules: {
      paused: false,
      bank_fee_bps: bridge.realm_fee_wtdr_percent,
      velords_fee_bps: bridge.velords_fee_on_wtdr_percent,
      season_fee_bps: bridge.season_pool_fee_on_wtdr_percent,
      client_fee_bps: bridge.client_fee_on_wtdr_percent,
      velords_recipient: bridge.velords_fee_recipient,
      season_recipient: bridge.season_pool_fee_recipient,
      retention: withdrawalRetention.map((rule) => ({ ...rule })),
    },
    tokens,
  };
}

export function seasonOneReleaseDefinition() {
  const presetId = nativePresetIdFor("frontier");
  return buildNativePreset(loadNativePresetConfiguration("madara.frontier", presetId), presetId);
}

export function blitzReleaseDefinition() {
  const presetId = nativePresetIdFor("blitz");
  return buildNativePreset(loadNativePresetConfiguration("madara.blitz", presetId), presetId);
}

export function blitzPointRules() {
  const { victoryPoints } = loadNativePresetConfiguration("madara.blitz", nativePresetIdFor("blitz"));
  return {
    capture_points: BigInt(victoryPoints.pointsForNonHyperstructureClaimAgainstBandits),
    hyperstructure_capture_points: BigInt(victoryPoints.pointsForHyperstructureClaimAgainstBandits),
    explore_points: BigInt(victoryPoints.pointsForExploredTile),
  };
}

export function buildNativePreset(config: Config, presetId: number) {
  const preset = nativePresetForId(presetId);
  validateRequiredNativeConfig(config);
  const bridgeTokens = resolveBridgeTokens(config, preset.bridgeResources);
  const definition = {
    rules: buildRules(config, preset),
    resources: buildResources(config),
    structures: buildStructures(config, preset),
    troops: buildTroops(config),
    settlement: buildSettlement(config, preset),
    economy: buildEconomy(config, preset, bridgeTokens),
  };
  return definition;
}

function validateMineConfig(config: Config): void {
  if (
    !config.mines ||
    !config.mines.kinds ||
    typeof config.mines.kinds !== "object" ||
    Array.isArray(config.mines.kinds) ||
    !Array.isArray(config.mines.surfacePool)
  )
    throw new Error("Mine balance config is required");
  const kinds = new Set<number>();
  for (const [key, mine] of Object.entries(config.mines.kinds)) {
    const kind = Number(key);
    for (const [value, max] of [
      [kind, 255],
      [mine.resourceType, 58],
      [mine.buildingCategory, 40],
      [mine.capSteps, 0xffffffff],
    ]) {
      if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error("Invalid mine kind configuration");
    }
    if (kinds.has(kind)) throw new Error(`Duplicate mine kind ${kind}`);
    kinds.add(kind);
    scaled(mine.productionRate, config.resources.resourcePrecision);
    if (scaled(mine.capMinimum, config.resources.resourcePrecision) === 0n)
      throw new Error("Mine cap must be positive");
  }
  const pooled = new Set<number>();
  for (const { kind, weight } of config.mines.surfacePool) {
    if (!kinds.has(kind) || pooled.has(kind) || !Number.isSafeInteger(weight) || weight <= 0 || weight > 0xffffffff)
      throw new Error("Invalid mine pool entry");
    pooled.add(kind);
  }
  if (config.exploration.shardsMinesWinProbability > 0 && pooled.size === 0)
    throw new Error("Enabled mine discovery requires a pool");
}

function validateRequiredNativeConfig(config: Config): void {
  validateMineConfig(config);
}

function resolveBridgeTokens(config: Config, resources: readonly number[]) {
  if (resources.length === 0) return [];
  const addresses = config.setup?.addresses;
  const configured = addresses?.resources;
  if (!configured || typeof configured !== "object" || Array.isArray(configured))
    throw new Error("Bridge resource tokens are required");
  const tokens = [
    ...Object.values(configured!).map(([resource, token]) => ({
      resource_type: Number(resource),
      token: String(token),
    })),
    { resource_type: ResourcesIds.Lords, token: addresses!.lords },
  ];
  if (!tokens.length) throw new Error("Bridge resource tokens are required");
  const seen = new Set<number>();
  for (const { resource_type, token } of tokens) {
    if (!Number.isSafeInteger(resource_type) || resource_type < 1 || resource_type > 58 || seen.has(resource_type))
      throw new Error(`Invalid or repeated bridge resource ${resource_type}`);
    if (!token || !/^0x[0-9a-f]+$/i.test(token) || BigInt(token) === 0n)
      throw new Error(`Missing bridge token for resource ${resource_type}`);
    seen.add(resource_type);
  }
  return resources
    .map((resource_type) => {
      const token = tokens.find((entry) => entry.resource_type === resource_type)?.token;
      if (!token) throw new Error(`Missing bridge token for resource ${resource_type}`);
      return { resource_type, token };
    })
    .sort((a, b) => a.resource_type - b.resource_type);
}

function buildDeep(preset: ReturnType<typeof nativePresetForId>) {
  const deep = preset.deep;
  if (deep === null) return new CairoOption(CairoOptionVariant.None);
  if (!deep || preset.dayUnitSeconds === 0 || preset.orderAspects.length === 0)
    throw new Error("Deep requires explicit Aspect expedition rules");
  validateDeep(deep, preset.spacing);
  return new CairoOption(CairoOptionVariant.Some, {
    ring_spacing: deep.ringSpacing,
    growth: [...deep.growth],
    edge_rings: deep.drawnDarkRings,
    beasts: deepKinds.map(({ family }) => ({ count: 0n, bow: deep.bows[family] })),
    loss_per_tick: 0n,
    core_per_tick: 0n,
    mine_per_tick: 0n,
    building_pay: deep.buildingPay,
    altar_threshold: deep.altarThreshold,
  });
}

type DeepPreset = NonNullable<ReturnType<typeof nativePresetForId>["deep"]>;

const deepKinds = [...deepSites].sort((left, right) => left.id - right.id);

function buildDeepRings(deep: DeepPreset) {
  const emptyRing = (poison: number): DeepPreset["sizes"][number][number] => ({ guard: 0, poison, pay: 0, sites: {} });
  return deep.sizes.map((rings) =>
    [...rings, emptyRing(deep.gatePoison), emptyRing(deep.darkPoison)].map(({ guard, poison, pay, sites }) => ({
      guard: scaled(guard),
      poison: scaled(poison),
      pay: scaled(pay),
      sites: deepKinds.flatMap(({ id, key }) => Array<number>(sites[key] ?? 0).fill(id)),
    })),
  );
}

function validateDeep(deep: DeepPreset, spacing: number) {
  const { ringSpacing, drawnDarkRings, growth, buildingPay, altarThreshold } = deep;
  const whole = (value: number, least = 1) => Number.isSafeInteger(value) && value >= least && value <= 0xffff_ffff;
  const poisons = [...deep.sizes.flat().map(({ poison }) => poison), deep.gatePoison, deep.darkPoison];
  if (
    ![...poisons, buildingPay.center, buildingPay.ring, altarThreshold].every((value) => whole(value)) ||
    buildingPay.ring > buildingPay.center
  )
    throw new Error("Invalid Deep tick amounts");
  if (
    deep.sizes.length !== growth.length + 1 ||
    !deep.sizes.every((rings, index) => rings.length === index + 3) ||
    !deep.sizes.flat().every(({ guard, pay }) => whole(guard) && whole(pay, 0))
  )
    throw new Error("Invalid Deep rings");
  if (
    !whole(ringSpacing) ||
    !whole(drawnDarkRings) ||
    drawnDarkRings > 255 ||
    growth.some((threshold, index) => !whole(threshold, (growth[index - 1] ?? 0) + 1))
  )
    throw new Error("Invalid Deep map settings");
  if (2 * ringSpacing * (growth.length + 3 + drawnDarkRings) + 2 > spacing)
    throw new Error("Invalid Deep map: it does not fit the settlement spacing");
}

function buildBlitzRules(preset: ReturnType<typeof nativePresetForId>) {
  const pointsToWin = preset.pointsToWin;
  if (pointsToWin === null) return new CairoOption(CairoOptionVariant.None);
  if (!Number.isSafeInteger(pointsToWin) || pointsToWin <= 0)
    throw new Error("A match is won at a positive number of points");
  return new CairoOption(CairoOptionVariant.Some, {
    points_to_win: BigInt(pointsToWin) * BigInt(VICTORY_POINTS_MULTIPLIER),
  });
}

function buildRaceGoal(
  race: NonNullable<ReturnType<typeof nativePresetForId>["race"]>,
  deep: ReturnType<typeof nativePresetForId>["deep"],
) {
  if (!deep) throw new Error("Race requires the Deep");
  validateRace(race);
  return { season_days: BigInt(race.seasonDays), height: race.height };
}

function buildGlory(preset: ReturnType<typeof nativePresetForId>) {
  const glory = preset.glory;
  if (glory === null) return new CairoOption(CairoOptionVariant.None);
  if (!preset.race) throw new Error("Glory requires the race");
  validateGlory(glory);
  return new CairoOption(CairoOptionVariant.Some, {
    glory_by_steps: [...glory.byStep],
    quest_renown_percent: glory.questRenownPercent,
    renown_quest_limit: glory.renownQuestLimit,
    garden_place_kinds: glory.gardenPlaceKinds,
    tactician_foe_percent: glory.tacticianFoePercent,
    tactician_loss_percent: glory.tacticianLossPercent,
    raider_held_ticks: glory.raiderHeldTicks,
    warlord_troops_per_realm: scaled(glory.warlordTroopsPerRealm),
    achievement_steps: Object.values(glory.achievements).flatMap((steps) => paddedSteps(steps, glory.byStep.length)),
  });
}

function paddedSteps(steps: AchievementSteps, length: number): bigint[] {
  const targets =
    "times" in steps ? steps.times.map((times) => BigInt(times)) : steps.amounts.map((amount) => scaled(amount));
  return Array.from({ length }, (_, step) => targets[step] ?? 0n);
}

function validateGlory(glory: NonNullable<ReturnType<typeof nativePresetForId>["glory"]>) {
  const isCount = (value: number) => Number.isSafeInteger(value) && value > 0;
  const climbs = (steps: AchievementSteps) => {
    const targets = "times" in steps ? steps.times : steps.amounts;
    return (
      targets.length > 0 &&
      targets.length <= glory.byStep.length &&
      targets.every((target, step) => isCount(target) && target > (targets[step - 1] ?? 0))
    );
  };
  if (
    ![
      ...glory.byStep,
      glory.questRenownPercent,
      glory.renownQuestLimit,
      glory.gardenPlaceKinds,
      glory.tacticianFoePercent,
      glory.tacticianLossPercent,
      glory.raiderHeldTicks,
      glory.warlordTroopsPerRealm,
    ].every(isCount) ||
    !Object.values(glory.achievements).every(climbs)
  )
    throw new Error("Invalid Glory rules");
}

function validateRace(race: NonNullable<ReturnType<typeof nativePresetForId>["race"]>) {
  const amounts = [race.seasonDays, race.height];
  if (
    amounts.some((value) => !Number.isSafeInteger(value) || value <= 0) ||
    race.seasonDays % DAYS_PER_BAG !== 0 ||
    race.height > 0xffff_ffff
  )
    throw new Error("Invalid race amounts");
}

function buildBoons(boons: NonNullable<ReturnType<typeof nativePresetForId>["boons"]>) {
  if (Object.values(boons).some((percent) => !Number.isSafeInteger(percent) || percent <= 0 || percent >= 100))
    throw new Error("Invalid Boon percentages");
  return {
    traveller_percent: boons.travellerPercent,
    hunter_percent: boons.hunterPercent,
    worker_percent: boons.workerPercent,
    warrior_percent: boons.warriorPercent,
  };
}

function buildQuests(preset: ReturnType<typeof nativePresetForId>) {
  const rules = preset.dailyQuest;
  if (rules === null) return new CairoOption(CairoOptionVariant.None);
  if (!rules || preset.dayUnitSeconds === 0 || preset.orderAspects.length === 0 || preset.labor !== null)
    throw new Error("Daily quests require Aspect expeditions and replace labor claims");
  if (
    rules.baseCounts.length !== quest.QUEST_COUNT * 4 ||
    rules.baseCounts.some((count) => !Number.isSafeInteger(count) || count <= 0 || count > 0xffff_ffff)
  )
    throw new Error("Invalid daily quest counts");
  if (
    [rules.labor, rules.essence, rules.bonusPercent].some((value) => !Number.isSafeInteger(value) || value <= 0) ||
    rules.bonusPercent < 100 ||
    rules.bonusPercent > 0xffff
  )
    throw new Error("Invalid daily quest reward");
  return new CairoOption(CairoOptionVariant.Some, {
    base_counts: rules.baseCounts,
    labor: BigInt(rules.labor),
    essence: BigInt(rules.essence),
    bonus_percent: rules.bonusPercent,
  });
}
