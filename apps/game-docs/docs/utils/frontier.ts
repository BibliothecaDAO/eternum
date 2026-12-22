import { nativePresetForId, nativePresetIdFor } from "../../../../config/source/native";
import { seasonDayUnitSeconds } from "../../../../config/source/common/season-clock";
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
  deepSiteCount,
  ONCE_ONLY_SHOP_PACKS,
  SEAL_PRICE_CENTS,
  SHOP_PACK_PRICE_CENTS,
  TransactionNoAnswerError,
} from "@bibliothecadao/eternum/game-client";
import { EXTERNAL_PAY_TOKENS, MAINNET_TOKENS, RAIL_PAY_TOKENS } from "../../../../packages/chain/src/tokens";
import { LAYERSWAP_SOURCES } from "../../../../packages/chain/src/layerswap";
import { buildablePlotCount } from "../../../../packages/core/src/utils/castle-reach";
import {
  buildingCopyCost,
  buildingCopyMultiplier,
  oathSlotsAt,
  researchRow as readResearchRow,
  oathAttackStamina,
  oathDeepLossPerTick,
  oathFuryRefund,
  oathSitePay,
} from "@bibliothecadao/eternum";
import { researchStamina } from "@bibliothecadao/eternum/troop-stamina";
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
import { placeGainLine } from "../../../game/src/ui/features/frontier/build/place-gain";
import { triumphHead, worldBaneHead } from "./bane-faces";
import { relicEffect } from "../../../game/src/ui/features/frontier/relics/relic-catalog";
import {
  sharedWords,
  BiomeType,
  BuildingType,
  DEEP_BEASTS,
  FRAGMENT_CENTS,
  FRAGMENT_SPEND_COMMANDS,
  FRAGMENTS_A_DAY,
  FRIEND_FRAGMENTS,
  FRIEND_GLORY,
  FRONTIER_BUILDING_TYPES,
  buildingOpensAtLevel,
  LEADER_BAND_CENTS,
  LEADER_PLACES,
  leaderGiftCents,
  LEADER_PAYOUT_CURRENCY,
  LEADER_SEAL_CODES,
  RACE_POOL_LORDS,
  RESOURCE_PRECISION,
  STORE_PRODUCTS,
  TroopType,
  aspectName,
  aspects,
  baneQuests,
  beastOf,
  siteBeastOf,
  buildingName,
  castleLaborScale,
  CONTRACT,
  dailyQuests,
  type DeepSiteFamily,
  deepSites,
  getProducedResource,
  orders,
  ordersOfAspect,
  questObjective,
  questRewardPercent,
  rankName,
  resourceName,
  troopOfResource,
  worldBanes,
} from "@bibliothecadao/types";
import { ETERNUM_CONFIG } from "./config";
import { PAYOUT_WALLET } from "./payout-wallet";

const SEAL_EARN_BACK_DAYS = Math.ceil(fragments.SEAL_FRAGMENTS / fragments.SEAL_DAILY_QUEST_FRAGMENTS);

const frontierPreset = nativePresetForId(nativePresetIdFor("frontier"));
if (!frontierPreset.rings) throw new Error("Frontier's guide needs the preset's rings");
const frontierRings = frontierPreset.rings;
const config = ETERNUM_CONFIG("frontier");
const stamina = config.troop.stamina;
const limit = config.troop.limit;
const deepPreset = frontierPreset.deep!;
const racePreset = frontierPreset.race!;
const gloryPreset = frontierPreset.glory!;
const crownSteps = Object.values(gloryPreset.achievements.crown!).flat();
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

const researchPreset = frontierPreset.researchRules!;
const researchRules = {
  first_essence: researchPreset.firstEssence.map(BigInt),
  rows: researchPreset.rows.map(({ row, opensAt, lastLevel, ladder }) => ({
    row,
    opens_at: opensAt,
    last_level: lastLevel,
    ladder,
  })),
};

const PRICED_RESEARCH_LEVELS = 7;

