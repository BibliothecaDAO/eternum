import { nativePresetForId, nativePresetIdFor } from "../../../../config/source/native";
import { seasonDayUnitSeconds } from "../../../../config/source/common/season-clock";
import {
  RELICS_PER_LAYER,
  previewRuinGuardBounds,
} from "../../../../contracts/l3/world-native/schema/site-previews.gen";
import {
  nativeBaneConstants as baneConstants,
  nativeFamilyConstants,
  nativeFragmentConstants as fragments,
  nativeOathConstants as oaths,
  nativeQuestConstants as questRules,
  nativeRaceConstants as raceRules,
  nativeResearchConstants as research,
  nativeRuleConstants as rule,
} from "../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeCommandBits } from "../../../../contracts/l3/world-native/schema/commands.gen";
import {
  ACTION_ANSWER_WINDOW_MS,
  BEST_VALUE_PACK,
  deepGateRadius,
  deepMapRadius,
  deepMapTileCount,
  deepSiteCount,
  ONCE_ONLY_SHOP_PACKS,
  SEAL_PRICE_CENTS,
  SHOP_PACK_PRICE_CENTS,
  TransactionNoAnswerError,
} from "@bibliothecadao/eternum/game-client";
import { EXTERNAL_PAY_TOKENS, MAINNET_TOKENS, RAIL_PAY_TOKENS } from "../../../../packages/chain/src/tokens";
import { LAYERSWAP_SOURCES } from "../../../../packages/chain/src/layerswap";
import { logisticsStamina } from "../../../../packages/core/src/utils/attribute-tiers";
import { buildablePlotCount } from "../../../../packages/core/src/utils/castle-reach";
import {
  buildingCopyCost,
  buildingCopyMultiplier,
  isOnePerRealm,
  loreOpensAtLevel,
  oathAttackStamina,
  oathDeepLossPerTick,
  oathFuryRefund,
  oathSitePay,
} from "@bibliothecadao/eternum";
import { forecastFight, type CombatRules, type ExchangeTroops } from "@bibliothecadao/eternum/combat-exchange";
import { aspectMeaning, orderMeaning } from "../../../game/src/ui/design-system/icon-meaning";
import {
  beastMeaning,
  buildingMeaning,
  RELIC_KINDS,
  relicMeaning,
} from "../../../game/src/ui/design-system/domain-icon-meaning";
import { words, DESKTOP_APP_PLACES } from "../../../game/src/ui/design-system/kit/words";
import { oathEffectDescription, oathName, oathRule } from "../../../game/src/ui/features/frontier/army/oath-details";
import { triumphHead, worldBaneHead } from "./bane-faces";
import { relicEffect } from "../../../game/src/ui/features/frontier/relics/relic-catalog";
import {
  sharedWords,
  ASPECT_REWARD,
  BiomeType,
  BuildingType,
  DEEP_BEASTS,
  FRAGMENT_CENTS,
  FRAGMENT_SPEND_COMMANDS,
  FRAGMENTS_A_DAY,
  FRIEND_FRAGMENTS,
  FRIEND_GLORY,
  FRONTIER_BUILDING_TYPES,
  LEADER_BAND_CENTS,
  LEADER_BAND_FRIENDS,
  leaderGiftCents,
  LEADER_PAYOUT_CURRENCY,
  LEADER_SEAL_CODES,
  RESOURCE_PRECISION,
  STORE_PRODUCTS,
  TroopType,
  aspectLordsWorth,
  aspectName,
  aspects,
  raceLordsCeiling,
  baneQuests,
  beastOf,
  buildingName,
  castleLaborScale,
  catchUpLevel,
  CONTRACT,
  dailyQuests,
  deepSites,
  getProducedResource,
  orders,
  ordersOfAspect,
  questObjective,
  questRewardPercent,
  rankName,
  resourceName,
  worldBanes,
} from "@bibliothecadao/types";
import { ETERNUM_CONFIG } from "./config";
import { depthRewardPercent } from "./contract-constants";
import { PAYOUT_WALLET } from "./payout-wallet";

const SEAL_EARN_BACK_DAYS = Math.ceil(fragments.SEAL_FRAGMENTS / fragments.SEAL_DAILY_QUEST_FRAGMENTS);

const frontierPreset = nativePresetForId(nativePresetIdFor("frontier"));
const config = ETERNUM_CONFIG("frontier");
const stamina = config.troop.stamina;
const limit = config.troop.limit;
const deepPreset = frontierPreset.deep!;
const racePreset = frontierPreset.race!;
const gloryPreset = frontierPreset.glory!;
const banesPreset = frontierPreset.banes!;
const questPreset = frontierPreset.dailyQuest!;

const n = (value: number) => value.toLocaleString("en-US");
const pct = (bps: number) => `${n(bps / 100)}%`;
const range = (lower: number, upper: number) => `${n(lower)}–${n(upper)}`;
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const perHour = (ratePerSecond: number) => n(Math.round(ratePerSecond * 3600));
const listAnd = (items: readonly string[]) =>
  items.length > 2
    ? `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`
    : items.length === 2
      ? `${items[0]} and ${items[1]}`
      : (items[0] ?? "");
const listOr = (items: readonly string[]) =>
  items.length > 2
    ? `${items.slice(0, -1).join(", ")}, or ${items.at(-1)}`
    : items.length === 2
      ? `${items[0]} or ${items[1]}`
      : (items[0] ?? "");
const personalLayers = sharedWords.layerNames.slice(0, 3);
const personalLayersAnd = listAnd(personalLayers);
const refillsADay =
  fragments.STAMINA_REFILL_DAILY_LIMIT === 1 ? "once" : `${n(fragments.STAMINA_REFILL_DAILY_LIMIT)} times`;
const personalLayersOr = listOr(personalLayers);
const allLayersAnd = listAnd(
  sharedWords.layerNames.map((name, index) => (index === sharedWords.layerNames.length - 1 ? `the ${name}` : name)),
);
const buildGroupsList = listAnd(Object.values(words.buildGroups));
const settingsQualitiesOr = listOr(Object.values(words.settings.qualities));
const desktopAppPlacesAnd = listAnd(DESKTOP_APP_PLACES.map((place) => words.desktopAppPlace[place]));
const allPayTokens = listOr(Object.values(MAINNET_TOKENS).map((token) => token.symbol));
const LAYERSWAP_NETWORK_NAMES = {
  BASE_MAINNET: "Base",
  ARBITRUM_MAINNET: "Arbitrum",
  OPTIMISM_MAINNET: "Optimism",
  POLYGON_MAINNET: "Polygon",
  ETHEREUM_MAINNET: "Ethereum",
  BSC_MAINNET: "BNB Chain",
  SOLANA_MAINNET: "Solana",
} as const satisfies Record<(typeof LAYERSWAP_SOURCES)[number]["network"], string>;
const layerswapRouteGroups = new Map<string, string[]>();
for (const source of LAYERSWAP_SOURCES) {
  const network = LAYERSWAP_NETWORK_NAMES[source.network];
  layerswapRouteGroups.set(source.token, [...(layerswapRouteGroups.get(source.token) ?? []), network]);
}
const layerswapRoutes = [...layerswapRouteGroups.entries()]
  .map(([token, networks]) => `${token} on ${listAnd(networks)}`)
  .join("; ");
const directEvmTokens = listOr(RAIL_PAY_TOKENS.evm.map((key) => EXTERNAL_PAY_TOKENS[key].symbol));
const shopTabsAnd = listAnd(Object.values(words.shop.tabs));
const onceOnlyOfferNames = ONCE_ONLY_SHOP_PACKS.map((packId) => words.shop.packs[packId]);
const featuredOffersAnd = listAnd([...onceOnlyOfferNames, words.shop.pass, words.shop.packs[BEST_VALUE_PACK]]);
const giftOffersAnd = listAnd([...onceOnlyOfferNames, words.shop.pass]);
const chestOdds = (chest: (typeof frontierPreset.depths)[number]["chest"]) =>
  Object.entries(chest)
    .filter(([, bps]) => bps > 0)
    .map(([key, bps]) => {
      const name = sharedWords.tier.find((word) => word.toLowerCase() === key);
      if (!name) throw new Error(`Missing sharedWords.tier entry for chest tier "${key}"`);
      return `${name} (${pct(bps)})`;
    })
    .join(", ");

const hoursOf = (units: number) => (units * seasonDayUnitSeconds(frontierPreset)) / 3600;

const SHORT_DAY_UNITS = 2;
const DAYS_PER_BAG = CONTRACT.daysPerBag;
const UNITS_PER_BAG = CONTRACT.unitsPerBag;
const dayLengthHours = Array.from({ length: DAYS_PER_BAG }, (_, index) => hoursOf(SHORT_DAY_UNITS + index));
const dayLengthsList = `${dayLengthHours.slice(0, -1).join(", ")}, and ${dayLengthHours.at(-1)}`;
const bagHoursValue = hoursOf(UNITS_PER_BAG);
const averageDayHours = bagHoursValue / DAYS_PER_BAG;
const seasonRealDays = Math.round((racePreset.seasonDays * averageDayHours) / 24);

const tickMinutes = config.tick.armiesTickIntervalInSeconds / 60;
const staminaPerHour = Math.round((stamina.staminaGainPerTick * 3600) / config.tick.armiesTickIntervalInSeconds);
const staminaPerMinute = Number(
  ((stamina.staminaGainPerTick * 60) / config.tick.armiesTickIntervalInSeconds).toFixed(2),
);

const KNIGHT = 26;
const WHEAT = 35;
const LABOR = 23;

const priceOf = (costs: readonly { resource: number; amount: number }[]) =>
  costs.map(({ resource, amount }) => `${n(amount)} ${resourceName(resource, true)}`).join(" + ");

const researchRow = (row: number) =>
  frontierPreset.research
    .filter((step) => step.row === row)
    .sort((a, b) => a.tier - b.tier)
    .map((step) => ({ tier: step.tier, essence: n(step.essenceCost), labor: n(step.laborCost) }));

const finishHeight = raceRules.STAGE_COUNT * racePreset.stageHeight;
type TriumphStage = keyof typeof words.aspectPage.triumph;
const triumphPercents: Record<TriumphStage, number> = {
  1: racePreset.clearMistPercent,
  2: racePreset.secondWindPercent,
  3: racePreset.paleMoonPercent,
  4: racePreset.spoilsPercent,
};
const triumphTable = (Object.entries(words.aspectPage.triumph) as [string, string][])
  .map(([stageKey]) => {
    const stage = Number(stageKey) as TriumphStage;
    const percent = triumphPercents[stage];
    if (percent === undefined) throw new Error(`Missing Triumph percent for stage ${stageKey}`);
    const head = triumphHead(stage, percent);
    return `Stage ${stage} (${n(racePreset.stageHeight * stage)} height) | ${head.name} | ${head.rule}.`;
  })
  .join("\n");

const baneRules = {
  beast_percent: banesPreset.beastPercent,
  stamina_percent: banesPreset.staminaPercent,
  production_percent: banesPreset.productionPercent,
};

const oathEffectBase = {
  attackStamina: stamina.staminaAttackReq,
  revealStamina: stamina.staminaExploreStaminaCost,
  maxStamina: stamina.staminaKnightMax,
  staminaPerSecond: stamina.staminaGainPerTick / config.tick.armiesTickIntervalInSeconds,
  deepLossPerTick: deepPreset.lossPerTick,
};

const aspectOrders = orders.filter((order) => order.aspect !== null);
const oathRows = aspectOrders.map((order) => ({
  name: order.orderName,
  icon: orderMeaning(order.orderId),
  aspect: aspectName(order.aspect!),
  effect: `${oathEffectDescription(order.orderId, oathEffectBase)}.`,
  rule: oathRule(order.orderId),
}));

const buildingRate = (id: BuildingType): string | null => {
  if (id === research.WORKSHOP) return perHour(frontierPreset.board.workshopRate);
  const produced = getProducedResource(id);
  if (produced === undefined) return null;
  const rate = config.resources.productionByComplexRecipeOutputs[produced];
  return rate > 0 ? perHour(rate) : null;
};

const commandEnabled = (name: keyof typeof nativeCommandBits) =>
  (frontierPreset.commandMask & BigInt(nativeCommandBits[name])) !== 0n;

const anySpendEnabled = FRAGMENT_SPEND_COMMANDS.some((name) => commandEnabled(name));
const welcomePackDaysValue = Math.round(fragments.WELCOME_PACK_BOOST_SECONDS / 86_400);
const logisticsStepValue = logisticsStamina(1);
const logisticsBonusValue = logisticsStamina(rule.ATTRIBUTE_CAP);
const logisticsMaxValue = stamina.staminaKnightMax + logisticsBonusValue;

const castleLevelLabel = (level: number) => `Level ${level + 1} (${rankName(level)})`;
const castleLevelInline = (level: number) => `castle level ${level + 1} (${rankName(level)})`;

const copySurchargeBps = config.buildings.buildingFixedCostScalePercent;
const copyMultiplierLabel = (copyNumber: number) =>
  `${Number(buildingCopyMultiplier(copyNumber - 1, copySurchargeBps).toFixed(2))}x`;
const damageFactorValue = Number(BigInt(config.troop.damage.damageScalingFactor) / 2n ** 64n);
const combatBetaValue = (CONTRACT.combatBetaTenths / 10).toFixed(1);
const combatFormula = `round(${n(damageFactorValue)} × troops ÷ (both sides' troops)^${combatBetaValue})`;
const farmBaseLabor = config.buildings.simpleBuildingCost[research.FARM][0].amount;
const workshopBaseLabor = config.buildings.simpleBuildingCost[research.WORKSHOP][0].amount;
const barracksBaseLabor = config.buildings.simpleBuildingCost[research.BARRACKS][0].amount;
const startingLabor = config.startingResources.find((r: { resource: number }) => r.resource === LABOR).amount;
if (workshopBaseLabor + barracksBaseLabor + farmBaseLabor > startingLabor) {
  throw new Error(
    `Starter buildings (${workshopBaseLabor + barracksBaseLabor + farmBaseLabor}) exceed starting labor (${startingLabor})`,
  );
}
for (let level = 0; level < config.realmMaxLevel - 1; level += 1) {
  const upgradeCost = config.realmUpgradeCosts[level + 1][0].amount;
  const cap = frontierPreset.board.laborStoreCaps![level];
  if (cap < upgradeCost) throw new Error(`Level ${level + 1} labor cap (${cap}) cannot hold upgrade (${upgradeCost})`);
}
const repeatableIds: readonly BuildingType[] = FRONTIER_BUILDING_TYPES.filter((id) => !isOnePerRealm(id));
const copyCostGroups = new Map<number, string[]>();
for (const id of repeatableIds) {
  const base = config.buildings.simpleBuildingCost[id][0].amount;
  copyCostGroups.set(base, [...(copyCostGroups.get(base) ?? []), buildingName(id, true)]);
}
const copyCostsTable = [...copyCostGroups.entries()]
  .map(
    ([base, names]) =>
      `${names.join(", ")} | ${[1, 2, 3, 4, 5, 6].map((copy) => n(Math.floor(buildingCopyCost(base, copy - 1, copySurchargeBps)))).join(" | ")}`,
  )
  .join("\n");

const buildingMeta: Partial<Record<BuildingType, { makes: string; level: number; order: number }>> = {
  [research.FARM]: { makes: "Wheat", level: 0, order: 0 },
  [research.BARRACKS]: { makes: sharedWords.frontierTroopNames[TroopType.Knight].other, level: 0, order: 1 },
  [research.RANGE]: {
    makes: sharedWords.frontierTroopNames[TroopType.Archer].other,
    level: research.RANGE_LEVEL,
    order: 2,
  },
  [research.SCOUTS_LODGE]: {
    makes: sharedWords.frontierTroopNames[TroopType.Paladin].other,
    level: research.SCOUTS_LODGE_LEVEL,
    order: 3,
  },
  [research.WORKSHOP]: { makes: "Labor", level: 0, order: 4 },
  [research.STOREROOM]: { makes: "Wheat and labor storage", level: research.STOREROOM_LEVEL, order: 5 },
  [research.CONSCRIPTION_CAMP]: { makes: "Faster troop training", level: research.CONSCRIPTION_CAMP_LEVEL, order: 6 },
  [research.RATIONS_DEPOT]: { makes: "Lower wheat cost to deploy", level: research.RATIONS_DEPOT_LEVEL, order: 7 },
  [research.SUPPLY_YARD]: { makes: "Max stamina (Logistics)", level: research.SUPPLY_YARD_LEVEL, order: 8 },
};