const researchFigures = (row: number) => {
  const rules = readResearchRow(researchRules, config.buildings.buildingFixedCostScalePercent, row);
  const levels = Array.from({ length: rules.lastLevel ?? PRICED_RESEARCH_LEVELS }, (_, index) => ({
    essence: n(Number(rules.essence(index + 1))),
    opensAt: rankName(rules.opensAt(index + 1)),
  }));
  return { levels, first: levels[0]!, last: rules.lastLevel === undefined ? "None" : `Level ${n(rules.lastLevel)}` };
};

const fieldsFigures = researchFigures(research.FIELDS_RESEARCH);
const rationsRule = readResearchRow(
  researchRules,
  config.buildings.buildingFixedCostScalePercent,
  research.RATIONS_RESEARCH,
);
const deployWheat = config.resources.productionBySimpleRecipe[KNIGHT][0].amount;
const deployWheatAt = (level: number) =>
  String(Number((deployWheat - frontierPreset.board.rationStep * level).toFixed(2)));
const oathSlotResearch = researchFigures(research.OATH_SLOTS_RESEARCH).levels.map((level, index) => ({
  ...level,
  slot: `Slot ${n(oathSlotsAt(index + 1))}`,
}));
const essenceLadder = listAnd(fieldsFigures.levels.map(({ essence }) => essence));

const wholeLords = (wei: bigint) => n(Number(wei / 10n ** 18n));
const racePoolLords = Object.values(RACE_POOL_LORDS).reduce((sum, lords) => sum + lords, 0n);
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