const frontierBuildings = [...FRONTIER_BUILDING_TYPES]
  .map((id) => {
    const meta = buildingMeta[id];
    if (!meta) throw new Error(`Missing Frontier building row for ${id}`);
    const rate = buildingRate(id);
    return {
      order: meta.order,
      name: buildingName(id, true),
      makes: rate ? `${meta.makes} (${rate}/h)` : meta.makes,
      icon: buildingMeaning(id, true),
      opens: castleLevelLabel(meta.level),
      price: priceOf(config.buildings.simpleBuildingCost[id]),
    };
  })
  .sort((a, b) => a.order - b.order);

const PRECISION = BigInt(RESOURCE_PRECISION);
const combatRules: CombatRules = {
  family: nativeFamilyConstants.FRONTIER,
  cooldownSeconds: config.battle.cooldownSeconds,
  tickSeconds: config.tick.armiesTickIntervalInSeconds,
  damage: {
    t1_damage_value: BigInt(config.troop.damage.t1DamageValue),
    t2_damage_multiplier: BigInt(config.troop.damage.t2DamageMultiplier),
    t3_damage_multiplier: BigInt(config.troop.damage.t3DamageMultiplier),
    damage_biome_bonus_num: config.troop.damage.damageBiomeBonusNum,
    damage_scaling_factor: BigInt(config.troop.damage.damageScalingFactor),
  },
  stamina: {
    stamina_gain_per_tick: stamina.staminaGainPerTick,
    stamina_initial: stamina.staminaInitial,
    stamina_bonus_value: 0,
    stamina_knight_max: stamina.staminaKnightMax,
    stamina_paladin_max: stamina.staminaPaladinMax,
    stamina_archer_max: stamina.staminaArcherMax,
    stamina_attack_req: stamina.staminaAttackReq,
    stamina_defense_req: stamina.staminaDefenseReq,
    stamina_explore_wheat_cost: 0,
    stamina_explore_fish_cost: 0,
    stamina_travel_wheat_cost: 0,
    stamina_travel_fish_cost: 0,
    stamina_travel_stamina_cost: stamina.staminaTravelStaminaCost,
    stamina_explore_stamina_cost: stamina.staminaExploreStaminaCost,
    capture_stamina_refund: 0,
    damage_stamina_refund: stamina.damageStaminaRefund,
  },
};

const makeTroops = (category: ExchangeTroops["category"], count: number): ExchangeTroops => ({
  category,
  tier: "T1",
  count: BigInt(count) * PRECISION,
  stamina: { amount: BigInt(stamina.staminaInitial), settled_at: 0, remainder: 0 },
  boosts: {
    incr_damage_dealt_percent_num: 0,
    incr_damage_dealt_end_at: 0,
    decr_damage_gotten_percent_num: 0,
    decr_damage_gotten_end_at: 0,
    incr_stamina_regen_percent_num: 0,
    incr_stamina_regen_seconds_left: 0,
    incr_explore_reward_percent_num: 0,
    incr_explore_reward_end_at: 0,
  },
  battle_cooldown_end: 0,
});

const oathMask = (...ids: number[]) => ids.reduce((mask, id) => mask | (1 << (id - 1)), 0);

const runFight = (
  attackerCategory: ExchangeTroops["category"],
  attackerCount: number,
  defenderCategory: ExchangeTroops["category"],
  defenderCount: number,
  options: {
    defenderGuard?: boolean;
    attackerOaths?: number;
    defenderOaths?: number;
    twinCount?: number;
  } = {},
) => {
  const forecast = forecastFight(
    makeTroops(attackerCategory, attackerCount),
    makeTroops(defenderCategory, defenderCount),
    {
      timestamp: 0,
      attackerBiome: BiomeType.Grassland,
      defenderBiome: BiomeType.Grassland,
      attackerIsStructureGuard: false,
      defenderIsStructureGuard: options.defenderGuard ?? false,
      attackerOaths: options.attackerOaths ?? 0,
      defenderOaths: options.defenderOaths ?? 0,
      attackerTwin: options.twinCount ? makeTroops(attackerCategory, options.twinCount) : null,
    },
    combatRules,
  );
  if (forecast.outcome === "refused") throw new Error(`Fight refused: ${forecast.refusal}`);
  return {
    outcome: forecast.outcome,
    wins: forecast.outcome === "wins",
    kept: Number(forecast.attacker.count / PRECISION),
    lost: Number(forecast.attackerLoss / PRECISION),
    exchanges: forecast.exchanges,
  };
};

const runWinningFight = (
  attackerCategory: ExchangeTroops["category"],
  attackerCount: number,
  defenderCategory: ExchangeTroops["category"],
  defenderCount: number,
) => {
  const result = runFight(attackerCategory, attackerCount, defenderCategory, defenderCount);
  if (!result.wins) {
    throw new Error(
      `${attackerCount} ${attackerCategory} did not clear ${defenderCount} ${defenderCategory} (${result.outcome})`,
    );
  }
  return result;
};

const formatKept = (result: ReturnType<typeof runFight>) => {
  if (result.wins) return n(result.kept);
  return result.outcome === "stalls" ? "Stalls" : "Loses";
};

const minKnightsToClear = (
  defenderCount: number,
  options: { defenderGuard?: boolean; attackerOaths?: number; defenderOaths?: number; twinCount?: number },
) => {
  const step = 100;
  let low = step;
  let high = 60_000;
  const winsAt = (count: number) =>
    runFight("Knight", count, "Knight", defenderCount, {
      defenderGuard: options.defenderGuard,
      attackerOaths: options.attackerOaths,
      defenderOaths: options.defenderOaths,
      twinCount: options.twinCount,
    }).wins;
  if (!winsAt(high)) throw new Error(`No Knight army up to ${high} clears ${defenderCount} Knights`);
  while (low < high) {
    const mid = Math.floor((low + high) / (2 * step)) * step;
    if (winsAt(mid)) high = mid;
    else low = mid + step;
  }
  return low;
};

const exampleMultiplier = 1.5;
const campMid = Math.round((frontierPreset.depths[0].siteGuardLower + frontierPreset.depths[0].siteGuardUpper) / 2);
const campAttacker = Math.round(campMid * exampleMultiplier);
const exampleArchers = runWinningFight("Archer", campAttacker, "Knight", campMid);
const exampleKnights = runWinningFight("Knight", campAttacker, "Knight", campMid);

const markRow = (guardCount: number, bow: boolean) => {
  const send = Math.round(guardCount * exampleMultiplier);
  const defender: ExchangeTroops["category"] = bow ? "Archer" : "Knight";
  return {
    target: `${n(guardCount)}, ${bow ? sharedWords.combatClass.bow : sharedWords.combatClass.blade}`,
    sent: n(send),
    knights: formatKept(runFight("Knight", send, defender, guardCount)),
    archers: formatKept(runFight("Archer", send, defender, guardCount)),
    scouts: formatKept(runFight("Paladin", send, defender, guardCount)),
  };
};

const matchupGuardSizes = [campMid, 10_000] as const;
const advantageMultipliers = [exampleMultiplier, 2, 3] as const;
const archersBeatBladeAtExample = matchupGuardSizes.every((guardCount) => {
  const send = Math.round(guardCount * exampleMultiplier);
  const archers = runFight("Archer", send, "Knight", guardCount);
  const knights = runFight("Knight", send, "Knight", guardCount);
  return archers.wins && archers.kept > knights.kept;
});
const archersEdgeSmallBowAtExample = (() => {
  const send = Math.round(campMid * exampleMultiplier);
  const knights = runFight("Knight", send, "Archer", campMid);
  const archers = runFight("Archer", send, "Archer", campMid);
  return archers.wins && archers.kept > knights.kept;
})();
const knightsBeatLargeBowAtAdvantage = advantageMultipliers.every((multiplier) => {
  const send = Math.round(10_000 * multiplier);
  const knights = runFight("Knight", send, "Archer", 10_000);
  const archers = runFight("Archer", send, "Archer", 10_000);
  return knights.wins && knights.kept > archers.kept;
});
const knightsLoseEvenSmallBow = !runFight("Knight", campMid, "Archer", campMid).wins;
if (
  !archersBeatBladeAtExample ||
  !archersEdgeSmallBowAtExample ||
  !knightsBeatLargeBowAtAdvantage ||
  !knightsLoseEvenSmallBow
) {
  throw new Error("Combat matchup prose and Bring column disagree with forecastFight outcomes");
}

const siteOddsByLayer = frontierPreset.discovery.layers.map(
  ({ herdBps, bandBps, campBps, riftBps, ruinBps, shrineBps, wellBps }) => ({
    herd: pct(herdBps),
    band: pct(bandBps),
    camp: pct(campBps),
    rift: pct(riftBps),
    ruin: pct(ruinBps),
    shrine: pct(shrineBps),
    well: pct(wellBps),
    nothing: pct(10_000 - herdBps - bandBps - campBps - riftBps - ruinBps - shrineBps - wellBps),
  }),
);

const deepGeometry = {
  ring_spacing: deepPreset.ringSpacing,
  growth: deepPreset.growth,
  edge_rings: deepPreset.edgeRings,
};
const deepSizes = Array.from({ length: deepPreset.growth.length + 1 }, (_, index) => {
  const size = index + 1;
  return {
    size,
    sites: n(deepSiteCount(size)),
    gate: n(deepGateRadius(deepGeometry, size)),
    radius: n(deepMapRadius(deepGeometry, size)),
    tiles: n(deepMapTileCount(deepGeometry, size)),
    realms: index === 0 ? "Start" : n(deepPreset.growth[index - 1]!),
  };
});
const deepSitePays: Record<(typeof deepSites)[number]["key"], string> = {
  foundation: `${n(deepPreset.buildingPay.center)} at the Heart or ${n(deepPreset.buildingPay.ring)} in a ring, in hyperstructure height and Glory per tick`,
  core: `${n(deepPreset.corePerTick)} Essence per tick (no Glory)`,
  mine: `${n(deepPreset.minePerTick)} labor per tick (no Glory)`,
  altar: `${n(deepPreset.buildingPay.ring)} bane bar charge and Glory per tick (triggers Team Bane at ${n(deepPreset.altarThreshold)})`,
};

const powerMask = oathMask(oaths.POWER);
const twinsMask = oathMask(oaths.TWINS);
const protectionMask = oathMask(oaths.PROTECTION);
const breakTarget = 10_000;
const twinsAllyCount = 5_000;
const holdTicks = 15;
const holdStart = 9000;
const holdBaseLoss = Number(oathDeepLossPerTick(0, BigInt(deepPreset.lossPerTick) * PRECISION) / PRECISION);
const holdVitriolLoss = Number(
  oathDeepLossPerTick(oathMask(oaths.VITRIOL), BigInt(deepPreset.lossPerTick) * PRECISION) / PRECISION,
);
const holdBaseRemaining = holdStart - holdTicks * holdBaseLoss;
const holdVitriolRemaining = holdStart - holdTicks * holdVitriolLoss;
const attackChainCount = 7;
const netAttackCost = (mask: number) => {
  const cost = oathAttackStamina(mask, stamina.staminaAttackReq);
  return cost - oathFuryRefund(mask, cost);
};
const baseAttackCost = netAttackCost(0);
const angerAttackCost = oathAttackStamina(oathMask(oaths.ANGER), stamina.staminaAttackReq);
const angerCost = netAttackCost(oathMask(oaths.ANGER));
const furyRefundBaseValue = oathFuryRefund(oathMask(oaths.FURY), stamina.staminaAttackReq);
const furyRefundAngerValue = oathFuryRefund(oathMask(oaths.FURY, oaths.ANGER), angerAttackCost);
const furyExampleAttacks = 3;
const skillExampleAfterValue = Math.floor(oaths.SKILL_BELOW_STAMINA / 2);
const baseFuryCost = netAttackCost(oathMask(oaths.FURY));
const angerFuryCost = netAttackCost(oathMask(oaths.ANGER, oaths.FURY));
const sitePayPct = (mask: number, clean: boolean) => Number(oathSitePay(mask, 1000n, clean)) / 10;
const ragePct = sitePayPct(oathMask(oaths.RAGE), true);
const perfectionPct = sitePayPct(oathMask(oaths.PERFECTION), true);
const ragePerfectionPct = sitePayPct(oathMask(oaths.RAGE, oaths.PERFECTION), true).toFixed(1);
const bladeDeepBeasts = deepSites
  .filter((site) => !deepPreset.beasts[site.key].bow)
  .map((site) => DEEP_BEASTS[site.key].name)
  .join(", ");
const bowDeepBeasts = deepSites
  .filter((site) => deepPreset.beasts[site.key].bow)
  .map((site) => DEEP_BEASTS[site.key].name)
  .join(", ");

const guardMark = (bow: boolean) => ({
  weapon: bow ? sharedWords.combatClass.bow : sharedWords.combatClass.blade,
  bring: bow
    ? `${sharedWords.frontierTroopNames[TroopType.Archer].other} or ${sharedWords.frontierTroopNames[TroopType.Knight].other}`
    : sharedWords.frontierTroopNames[TroopType.Archer].other,
});

const uniformDepthBps = <K extends "campLaborBps" | "riftEssenceBps">(
  depths: readonly Record<K, number>[],
  key: K,
  label: string,
) => {
  const first = depths[0]?.[key];
  if (first === undefined || depths.some((depth) => depth[key] !== first)) {
    throw new Error(`${label} ratio differs by layer; update docs to list each layer separately`);
  }
  return first;
};
const campLaborBps = uniformDepthBps(frontierPreset.depths, "campLaborBps", "Camp Labor");
const riftEssenceBps = uniformDepthBps(frontierPreset.depths, "riftEssenceBps", "Rift Essence");

const ruinFamilyRange = (depth: number) =>
  `${beastOf("ruin", depth).name} (${range(...previewRuinGuardBounds(depth + 1, depth))} to ${range(...previewRuinGuardBounds(depth + RELICS_PER_LAYER, depth))})`;

const beastFamilies = [
  {
    name: "Herd",
    icon: beastMeaning(beastOf("herd", 0).model),
    ...guardMark(false),
    pays: `Wheat (${n(CONTRACT.herdGuardMultiplier)}x starting guard)`,
    surface: `${beastOf("herd", 0).name} (${range(frontierPreset.depths[0].beastWeakLower, frontierPreset.depths[0].beastWeakUpper)})`,
    veil: `${beastOf("herd", 1).name} (${range(frontierPreset.depths[1].beastWeakLower, frontierPreset.depths[1].beastWeakUpper)})`,
    hollow: `${beastOf("herd", 2).name} (${range(frontierPreset.depths[2].beastWeakLower, frontierPreset.depths[2].beastWeakUpper)})`,
  },
  {
    name: "Band",
    icon: beastMeaning(beastOf("band", 0).model),
    ...guardMark(true),
    pays: `Oath pick (${n(CONTRACT.oathDrawCount)} Oaths)`,
    surface: `${beastOf("band", 0).name} (${range(frontierPreset.depths[0].beastStrongLower, frontierPreset.depths[0].beastStrongUpper)})`,
    veil: `${beastOf("band", 1).name} (${range(frontierPreset.depths[1].beastStrongLower, frontierPreset.depths[1].beastStrongUpper)})`,
    hollow: `${beastOf("band", 2).name} (${range(frontierPreset.depths[2].beastStrongLower, frontierPreset.depths[2].beastStrongUpper)})`,
  },
  {
    name: "Camp",
    icon: beastMeaning(beastOf("camp", 0).model),
    ...guardMark(false),
    pays: `Labor (${pct(campLaborBps)} starting guard) + supply post`,
    surface: `${beastOf("camp", 0).name} (${range(frontierPreset.depths[0].siteGuardLower, frontierPreset.depths[0].siteGuardUpper)})`,
    veil: `${beastOf("camp", 1).name} (${range(frontierPreset.depths[1].siteGuardLower, frontierPreset.depths[1].siteGuardUpper)})`,
    hollow: `${beastOf("camp", 2).name} (${range(frontierPreset.depths[2].siteGuardLower, frontierPreset.depths[2].siteGuardUpper)})`,
  },
  {
    name: "Rift",
    icon: beastMeaning(beastOf("rift", 0).model),
    ...guardMark(true),
    pays: `Essence (${pct(riftEssenceBps)} starting guard)`,
    surface: `${beastOf("rift", 0).name} (${range(frontierPreset.depths[0].riftGuardLower, frontierPreset.depths[0].riftGuardUpper)})`,
    veil: `${beastOf("rift", 1).name} (${range(frontierPreset.depths[1].riftGuardLower, frontierPreset.depths[1].riftGuardUpper)})`,
    hollow: `${beastOf("rift", 2).name} (${range(frontierPreset.depths[2].riftGuardLower, frontierPreset.depths[2].riftGuardUpper)})`,
  },
  {
    name: "Ruin",
    icon: beastMeaning(beastOf("ruin", 0).model),
    ...guardMark(false),
    pays: "1 relic or 1 Glory cache",
    surface: ruinFamilyRange(0),
    veil: ruinFamilyRange(1),
    hollow: ruinFamilyRange(2),
  },
] as const;