const deepOuterRing = deepPreset.sizes[0]!.at(-1)!;
const oathEffectBase = {
  attackStamina: stamina.staminaAttackReq,
  revealStamina: stamina.staminaExploreStaminaCost,
  maxStamina: stamina.staminaKnightMax,
  staminaPerSecond: stamina.staminaGainPerTick / config.tick.armiesTickIntervalInSeconds,
  deepLossPerTick: deepOuterRing.poison,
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
const STAMINA_EXAMPLE_LEVEL = 6;
const staminaExampleMax = stamina.staminaKnightMax + researchStamina(STAMINA_EXAMPLE_LEVEL);
const wellRefillShare = `${n(rule.WELL_REFILL_PERCENT)}% of its maximum`;
const wellRefillOf = (bar: number) => n(Math.round((bar * rule.WELL_REFILL_PERCENT) / 100));

const castleLevelLabel = (level: number) => `Level ${level + 1} (${rankName(level)})`;
const castleLevelInline = (level: number) => `castle level ${level + 1} (${rankName(level)})`;

const copySurchargeBps = config.buildings.buildingFixedCostScalePercent;
const copyMultiplierLabel = (copyNumber: number) =>
  `${Number(buildingCopyMultiplier(copyNumber - 1, copySurchargeBps).toFixed(2))}x`;
const strengthDivisor = Math.round(2 ** 64 / Number(config.troop.damage.damageScalingFactor));
const combatFormula = `round(strength ÷ ${n(strengthDivisor)})`;
const farmBaseLabor = config.buildings.simpleBuildingCost[research.FARM][0].amount;
const workshopBaseLabor = config.buildings.simpleBuildingCost[research.WORKSHOP][0].amount;
const barracksBaseLabor = config.buildings.simpleBuildingCost[research.BARRACKS][0].amount;
const startingLabor = config.startingResources.find((r: { resource: number }) => r.resource === LABOR).amount;
if (workshopBaseLabor + barracksBaseLabor + farmBaseLabor > startingLabor) {
  throw new Error(
    `Starter buildings (${workshopBaseLabor + barracksBaseLabor + farmBaseLabor}) exceed starting labor (${startingLabor})`,
  );
}
const baseStore = frontierPreset.board.resourceStoreCaps;
const storeCopiesFor = (level: number): number =>
  Math.max(
    0,
    Math.ceil(
      (config.realmUpgradeCosts[level + 1][0].amount / baseStore[level]! - 1) /
        (frontierPreset.board.storageStepBps / 10_000),
    ),
  );
const copyCostGroups = new Map<number, string[]>();
for (const id of FRONTIER_BUILDING_TYPES) {
  const base = config.buildings.simpleBuildingCost[id][0].amount;
  copyCostGroups.set(base, [...(copyCostGroups.get(base) ?? []), buildingName(id, true)]);
}
const copyCostsTable = [...copyCostGroups.entries()]
  .map(
    ([base, names]) =>
      `${names.join(", ")} | ${[1, 2, 3, 4, 5, 6].map((copy) => n(Math.floor(buildingCopyCost(base, copy - 1, copySurchargeBps)))).join(" | ")}`,
  )
  .join("\n");

const buildingMakes = (id: BuildingType): string => {
  const produced = getProducedResource(id);
  if (produced === undefined)
    return (
      placeGainLine(
        frontierPreset.natureGains!.map(({ place, building, gainBps }) => ({ place, building, gain_bps: gainBps })),
        id,
      ) ?? words.makesNothingYet
    );
  const troop = troopOfResource(produced);
  return troop ? sharedWords.frontierTroopNames[troop.troopType].other : resourceName(produced, true);
};

const frontierBuildings = FRONTIER_BUILDING_TYPES.map((id) => {
  const rate = buildingRate(id);
  return {
    name: buildingName(id, true),
    makes: rate ? `${buildingMakes(id)} (${rate}/h)` : buildingMakes(id),
    icon: buildingMeaning(id, true),
    opens: castleLevelLabel(buildingOpensAtLevel(id)),
    price: priceOf(config.buildings.simpleBuildingCost[id]),
  };
});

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
const campMid = frontierRings.layers[0].guards[0];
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
const knightsBeatBowAtAdvantage = matchupGuardSizes.every((guardCount) =>
  advantageMultipliers.every((multiplier) => {
    const send = Math.round(guardCount * multiplier);
    const knights = runFight("Knight", send, "Archer", guardCount);
    const archers = runFight("Archer", send, "Archer", guardCount);
    return knights.wins && knights.kept > archers.kept;
  }),
);
const knightsLoseEvenSmallBow = !runFight("Knight", campMid, "Archer", campMid).wins;
if (!archersBeatBladeAtExample || !knightsBeatBowAtAdvantage || !knightsLoseEvenSmallBow) {
  throw new Error("Combat matchup prose and Bring column disagree with forecastFight outcomes");
}

const RING_NAMES = ["Ring 1", "Ring 2", "Ring 3", "the Dark"] as const;
const [surfaceRings, ...lowerRings] = frontierRings.layers;
if (
  lowerRings.some(({ guardPayPercents, emptyTilePayPercent }) => emptyTilePayPercent || guardPayPercents.some(Boolean))
) {
  throw new Error("A layer below the Surface pays for tiles or guards; update what a reveal pays");
}
const surfacePays = surfaceRings!.guardPayPercents.map((percent) => `${percent}%`);
const surfaceGuardPay = `${surfacePays[0]} to ${surfacePays.at(-1)} of starting guard, ${sharedWords.layerNames[0]} only`;
const EMPTY_TILE_EXAMPLE_TROOPS = 10_000;
const siteOdds = [0, 1].flatMap((layer) =>
  frontierRings.layers[layer]!.findPercents.map(({ herd, band, camp, rift, shrine, well }, ring) => {
    const nothing = 100 - herd - band - camp - rift - shrine - well;
    const odds = { herd, camp, rift, band, shrine, well, nothing };
    return {
      where: `${sharedWords.layerNames[layer]}, ${RING_NAMES[ring]}`,
      ...(Object.fromEntries(Object.entries(odds).map(([kind, percent]) => [kind, `${percent}%`])) as Record<
        keyof typeof odds,
        string
      >),
    };
  }),
);

const hollowRings = frontierRings.layers[2]!;
if (hollowRings.findPercents.some(({ herd, ...others }) => !herd || Object.values(others).some(Boolean)))
  throw new Error("The Hollow holds more than stragglers; update what a Hollow reveal can find");
if (frontierRings.deepShadow.stragglerPercent !== 50)
  throw new Error("A straggler no longer takes half its troops from the Deep Shadow; update The Deep Shadow");
if (rule.FRONTIER_ARCHER_DAMAGE_PERCENT !== rule.FRONTIER_SCOUT_DAMAGE_PERCENT)
  throw new Error("Scouts and Archers deal different damage; update the Hollow's stragglers");
const stragglers = [TroopType.Paladin, TroopType.Knight, TroopType.Archer].map(
  (troop) => sharedWords.stragglerNames[troop].other,
);
const stragglersInRing = [...stragglers, listOr(stragglers)];
const darkGrowth = `+${hollowRings.darkGrowthPercent}% per Dark tile`;
const hollow = {
  scouts: sharedWords.stragglerNames[TroopType.Paladin].other,
  archers: sharedWords.stragglerNames[TroopType.Archer].other,
  damage: `${rule.FRONTIER_ARCHER_DAMAGE_PERCENT}%`,
  dropEvery: n(frontierRings.stragglersPerRelic),
  rows: hollowRings.findPercents.map(({ herd }, ring) => ({
    where: `${sharedWords.layerNames[2]}, ${RING_NAMES[ring]}`,
    stragglers: stragglersInRing[ring]!,
    chance: `${herd}%`,
    troops: ring === 3 ? `${n(hollowRings.guards[ring]!)} (${darkGrowth})` : n(hollowRings.guards[ring]!),
    relicTier: sharedWords.tier[ring + 1]!,
  })),
};

type DeepRing = (typeof deepPreset.sizes)[number][number];
type DeepSiteKey = (typeof deepSites)[number]["key"];
const deepSitesIn = (ring: DeepRing, key: DeepSiteKey) =>
  (ring.sites as Partial<Record<DeepSiteKey, number>>)[key] ?? 0;
const deepRings = deepPreset.sizes.flat();
const deepRingsHolding = (keys: readonly DeepSiteKey[]) =>
  deepRings.filter((ring) => keys.some((key) => deepSitesIn(ring, key) > 0));
const deepPayOf = (key: DeepSiteKey) => n(deepRingsHolding([key])[0]!.pay);
const deepSiteCounts = Object.fromEntries(
  deepSites.map(({ key }) => [
    key,
    n(deepRingsHolding([key]).length ? deepSitesIn(deepRingsHolding([key])[0]!, key) : 0),
  ]),
) as Record<DeepSiteKey, string>;
const deepStartAltars = deepSites
  .filter(({ family }) => family === "altar")
  .reduce((total, { key }) => total + deepPreset.sizes[0]!.reduce((sum, ring) => sum + deepSitesIn(ring, key), 0), 0);
const firstDeepGuards = deepPreset.sizes[0]!.reduce(
  (total, ring) => total + ring.guard * Object.values(ring.sites).reduce((sum, count) => sum + (count ?? 0), 0),
  0,
);
const deepSizes = deepPreset.sizes.map((rings, index) => {
  const gate = deepGateRadius(
    { ring_spacing: deepPreset.ringSpacing, growth: deepPreset.growth, edge_rings: deepPreset.drawnDarkRings },
    index + 1,
  );
  return {
    sites: n(deepSiteCount(index + 1)),
    gate: n(gate),
    realms: index === 0 ? "Start" : n(deepPreset.growth[index - 1]!),
    ringsTable: [
      ...rings.map((ring, place) => [
        n(place * deepPreset.ringSpacing),
        deepSites
          .flatMap((site) => (deepSitesIn(ring, site.key) ? [`${deepSitesIn(ring, site.key)} ${site.name}`] : []))
          .join(", "),
        n(ring.guard),
        n(ring.poison),
      ]),
      [n(gate), "The gates", "None", n(deepPreset.gatePoison)],
      [`Past ${n(gate)}`, "The Dark", "None", n(deepPreset.darkPoison)],
    ]
      .map((cells) => cells.join(" | "))
      .join("\n"),
  };
});
const deepSitePays: Record<DeepSiteFamily, string> = {
  foundation: `${n(deepPreset.buildingPay.center)} at the Heart or ${n(deepPreset.buildingPay.ring)} in a ring, in hyperstructure height per tick`,
  core: `${deepPayOf("core")} Essence per tick (${deepPayOf("richCore")} rich), shared by guards`,
  mine: `${deepPayOf("mine")} labor per tick (${deepPayOf("richMine")} rich), shared by guards`,
  altar: `${n(deepPreset.buildingPay.ring)} on the Bane bar per tick (triggers Team Bane at ${n(deepPreset.altarThreshold)})`,
};
const deepFamilies = [...new Set(deepSites.map(({ family }) => family))].map((family) => {
  const members = deepSites.filter((site) => site.family === family && deepRingsHolding([site.key]).length > 0);
  const guards = deepRingsHolding(members.map(({ key }) => key)).map(({ guard }) => guard);
  return {
    name: members.map(({ name }) => name).join(", "),
    beastName: DEEP_BEASTS[family].name,
    beastIcon: beastMeaning(DEEP_BEASTS[family].model),
    troops: range(Math.min(...guards), Math.max(...guards)),
    bow: deepPreset.bows[family],
    pays: deepSitePays[family],
  };
});

const powerMask = oathMask(oaths.POWER);
const twinsMask = oathMask(oaths.TWINS);
const protectionMask = oathMask(oaths.PROTECTION);
const breakTarget = 10_000;
const twinsAllyCount = 5_000;
const holdTicks = 15;
const holdStart = 9000;
const holdBaseLoss = Number(oathDeepLossPerTick(0, BigInt(deepOuterRing.poison) * PRECISION) / PRECISION);
const holdVitriolLoss = Number(
  oathDeepLossPerTick(oathMask(oaths.VITRIOL), BigInt(deepOuterRing.poison) * PRECISION) / PRECISION,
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
const deepBeastNames = (bow: boolean) =>
  deepFamilies
    .filter((site) => site.bow === bow)
    .map((site) => site.beastName)
    .join(", ");
const bladeDeepBeasts = deepBeastNames(false);
const bowDeepBeasts = deepBeastNames(true);

const guardMark = (bow: boolean) => ({
  weapon: bow ? sharedWords.combatClass.bow : sharedWords.combatClass.blade,
  bring: bow
    ? `${sharedWords.frontierTroopNames[TroopType.Archer].other} or ${sharedWords.frontierTroopNames[TroopType.Knight].other}`
    : sharedWords.frontierTroopNames[TroopType.Archer].other,
});

const beastFamilies = [
  {
    name: "Herd",
    icon: beastMeaning(beastOf("herd", 0).model),
    weapon: `${guardMark(false).weapon} (matches boss in ${sharedWords.layerNames[1]})`,
    bring: `${guardMark(false).bring} (or ${sharedWords.frontierTroopNames[TroopType.Knight].other} if ${sharedWords.layerNames[1]} boss is ranged)`,
    pays: `Wheat (${surfaceGuardPay})`,
    surface: beastOf("herd", 0).name,
    veil: beastOf("herd", 1).name,
  },
  {
    name: "Oathsworn",
    icon: beastMeaning(beastOf("band", 0).model),
    ...guardMark(true),
    pays: `Oath pick (${n(CONTRACT.oathDrawCount)} Oaths)`,
    surface: beastOf("band", 0).name,
    veil: beastOf("band", 1).name,
  },
  {
    name: "Camp",
    icon: beastMeaning(beastOf("camp", 0).model),
    ...guardMark(false),
    pays: `Labor (${surfaceGuardPay})`,
    surface: beastOf("camp", 0).name,
    veil: beastOf("camp", 1).name,
  },
  {
    name: "Rift",
    icon: beastMeaning(beastOf("rift", 0).model),
    ...guardMark(true),
    pays: `Essence (${surfaceGuardPay})`,
    surface: beastOf("rift", 0).name,
    veil: beastOf("rift", 1).name,
  },
] as const;

const surfaceDarkBeast = (family: "herd" | "camp" | "rift") =>
  siteBeastOf(family, 0, { gameHasDeep: true, inTheDark: true }).name;
const surfaceDark = {
  herd: surfaceDarkBeast("herd"),
  camp: surfaceDarkBeast("camp"),
  rift: surfaceDarkBeast("rift"),
};

const spreads = new Set(frontierRings.layers.map(({ spreadPercent }) => spreadPercent));
if (spreads.size !== 1) throw new Error("Guard spread differs by layer; update docs to list each layer separately");
const ringSpread = `${[...spreads][0]}%`;

const leaderBandFriends = LEADER_PLACES / LEADER_BAND_CENTS.length;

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
    ranks: Array.from({ length: config.realmMaxLevel }, (_, level) => rankName(level)).join(" / "),
    maxLevel: n(config.realmMaxLevel),
    plots: Array.from({ length: config.realmMaxLevel }, (_, level) => n(buildablePlotCount(level))),
    armies: [limit.settlementArmies, limit.cityArmies, limit.kingdomArmies, limit.empireArmies].map(n),
    deployCaps: [
      limit.settlementDeploymentCap,
      limit.cityDeploymentCap,
      limit.kingdomDeploymentCap,
      limit.empireDeploymentCap,
    ].map(n),
    castleLabor: [1, 2, 3].map((level) => n(config.realmUpgradeCosts[level][0].amount)),
    demolitionRefund: pct(frontierPreset.board.demolitionRefundBps),
    deployWheat: n(config.resources.productionBySimpleRecipe[KNIGHT][0].amount),
    storage: baseStore.map(n),
    storeStep: pct(frontierPreset.board.storageStepBps),
    laborStoresFor: Array.from({ length: config.realmMaxLevel - 1 }, (_, level) => n(storeCopiesFor(level))),
    castleLaborRates: Array.from({ length: config.realmMaxLevel }, (_, level) =>
      perHour(config.resources.productionByComplexRecipeOutputs[LABOR] * castleLaborScale(level)),
    ),
    rationStep: String(frontierPreset.board.rationStep),
    copyMultipliers: [1, 2, 3, 4, 5, 6].map(copyMultiplierLabel).join(", "),
    copyCostsTable,
  },
  stamina: {
    max: n(stamina.staminaKnightMax),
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
    well: wellRefillShare,
    wellRefill: `${wellRefillShare} (${wellRefillOf(stamina.staminaKnightMax)} on a ${n(stamina.staminaKnightMax)} bar, or ${wellRefillOf(staminaExampleMax)} on a ${n(staminaExampleMax)} bar at Stamina level ${n(STAMINA_EXAMPLE_LEVEL)})`,
    wellReflection: n(Math.round((stamina.staminaKnightMax * oaths.REFLECTION_WELL_PERCENT) / 100)),
    wellExampleReflection: n(Math.round((staminaExampleMax * oaths.REFLECTION_WELL_PERCENT) / 100)),
    researchStep: n(rule.RESEARCH_STEP_STAMINA),
    exampleLevel: n(STAMINA_EXAMPLE_LEVEL),
    exampleMax: n(staminaExampleMax),
  },
  combat: {
    formula: combatFormula,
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
    odds: siteOdds,
    hollow,
    emptyRevealLimit: n(frontierRings.emptyRevealLimit),
    spireRevealLimit: n(rule.SPIRE_REVEAL_LIMIT),
    spireStep: `${n(100 / rule.SPIRE_REVEAL_LIMIT)}%`,
  },
  veilBoss: {
    firstPoints: n(frontierRings.veilBoss.firstPoints),
    lastPoints: n(frontierRings.veilBoss.lastPoints),
    troopsPerPoint: n(frontierRings.veilBoss.troopsPerPoint),
    firstRingCount: `${n(frontierRings.veilBoss.firstRingCountPercent)}%`,
  },
  surfacePay: {
    rings: RING_NAMES.map((name, ring) => ({
      where: `${sharedWords.layerNames[0]}, ${name}`,
      guard: surfacePays[ring]!,
    })),
    emptyTile: `${surfaceRings!.emptyTilePayPercent}%`,
    exampleTroops: n(EMPTY_TILE_EXAMPLE_TROOPS),
    exampleLabor: n((EMPTY_TILE_EXAMPLE_TROOPS * surfaceRings!.emptyTilePayPercent) / 100),
  },
  beastFamiliesCount: n(beastFamilies.length),
  beastFamilies,
  surfaceDark,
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
  armyLimitRefusal: sharedWords.revert.armyLimit,
  depths: frontierPreset.depths.map((_, index) => ({ name: sharedWords.layerNames[index] })),
  rings: {
    width: n(frontierRings.width),
    spread: ringSpread,
    layers: frontierRings.layers.map(({ guards, darkGrowthPercent }, layer) => ({
      name: sharedWords.layerNames[layer],
      guards: guards.map(n),
      darkGrowth: `+${darkGrowthPercent}%`,
    })),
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
  },
  names: {
    farm: buildingName(research.FARM, true),
    barracks: buildingName(research.BARRACKS, true),
    range: buildingName(research.RANGE, true),
    scoutsLodge: buildingName(research.SCOUTS_LODGE, true),
    workshop: buildingName(research.WORKSHOP, true),
    laborStore: buildingName(research.LABOR_STORE, true),
    wheatStore: buildingName(research.WHEAT_STORE, true),
    troopStore: buildingName(research.TROOP_STORE, true),
    deep: sharedWords.layerNames[3],
  },
  rangeOpens: castleLevelInline(buildingOpensAtLevel(research.RANGE)),
  scoutsLodgeOpens: castleLevelInline(buildingOpensAtLevel(research.SCOUTS_LODGE)),
  research: {
    fields: fieldsFigures,
    tools: researchFigures(research.TOOLS_RESEARCH),
    conscription: researchFigures(research.CONSCRIPTION_RESEARCH),
    doctrine: researchFigures(research.DOCTRINE_RESEARCH),
    doctrineStep: pct(researchPreset.doctrineStepBps),
    stamina: researchFigures(research.STAMINA_RESEARCH),
    rations: researchFigures(research.RATIONS_RESEARCH),
    homecoming: researchFigures(research.HOMECOMING_RESEARCH),
    homecomingStep: pct(researchPreset.homecomingStepBps),
    oathSlots: oathSlotResearch,
    lore: researchFigures(research.LORE_RESEARCH).levels,
    ladderLevels: n(PRICED_RESEARCH_LEVELS),
    ladderFactors: listAnd(
      Array.from({ length: PRICED_RESEARCH_LEVELS }, (_, index) =>
        n(1 + (index ** 2 * config.buildings.buildingFixedCostScalePercent) / 10_000),
      ),
    ),
    essenceLadder,
    leastDeployWheat: deployWheatAt(rationsRule.lastLevel!),
    outputStep: pct(frontierPreset.board.outputStepBps),
  },
  attributes: {
    archerDamageReduction: `${100 - rule.FRONTIER_ARCHER_DAMAGE_PERCENT}%`,
    scoutDamageReduction: `${100 - rule.FRONTIER_SCOUT_DAMAGE_PERCENT}%`,
  },
  quest: {
    count: n(dailyQuests.length),
    bonusExtra: `+${n(questPreset.bonusPercent - 100)}%`,
    realmBonusExtra: `+${n(questRules.REALM_BONUS_PERCENT - 100)}%`,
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
    upgradeDays: n(questRules.UPGRADE_DAYS_BEFORE + 1),
    list: dailyQuests.map((quest) => {
      const offset = quest.id * config.realmMaxLevel;
      return {
        name: quest.name,
        objective: questObjective(quest),
        targets: questPreset.baseCounts.slice(offset, offset + config.realmMaxLevel).map(n),
      };
    }),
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
    firstGuards: n((firstDeepGuards * frontierRings.deepShadow.deepGuardsPercent) / 100),
    guardSlots: n(rule.DEEP_GUARD_SLOTS),
    darkPoison: n(deepPreset.darkPoison),
    counts: deepSiteCounts,
    altars: n(deepStartAltars),
    innerArchives: n(deepSitesIn(deepPreset.sizes[1]![1]!, "foundation")),
    corePerTick: deepPayOf("core"),
    richCorePerTick: deepPayOf("richCore"),
    minePerTick: deepPayOf("mine"),
    richMinePerTick: deepPayOf("richMine"),
    payCenter: n(deepPreset.buildingPay.center),
    payRing: n(deepPreset.buildingPay.ring),
    altarThreshold: n(deepPreset.altarThreshold),
    sitesCount: n(deepFamilies.length),
    sites: deepFamilies.map(({ bow, ...site }) => ({ ...site, ...guardMark(bow) })),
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
    pools: {
      total: wholeLords(racePoolLords),
      glory: wholeLords(RACE_POOL_LORDS.glory),
      progress: wholeLords(RACE_POOL_LORDS.progress),
      winnersBonus: wholeLords(RACE_POOL_LORDS.winnersBonus),
    },
    triumphTable,
  },
  glory: {
    steps: listAnd(gloryPreset.byStep.map(n)),
    stepCount: n(gloryPreset.byStep.length),
    crownSteps: n(crownSteps.length),
    renownPerQuest: `${n(gloryPreset.questRenownPercent)}%`,
    renownMost: `${n(gloryPreset.questRenownPercent * gloryPreset.renownQuestLimit)}%`,
  },
  oaths: {
    count: n(oathRows.length),
    drawCount: n(CONTRACT.oathDrawCount),
    baseSlots: n(research.OATH_SLOTS_FIRST),
    extraSlots: n(oathSlotResearch.length),
    maxSlots: n(oathSlotsAt(oathSlotResearch.length)),
    rerollFragments: n(fragments.ITEM_PRICE_OATH_REROLL),
    rerollNote: `Spend a held Oath Reroll item or ${n(fragments.ITEM_PRICE_OATH_REROLL)} Fragments to reroll one offered Oath once per pick on the ${personalLayersAnd}.`,
    vitriolReduction: n(oaths.VITRIOL_TROOPS_PER_TICK),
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
    titansExampleMax: n(staminaExampleMax + oaths.TITANS_STAMINA),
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
    firstTier: sharedWords.tier[0],
    lastTier: sharedWords.tier[sharedWords.tier.length - 1],
    minutesPerTier: n(frontierPreset.relicSecondsPerRank / 60),
    maxMinutes: n((frontierPreset.relicSecondsPerRank * rule.ATTRIBUTE_CAP) / 60),
    rows: RELIC_KINDS.map((kind) => ({
      name: words.relic.kinds[kind],
      icon: relicMeaning(kind),
      common: relicEffect({ kind, rank: 1 }, oathEffectBase),
      legendary: relicEffect({ kind, rank: rule.ATTRIBUTE_CAP }, oathEffectBase),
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
    sealRule: `Lasts the whole season. Gives +${n(questPreset.bonusPercent - 100)}% daily quest labor and Essence and +${n(fragments.SEAL_DAILY_QUEST_FRAGMENTS)} Fragments per daily quest (${words.shop.sealPaysNext(SEAL_EARN_BACK_DAYS)}). Buy with Fragments or directly in dollars (card, Starknet wallet, or another wallet); you can also gift an Ancient Seal or redeem a code.`,
    sealPaysNext: words.shop.sealPaysNext(SEAL_EARN_BACK_DAYS),
    staminaRule: `Refills 100% of one army's bar. Each next Stamina Refill on that army today gives ${n(fragments.STAMINA_REFILL_DECAY_PERCENT)}% less, resetting each game day. Above the ${sharedWords.layerNames[3]} only.`,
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
        `${dollars(cents)} each for friends ${n(band * leaderBandFriends + 1)} to ${n((band + 1) * leaderBandFriends)}`,
    ).join(", "),
    leaderFragmentShare: `${n((leaderGiftCents(100) / (100 * FRAGMENT_CENTS)) * 100)}%`,
    leaderSealCodes: n(LEADER_SEAL_CODES),
    leaderCurrency: LEADER_PAYOUT_CURRENCY,
  },
};