export const FRONTIER = {
  day: {
    shortestHours: hoursOf(SHORT_DAY_UNITS),
    longestHours: dayLengthHours.at(-1)!,
    averageHours: averageDayHours,
    daysPerBag: DAYS_PER_BAG,
    bagHours: bagHoursValue,
    lengths: dayLengthsList,
    seasonDays: n(racePreset.seasonDays),
    seasonRealDays: n(seasonRealDays),
  },
  realm: {
    troops: n(config.startingResources.find((r: { resource: number }) => r.resource === KNIGHT).amount),
    wheat: n(config.startingResources.find((r: { resource: number }) => r.resource === WHEAT).amount),
    labor: n(config.startingResources.find((r: { resource: number }) => r.resource === LABOR).amount),
    firstMinuteSummary: `${buildingName(research.WORKSHOP, true)} (${n(workshopBaseLabor)}) + ${buildingName(research.BARRACKS, true)} (${n(barracksBaseLabor)}) + ${buildingName(research.FARM, true)} (${n(farmBaseLabor)}) = ${n(workshopBaseLabor + barracksBaseLabor + farmBaseLabor)} labor`,
    castleLevels: Array.from({ length: config.realmMaxLevel }, (_, level) => castleLevelLabel(level)),
    castleLevelInline: Array.from({ length: config.realmMaxLevel }, (_, level) => castleLevelInline(level)),
    catchUpLevel: castleLevelInline(rule.CATCH_UP_LIMIT),
    ranks: Array.from({ length: config.realmMaxLevel }, (_, level) => rankName(level)).join(" / "),
    maxLevel: n(config.realmMaxLevel),
    plots: Array.from({ length: config.realmMaxLevel }, (_, level) => n(buildablePlotCount(level))),
    armySlots: { first: n(limit.armySlotsFirst), most: n(limit.armySlotsMost) },
    deployCaps: [
      limit.settlementDeploymentCap,
      limit.cityDeploymentCap,
      limit.kingdomDeploymentCap,
      limit.empireDeploymentCap,
    ].map(n),
    castleLabor: [1, 2, 3].map((level) => n(config.realmUpgradeCosts[level][0].amount)),
    demolitionRefund: pct(frontierPreset.board.demolitionRefundBps),
    deployWheat: n(config.resources.productionBySimpleRecipe[KNIGHT][0].amount),
    storage: Array.from({ length: config.realmMaxLevel }, (_, level) =>
      n(frontierPreset.board.resourceStoreCaps[catchUpLevel(level)]!),
    ),
    laborStorage: Array.from({ length: config.realmMaxLevel }, (_, level) =>
      n(frontierPreset.board.laborStoreCaps![catchUpLevel(level)]!),
    ),
    storeroomLaborStorage: Array.from({ length: config.realmMaxLevel }, (_, level) =>
      n(
        Math.round(
          (frontierPreset.board.laborStoreCaps![catchUpLevel(level)]! *
            (10_000 + frontierPreset.board.storageStepBps)) /
            10_000,
        ),
      ),
    ),
    castleLaborRates: Array.from({ length: config.realmMaxLevel }, (_, level) =>
      perHour(config.resources.productionByComplexRecipeOutputs[LABOR] * castleLaborScale(level)),
    ),
    rationStep: String(frontierPreset.board.rationStep),
    copyMultipliers: [1, 2, 3, 4, 5, 6].map(copyMultiplierLabel).join(", "),
    copyCostsTable,
  },
  stamina: {
    max: n(stamina.staminaKnightMax),
    initial: n(Math.min(stamina.staminaInitial, stamina.staminaKnightMax)),
    perTick: n(stamina.staminaGainPerTick),
    perMinute: `+${staminaPerMinute}/min`,
    tickMinutes: n(tickMinutes),
    fullHours: n(((stamina.staminaKnightMax / stamina.staminaGainPerTick) * tickMinutes) / 60),
    day8h: n(stamina.staminaKnightMax + dayLengthHours[0]! * staminaPerHour),
    day24h: n(stamina.staminaKnightMax + dayLengthHours.at(-1)! * staminaPerHour),
    reveal: n(stamina.staminaExploreStaminaCost),
    scoutReveal: n(rule.SCOUT_EXPLORE_STAMINA),
    step: n(stamina.staminaTravelStaminaCost),
    attack: n(stamina.staminaAttackReq),
    defenseReq: n(stamina.staminaDefenseReq),
    wheatPerTroop: n(stamina.staminaExploreWheatCost),
    well: `${n(rule.WELL_REFILL_PERCENT)}% of its maximum`,
    wellBase: n(Math.round((stamina.staminaKnightMax * rule.WELL_REFILL_PERCENT) / 100)),
    wellReflection: n(Math.round((stamina.staminaKnightMax * oaths.REFLECTION_WELL_PERCENT) / 100)),
    wellLogisticsBase: n(Math.round((logisticsMaxValue * rule.WELL_REFILL_PERCENT) / 100)),
    wellLogisticsReflection: n(Math.round((logisticsMaxValue * oaths.REFLECTION_WELL_PERCENT) / 100)),
    logisticsStep: `+${n(rule.LOGISTICS_STEP_STAMINA)}`,
    logisticsStepAmount: `+${n(logisticsStepValue)}`,
    logisticsBonus: `+${n(logisticsBonusValue)}`,
    logisticsMax: n(logisticsMaxValue),
  },
  combat: {
    formula: combatFormula,
    damageFactor: n(damageFactorValue),
    beta: combatBetaValue,
    bladeDeepBeasts,
    bowDeepBeasts,
    exampleLabel: `${sharedWords.layerNames[0]} ${beastOf("camp", 0).name} camp`,
    exampleRatio: `${exampleMultiplier}x`,
    exampleGuard: n(campMid),
    exampleSent: n(campAttacker),
    exampleArchersKept: n(exampleArchers.kept),
    exampleArchersLost: n(exampleArchers.lost),
    exampleArchersExchanges: n(exampleArchers.exchanges),
    exampleKnightsKept: n(exampleKnights.kept),
    exampleKnightsLost: n(exampleKnights.lost),
    exampleKnightsExchanges: n(exampleKnights.exchanges),
    markRows: matchupGuardSizes.flatMap((size) => [markRow(size, false), markRow(size, true)]),
  },
  discovery: {
    layers: siteOddsByLayer,
    emptyRevealLimit: n(frontierPreset.discovery.emptyRevealLimit),
    spireRevealLimit: n(rule.SPIRE_REVEAL_LIMIT),
    spireStep: `${n(100 / rule.SPIRE_REVEAL_LIMIT)}%`,
  },
  sitePayouts: {
    herdMultiplier: `${n(CONTRACT.herdGuardMultiplier)}x`,
    campPercent: pct(campLaborBps),
    riftPercent: pct(riftEssenceBps),
    veilMultiplier: `${n(depthRewardPercent(1))}%`,
    hollowMultiplier: `${n(depthRewardPercent(2))}%`,
  },
  beastFamiliesCount: n(beastFamilies.length),
  beastFamilies,
  layers: {
    personalAnd: personalLayersAnd,
    personalOr: personalLayersOr,
    allAnd: allLayersAnd,
  },
  settings: {
    qualitiesOr: settingsQualitiesOr,
  },
  app: {
    desktopPlacesAnd: desktopAppPlacesAnd,
    chat: words.chat.chat,
    cosmetics: words.cosmetics.title,
    you: words.app.you,
  },
  orderAnswerSeconds: n(ACTION_ANSWER_WINDOW_MS / 1000),
  orderNoAnswer: new TransactionNoAnswerError("").message,
  mapEdgeRefusal: sharedWords.revert.mapEdge,
  depths: frontierPreset.depths.map((depth, index) => ({
    name: sharedWords.layerNames[index],
    revealPercent: `${depth.revealPercent}%`,
    revealCap: n(depth.revealCap),
    campGuard: `${beastOf("camp", index).name} ${range(depth.siteGuardLower, depth.siteGuardUpper)}`,
    riftGuard: `${beastOf("rift", index).name} ${range(depth.riftGuardLower, depth.riftGuardUpper)}`,
    beastWeak: `${beastOf("herd", index).name} ${range(depth.beastWeakLower, depth.beastWeakUpper)}`,
    beastStrong: `${beastOf("band", index).name} ${range(depth.beastStrongLower, depth.beastStrongUpper)}`,
    ruinGuard: beastOf("ruin", index).name,
  })),
  ruinGuardTable: sharedWords.layerNames.slice(0, 3).map((layer, depth) => {
    const cells = sharedWords.tier
      .slice(depth, depth + RELICS_PER_LAYER)
      .map((name, place) => `${name}: ${range(...previewRuinGuardBounds(depth + place + 1, depth))}`);
    return { layer, low: cells[0], mid: cells[1], high: cells[2] };
  }),
  caches: {
    surface: `${fragments.SURFACE_CACHE_PERCENT}%`,
    veil: `${fragments.VEIL_CACHE_PERCENT}%`,
    hollow: `${fragments.HOLLOW_CACHE_PERCENT}%`,
    troopsPerGlory: n(fragments.CACHE_TROOPS_PER_GLORY),
  },
  troops: {
    knight: sharedWords.frontierTroopNames[TroopType.Knight].other,
    archer: sharedWords.frontierTroopNames[TroopType.Archer].other,
    scout: sharedWords.frontierTroopNames[TroopType.Paladin].other,
  },
  buildingsCount: n(FRONTIER_BUILDING_TYPES.length),
  buildGroupsList,
  buildings: frontierBuildings,
  buildingIcons: {
    farm: buildingMeaning(research.FARM, true),
    workshop: buildingMeaning(research.WORKSHOP, true),
    storeroom: buildingMeaning(research.STOREROOM, true),
    conscriptionCamp: buildingMeaning(research.CONSCRIPTION_CAMP, true),
    rationsDepot: buildingMeaning(research.RATIONS_DEPOT, true),
    supplyYard: buildingMeaning(research.SUPPLY_YARD, true),
  },
  names: {
    farm: buildingName(research.FARM, true),
    barracks: buildingName(research.BARRACKS, true),
    range: buildingName(research.RANGE, true),
    scoutsLodge: buildingName(research.SCOUTS_LODGE, true),
    workshop: buildingName(research.WORKSHOP, true),
    storeroom: buildingName(research.STOREROOM, true),
    conscriptionCamp: buildingName(research.CONSCRIPTION_CAMP, true),
    rationsDepot: buildingName(research.RATIONS_DEPOT, true),
    supplyYard: buildingName(research.SUPPLY_YARD, true),
    deep: sharedWords.layerNames[3],
  },
  storeroom: {
    opens: castleLevelInline(research.STOREROOM_LEVEL),
    storageStep: pct(frontierPreset.board.storageStepBps),
  },
  rangeOpens: castleLevelInline(research.RANGE_LEVEL),
  scoutsLodgeOpens: castleLevelInline(research.SCOUTS_LODGE_LEVEL),
  conscriptionOpens: castleLevelInline(research.CONSCRIPTION_CAMP_LEVEL),
  rationsOpens: castleLevelInline(research.RATIONS_DEPOT_LEVEL),
  supplyYardOpens: castleLevelInline(research.SUPPLY_YARD_LEVEL),
  research: {
    farm: researchRow(research.ROW_FARM),
    workshop: researchRow(research.ROW_WORKSHOP),
    conscription: researchRow(research.ROW_CONSCRIPTION),
    rations: researchRow(research.ROW_RATIONS),
    training: researchRow(research.ROW_SUPPLY_YARD),
    oathSlots: researchRow(research.ROW_KNIGHT_OATHS).map((step, index) => ({
      slot: `Slot ${n(research.OATH_SLOTS_BASE + index + 1)}`,
      essence: step.essence,
      labor: step.labor,
    })),
    oathSlotsSummary: researchRow(research.ROW_KNIGHT_OATHS)
      .map(
        ({ essence, labor }, index) =>
          `Slot ${n(research.OATH_SLOTS_BASE + index + 1)}: ${essence} Essence, ${labor} labor`,
      )
      .join("; "),
    lore: researchRow(research.ROW_LORE).map((step) => ({ ...step, opensAt: rankName(loreOpensAtLevel(step.tier)) })),
    buildingRanks: n(researchRow(research.ROW_FARM).length),
    outputStep: pct(frontierPreset.board.outputStepBps),
  },
  attributes: {
    archerDamageReduction: `${100 - rule.FRONTIER_ARCHER_DAMAGE_PERCENT}%`,
    scoutDamageReduction: `${100 - rule.FRONTIER_SCOUT_DAMAGE_PERCENT}%`,
    knightGuardReduction: `${100 - rule.FRONTIER_KNIGHT_GUARD_DAMAGE_PERCENT}%`,
  },
  quest: {
    count: n(dailyQuests.length),
    bonusExtra: `+${n(questPreset.bonusPercent - 100)}%`,
    realmBonusExtra: `+${n(questRules.REALM_BONUS_PERCENT - 100)}%`,
    catchUpPay: `${n(Math.floor((questPreset.labor * questRewardPercent(0, 0)) / 100))} labor and ${n(Math.floor((questPreset.essence * questRewardPercent(0, 0)) / 100))} Essence`,
    sealDailyFragments: n(fragments.SEAL_DAILY_QUEST_FRAGMENTS),
    welcomeDailyFragments: n(fragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS),
    combinedDailyFragments: n(fragments.SEAL_DAILY_QUEST_FRAGMENTS + fragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS),
    welcomeTotalDrip: n(welcomePackDaysValue * fragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS),
    sealSeasonDrip: n(racePreset.seasonDays * fragments.SEAL_DAILY_QUEST_FRAGMENTS),
    levels: Array.from({ length: config.realmMaxLevel }, (_, level) => {
      const paidAt = (bonusPercent: number) => {
        const percent = questRewardPercent(level, bonusPercent);
        return `${n(Math.floor((questPreset.labor * percent) / 100))} labor + ${n(Math.floor((questPreset.essence * percent) / 100))} Essence`;
      };
      return {
        level: castleLevelLabel(level),
        base: paidAt(0),
        realmBonus: paidAt(questRules.REALM_BONUS_PERCENT - 100),
        bonus: paidAt(questPreset.bonusPercent - 100),
      };
    }),
    list: dailyQuests.map((quest, index) => ({
      name: quest.name,
      objective: questObjective(quest),
      baseCount: n(questPreset.baseCounts[index]!),
    })),
  },
  banes: {
    count: n(baneQuests.length),
    quietDays: n(banesPreset.quietDays),
    firstDay: n(banesPreset.quietDays + 1),
    chanceStep: `${n(banesPreset.chanceStep)}%`,
    quorum: `${n(banesPreset.quorumPercent)}%`,
    productionBaneName: worldBaneHead(baneConstants.ASH_FALL, baneRules).name,
    world: worldBanes.map((entry) => {
      const quest = baneQuests.find((q) => q.id === entry.quest);
      if (!quest) throw new Error(`Missing bane quest ${entry.quest}`);
      const head = worldBaneHead(entry.id, baneRules);
      const offset = (entry.quest - questRules.STAND) * config.realmMaxLevel;
      const targets = banesPreset.questCounts.slice(offset, offset + config.realmMaxLevel).map(n);
      return {
        name: head.name,
        icon: head.icon,
        effect: `${head.rule}.`,
        questName: quest.name,
        questObjective: questObjective(quest),
        targets: targets.join(" / "),
      };
    }),
    questNames: baneQuests.map((quest) => quest.name).join(", "),
  },
  deep: {
    sizes: deepSizes,
    sizesTable: deepSizes
      .map(({ size, realms, sites, gate, radius, tiles }) => [size, realms, sites, gate, radius, tiles].join(" | "))
      .join("\n"),
    ringSpacing: n(deepPreset.ringSpacing),
    guardSlots: n(rule.DEEP_GUARD_SLOTS),
    lossPerTick: n(deepPreset.lossPerTick),
    corePerTick: n(deepPreset.corePerTick),
    minePerTick: n(deepPreset.minePerTick),
    payCenter: n(deepPreset.buildingPay.center),
    payRing: n(deepPreset.buildingPay.ring),
    altarThreshold: n(deepPreset.altarThreshold),
    sitesCount: n(deepSites.length),
    sites: deepSites.map((site) => {
      const beast = deepPreset.beasts[site.key];
      const deepBeast = DEEP_BEASTS[site.key];
      return {
        name: site.name,
        beastName: deepBeast.name,
        beastIcon: beastMeaning(deepBeast.model),
        troops: n(beast.count),
        ...guardMark(beast.bow),
        pays: deepSitePays[site.key],
      };
    }),
  },
  aspectsCount: n(aspects.length),
  aspects: aspects.map((aspect) => ({
    name: aspect.name,
    icon: aspectMeaning(aspect.id),
    orders: ordersOfAspect(aspect.id).map((order) => ({
      name: order.orderName,
      icon: orderMeaning(order.orderId),
    })),
  })),
  race: {
    stages: n(raceRules.STAGE_COUNT),
    lastTriumphStage: n(raceRules.STAGE_COUNT - 1),
    stageHeight: n(racePreset.stageHeight),
    finishHeight: n(finishHeight),
    lordsPerHeight: n(ASPECT_REWARD.lordsPerHeight),
    finishBonus: n(ASPECT_REWARD.finishBonus),
    maxFinishLords: n(aspectLordsWorth(finishHeight, 1)),
    maxSeasonLords: n(raceLordsCeiling(finishHeight)),
    gloryToShare: n(ASPECT_REWARD.gloryToShare),
    triumphTable,
  },
  glory: {
    dailyLine: n(gloryPreset.dailyLine),
    ruinsADay: n(gloryPreset.ruinsADay),
    siteTake: n(gloryPreset.siteTake),
    siteHeldHours: n(gloryPreset.siteHeldSeconds / 3600),
    altarFire: n(gloryPreset.altarFire),
    stage: n(gloryPreset.stage),
    veilBand: n(gloryPreset.veilBand),
    hollowBand: n(gloryPreset.hollowBand),
    bandsADay: n(gloryPreset.bandsADay),
    baneDay: n(gloryPreset.baneDay),
  },
  oaths: {
    count: n(oathRows.length),
    drawCount: n(CONTRACT.oathDrawCount),
    baseSlots: n(research.OATH_SLOTS_BASE),
    extraSlots: n(research.OATH_SLOTS_STEPS),
    maxSlots: n(research.OATH_SLOTS_BASE + research.OATH_SLOTS_STEPS),
    rerollFragments: n(fragments.ITEM_PRICE_OATH_REROLL),
    rerollNote: `Spend a held Oath Reroll item or ${n(fragments.ITEM_PRICE_OATH_REROLL)} Fragments to reroll one offered Oath once per pick on the ${personalLayersAnd}.`,
    vitriolReduction: n(oaths.VITRIOL_TROOPS_PER_TICK),
    vitriolLoss: n(holdVitriolLoss),
    antidoteReductionPerTier: n(rule.RELIC_ANTIDOTE_TROOPS_PER_RANK),
    reflectionWell: `${n(oaths.REFLECTION_WELL_PERCENT)}%`,
    detectionLimit: n(oaths.DETECTION_EMPTY_REVEAL_LIMIT),
    angerAttack: n(angerAttackCost),
    furyPercent: `${n(oaths.FURY_REFUND_PERCENT)}%`,
    furyRefundBase: n(furyRefundBaseValue),
    furyRefundAnger: n(furyRefundAngerValue),
    furyExampleAttacks: n(furyExampleAttacks),
    furyExampleTotal: n(furyExampleAttacks * stamina.staminaAttackReq),
    furyExampleWrong: n(furyExampleAttacks * furyRefundBaseValue),
    skillThreshold: n(oaths.SKILL_BELOW_STAMINA),
    skillDamagePercent: `+${n(oaths.SKILL_DAMAGE_PERCENT)}%`,
    skillExampleStart: n(stamina.staminaAttackReq + skillExampleAfterValue),
    skillExampleAfter: n(skillExampleAfterValue),
    skillExampleEnd: n(skillExampleAfterValue + furyRefundBaseValue),
    twinsPercent: `${n(oaths.TWINS_DAMAGE_PERCENT)}%`,
    titansBonus: `+${n(oaths.TITANS_STAMINA)}`,
    titansBaseMax: n(stamina.staminaKnightMax + oaths.TITANS_STAMINA),
    titansLogisticsMax: n(logisticsMaxValue + oaths.TITANS_STAMINA),
    bandSummary: `${beastOf("band", 0).name} ${range(frontierPreset.depths[0].beastStrongLower, frontierPreset.depths[0].beastStrongUpper)}, ${beastOf("band", 1).name} ${range(frontierPreset.depths[1].beastStrongLower, frontierPreset.depths[1].beastStrongUpper)}, ${beastOf("band", 2).name} ${range(frontierPreset.depths[2].beastStrongLower, frontierPreset.depths[2].beastStrongUpper)}`,
    rows: oathRows,
    pairs: [
      {
        job: `Clear ${n(breakTarget)} ${sharedWords.frontierTroopNames[TroopType.Knight].other} guarding a Deep site (attacking ${sharedWords.frontierTroopNames[TroopType.Knight].other}; ${oathName(oaths.TWINS)} uses a ${n(twinsAllyCount)}-troop adjacent own army that takes 0 losses)`,
        none: `${n(minKnightsToClear(breakTarget, { defenderGuard: true }))} ${sharedWords.frontierTroopNames[TroopType.Knight].other}`,
        first: `${oathName(oaths.POWER)}: ${n(minKnightsToClear(breakTarget, { defenderGuard: true, attackerOaths: powerMask }))} ${sharedWords.frontierTroopNames[TroopType.Knight].other}`,
        second: `${oathName(oaths.TWINS)}: ${n(minKnightsToClear(breakTarget, { defenderGuard: true, attackerOaths: twinsMask, twinCount: twinsAllyCount }))} ${sharedWords.frontierTroopNames[TroopType.Knight].other}`,
        both: `${n(
          minKnightsToClear(breakTarget, {
            defenderGuard: true,
            attackerOaths: powerMask | twinsMask,
            twinCount: twinsAllyCount,
          }),
        )} ${sharedWords.frontierTroopNames[TroopType.Knight].other}`,
      },
      {
        job: `Hold a Deep site for ${holdTicks} ticks starting with ${n(holdStart)} ${sharedWords.frontierTroopNames[TroopType.Knight].other} (rival ${sharedWords.frontierTroopNames[TroopType.Knight].other} needed to clear)`,
        none: `${n(minKnightsToClear(holdBaseRemaining, { defenderGuard: true }))} ${sharedWords.frontierTroopNames[TroopType.Knight].other}`,
        first: `${oathName(oaths.PROTECTION)}: ${n(minKnightsToClear(holdBaseRemaining, { defenderGuard: true, defenderOaths: protectionMask }))} ${sharedWords.frontierTroopNames[TroopType.Knight].other}`,
        second: `${oathName(oaths.VITRIOL)}: ${n(minKnightsToClear(holdVitriolRemaining, { defenderGuard: true }))} ${sharedWords.frontierTroopNames[TroopType.Knight].other}`,
        both: `${n(minKnightsToClear(holdVitriolRemaining, { defenderGuard: true, defenderOaths: protectionMask }))} ${sharedWords.frontierTroopNames[TroopType.Knight].other}`,
      },
      {
        job: `Stamina spent across ${attackChainCount} won attacks`,
        none: `${n(attackChainCount * baseAttackCost)} stamina`,
        first: `${oathName(oaths.ANGER)}: ${n(attackChainCount * angerCost)} stamina`,
        second: `${oathName(oaths.FURY)}: ${n(attackChainCount * baseFuryCost)} stamina`,
        both: `${n(attackChainCount * angerFuryCost)} stamina`,
      },
      {
        job: `Cleared-site payout on a clean win (<${n(oaths.PERFECTION_LOSS_PERCENT)}% lost)`,
        none: `${n(sitePayPct(0, true))}%`,
        first: `${oathName(oaths.RAGE)}: ${n(ragePct)}%`,
        second: `${oathName(oaths.PERFECTION)}: ${n(perfectionPct)}%`,
        both: `${ragePerfectionPct}%`,
      },
    ],
  },
  relics: {
    count: n(RELIC_KINDS.length),
    tiersCount: n(sharedWords.tier.length),
    firstTier: sharedWords.tier[0],
    lastTier: sharedWords.tier[sharedWords.tier.length - 1],
    slots: n(CONTRACT.armyRelicSlots),
    minutesPerTier: n(CONTRACT.relicSecondsPerRank / 60),
    maxMinutes: n((CONTRACT.relicSecondsPerRank * rule.ATTRIBUTE_CAP) / 60),
    rows: RELIC_KINDS.map((kind) => ({
      name: words.relic.kinds[kind],
      icon: relicMeaning(kind),
      common: relicEffect({ kind, rank: 1 }, oathEffectBase),
      legendary: relicEffect({ kind, rank: rule.ATTRIBUTE_CAP }, oathEffectBase),
    })),
    layerOdds: frontierPreset.depths.map((depth, index) => ({
      layer: sharedWords.layerNames[index],
      odds: chestOdds(depth.chest),
    })),
  },
  shop: {
    payTokens: allPayTokens,
    tabsList: shopTabsAnd,
    tabs: words.shop.tabs,
    featuredOffers: featuredOffersAnd,
    giftOffers: giftOffersAnd,
    cardMethod: words.fragmentsPage.methods.stripe,
    cardHeading: words.fragmentsPage.stripeHeading,
    starknetMethod: words.fragmentsPage.methods.starknet,
    otherWalletMethod: words.fragmentsPage.methods.wallet,
    otherWalletNote: words.fragmentsPage.methodNotes.wallet,
    realmsWallet: words.wallet.realmsWallet,
    starknetWallets: PAYOUT_WALLET.wallets,
    layerswapRoutes,
    directEvmTokens,
    lordsNote: `When paying from a Starknet wallet, the Shop accepts ${allPayTokens} for Fragments, packs, and the Ancient Seal (card and other wallets are also supported).`,
    statusNote: anySpendEnabled ? "Spending Fragments is on." : "Spending Fragments is turned off.",
    sealRule: `Lasts the whole season. Gives +${n(questPreset.bonusPercent - 100)}% daily quest labor and Essence, +${n(fragments.SEAL_DAILY_QUEST_FRAGMENTS)} Fragments per daily quest (${words.shop.sealPaysNext(SEAL_EARN_BACK_DAYS)}), and the Season 1 Realm skin. Buy with Fragments or directly in dollars (card, Starknet wallet, or another wallet); you can also gift an Ancient Seal or redeem a code.`,
    sealPaysNext: words.shop.sealPaysNext(SEAL_EARN_BACK_DAYS),
    staminaRule: `Fills an army's stamina bar, ${refillsADay} per army each game day, on the ${personalLayersAnd} (${n(fragments.ITEM_PRICE_STAMINA_REFILL)} Fragments per Stamina Refill item; Fragments only). Does not work inside the ${sharedWords.layerNames[3]}.`,
    fillRelicsRule: `Fills every empty non-active relic slot with a Tier I relic on the ${personalLayersAnd} (${n(fragments.ITEM_PRICE_FILL_RELICS)} Fragments per Fill Relics item; Fragments only). Does not work inside the ${sharedWords.layerNames[3]}.`,
    giftSealName: words.shop.giftPass,
    giftSealRule: `Creates a shareable Ancient Seal code you can copy or send to another player. Buy with Fragments or directly in dollars (including by card).`,
    fragmentPrice: dollars(FRAGMENT_CENTS),
    dailyCap: n(FRAGMENTS_A_DAY),
    sealFragments: n(fragments.SEAL_FRAGMENTS),
    sealPrice: dollars(SEAL_PRICE_CENTS),
    staminaRefillFragments: n(fragments.ITEM_PRICE_STAMINA_REFILL),
    oathRerollFragments: n(fragments.ITEM_PRICE_OATH_REROLL),
    fillRelicsFragments: n(fragments.ITEM_PRICE_FILL_RELICS),
    welcomePackPrice: dollars(SHOP_PACK_PRICE_CENTS.Welcome),
    welcomePackDays: n(welcomePackDaysValue),
    welcomePackSummary: `Once per account. Grants ${n(fragments.WELCOME_PACK_FRAGMENTS)} Fragments, ${n(fragments.WELCOME_PACK_REFILLS)}× Stamina Refill, ${n(fragments.WELCOME_PACK_REROLLS)}× Oath Reroll, ${n(welcomePackDaysValue)} days of +${n(questPreset.bonusPercent - 100)}% daily quest labor and Essence (does not stack with the Ancient Seal or a Realm NFT; the highest applies), and +${n(fragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS)} Fragments per daily quest (${n(welcomePackDaysValue * fragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS)} Fragments total drip; stacks with Ancient Seal to +${n(fragments.SEAL_DAILY_QUEST_FRAGMENTS + fragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS)}/day).`,
    expeditionPackPrice: dollars(SHOP_PACK_PRICE_CENTS.Expedition),
    expeditionPackSummary: `${n(fragments.EXPEDITION_PACK_REFILLS)}× Stamina Refill, ${n(fragments.EXPEDITION_PACK_REROLLS)}× Oath Reroll, and ${n(fragments.EXPEDITION_PACK_FILL_RELICS)}× Fill Relics.`,
    refills10PackPrice: dollars(SHOP_PACK_PRICE_CENTS.Refills10),
    refills10Qty: n(fragments.REFILL_PACK_QTY),
    rerolls10PackPrice: dollars(SHOP_PACK_PRICE_CENTS.Rerolls10),
    rerolls10Qty: n(fragments.REROLL_PACK_QTY),
    fillRelics10PackPrice: dollars(SHOP_PACK_PRICE_CENTS.FillRelics10),
    fillRelics10Qty: n(fragments.FILL_RELICS_PACK_QTY),
    packs: Object.values(STORE_PRODUCTS).map((pack) => ({
      fragments: n(pack.fragments),
      price: dollars(pack.cents),
    })),
    friendGlory: n(FRIEND_GLORY),
    friendFragments: n(FRIEND_FRAGMENTS),
    leaderBands: LEADER_BAND_CENTS.map(
      (cents, band) =>
        `${dollars(cents)} each for friends ${n(band * LEADER_BAND_FRIENDS + 1)} to ${n((band + 1) * LEADER_BAND_FRIENDS)}`,
    ).join(", "),
    leaderFragmentShare: `${n((leaderGiftCents(100) / (100 * FRAGMENT_CENTS)) * 100)}%`,
    leaderSealCodes: n(LEADER_SEAL_CODES),
    leaderCurrency: LEADER_PAYOUT_CURRENCY,
  },
};
