#!/usr/bin/env node
/**
 * Checks the built docs show each mode's own balance: on a page, a label must be followed by the value its mode's
 * generated config holds, and the relic page each relic's cost as the Blitz preset's relic rules set it. Blitz and
 * Frontier differ on these values, so a Blitz component that reads another mode's config (or a hard-coded number that
 * drifted) fails the build. The text export (llm.txt) must state the same numbers, with no expression left as code.
 * Run after `vocs build`: node scripts/check-rendered-balance.mjs <dist>
 */
import {
  ACTION_ANSWER_WINDOW_MS,
  BEST_VALUE_PACK,
  deepGateRadius,
  deepMapRadius,
  deepMapTileCount,
  deepSiteCount,
  ONCE_ONLY_SHOP_PACKS,
  TransactionNoAnswerError,
} from "@bibliothecadao/eternum/game-client";
import fg from "fast-glob";
import { remark } from "remark";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  sharedWords,
  ASPECT_REWARD,
  DEEP_BEASTS,
  FRAGMENT_CENTS,
  FRAGMENT_SPEND_COMMANDS,
  FRAGMENTS_A_DAY,
  FRIEND_FRAGMENTS,
  FRIEND_GLORY,
  FRONTIER_BUILDING_TYPES,
  RESOURCE_PRECISION,
  SEAL_PRICE_CENTS,
  TroopType,
  aspects,
  baneQuests,
  beastOf,
  buildingName,
  dailyQuests,
  deepSites,
  getProducedResource,
  orders,
  questObjective,
  rankName,
  resourceName,
  worldBanes,
  BuildingType,
} from "@bibliothecadao/types";

const here = fileURLToPath(new URL(".", import.meta.url));

/** Thousands with commas, as the pages write them. */
const n = (value) => value.toLocaleString("en-US");

/** A building's price as the realm page states it: every resource it takes, by the catalog's name. */
const buildingPrice = (config, id) =>
  config.buildings.simpleBuildingCost[id]
    .map(({ resource, amount }) => `${n(amount)} ${resourceName(resource, true)}`)
    .join(" + ");

/**
 * Frontier's numbers, from its generated config (stamina, tick, start, castle) and its native preset (days' depths,
 * guards, chests), as its four rules pages state them.
 */

export const frontierGuardPhrases = (preset) => {
  const range = (lower, upper) => `${n(lower)}–${n(upper)}`;
  return [
    "Layer Camps Rifts Herds Bands Ruins",
    ...preset.depths.map((depth, index) =>
      [
        sharedWords.layerNames[index],
        beastOf("camp", index).name,
        range(depth.siteGuardLower, depth.siteGuardUpper),
        beastOf("rift", index).name,
        range(depth.riftGuardLower, depth.riftGuardUpper),
        beastOf("herd", index).name,
        range(depth.beastWeakLower, depth.beastWeakUpper),
        beastOf("band", index).name,
        range(depth.beastStrongLower, depth.beastStrongUpper),
        beastOf("ruin", index).name,
      ].join(" "),
    ),
  ];
};

export const frontierPhrases = (
  config,
  preset,
  nativeRules,
  nativeFragments,
  nativeOaths,
  nativeRace,
  {
    aspectWords,
    appWords,
    buildGroups,
    chatWords,
    cosmeticsWords,
    desktopAppPlaces,
    desktopAppPlaceWords,
    fragmentsPageWords,
    relicWords,
    settingsWords,
    shopWords,
    walletWords,
    starknetWallets,
    relicKinds,
    commandBits,
    seasonDayUnitSeconds,
    nativeBane,
    nativeQuest,
    nativeResearch,
    contract,
    buildablePlotCount,
    buildingCopyCost,
    buildingCopyMultiplier,
    isOnePerRealm,
    oathAttackStamina,
    oathDeepLossPerTick,
    oathFuryRefund,
    oathSitePay,
    relicsPerLayer,
    previewRuinGuardBounds,
    depthRewardPercent,
    logisticsStamina,
    mainnetTokens,
    externalPayTokens,
    railPayTokens,
    layerswapSources,
    directRailTokensOf,
    oathEffectDescription,
    relicEffect,
    triumphHead,
    worldBaneHead,
  },
) => {
  const stamina = config.troop.stamina;
  const tick = config.tick.armiesTickIntervalInSeconds;
  const start = (id) => n(config.startingResources.find((r) => r.resource === id).amount);
  const limit = config.troop.limit;
  const armies = [limit.settlementArmies, limit.cityArmies, limit.kingdomArmies, limit.empireArmies];
  const caps = [
    limit.settlementDeploymentCap,
    limit.cityDeploymentCap,
    limit.kingdomDeploymentCap,
    limit.empireDeploymentCap,
  ];
  const finishHeight = nativeRace.STAGE_COUNT * preset.race.stageHeight;
  const aspectOrders = orders.filter((order) => order.aspect !== null);
  const aspectOrderCount = aspectOrders.length;
  const rateOf = (buildingId) =>
    n(Math.round(config.resources.productionByComplexRecipeOutputs[getProducedResource(buildingId)] * 3600));
  const castleLaborRate = (level) =>
    n(
      Math.round(
        config.resources.productionByComplexRecipeOutputs[23] *
          contract.castleLaborStep ** Math.max(level, nativeRules.CATCH_UP_LIMIT) *
          3600,
      ),
    );
  const catchUpLevel = `castle level ${nativeRules.CATCH_UP_LIMIT + 1} (${rankName(nativeRules.CATCH_UP_LIMIT)})`;
  const catchUpPay = `${n(preset.dailyQuest.labor * contract.questLevelStep ** nativeRules.CATCH_UP_LIMIT)} labor and ${n(preset.dailyQuest.essence * contract.questLevelStep ** nativeRules.CATCH_UP_LIMIT)} Essence`;
  const commandOn = (name) => (preset.commandMask & BigInt(commandBits[name])) !== 0n;
  const anySpendEnabled = FRAGMENT_SPEND_COMMANDS.some((name) => commandOn(name));
  const logisticsBonus = logisticsStamina(nativeRules.ATTRIBUTE_CAP);
  const listAnd = (items) =>
    items.length > 2
      ? `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`
      : items.length === 2
        ? `${items[0]} and ${items[1]}`
        : (items[0] ?? "");
  const listOr = (items) =>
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
  const settingsQualitiesOr = listOr(Object.values(settingsWords.qualities));
  const buildGroupsList = listAnd(Object.values(buildGroups));
  const desktopAppPlacesAnd = listAnd(desktopAppPlaces.map((place) => desktopAppPlaceWords[place]));
  const refillsADay =
    nativeFragments.STAMINA_REFILL_DAILY_LIMIT === 1
      ? "once"
      : `${n(nativeFragments.STAMINA_REFILL_DAILY_LIMIT)} times`;
  const staminaRule = `Fills an army's stamina bar, ${refillsADay} per army each game day, on the ${personalLayersAnd} (${n(nativeFragments.ITEM_PRICE_STAMINA_REFILL)} Fragments per Stamina Refill item; Fragments only). Does not work inside the ${sharedWords.layerNames[3]}.`;
  const fillRelicsRule = `Fills every empty non-active relic slot with a Tier I relic on the ${personalLayersAnd} (${n(nativeFragments.ITEM_PRICE_FILL_RELICS)} Fragments per Fill Relics item; Fragments only). Does not work inside the ${sharedWords.layerNames[3]}.`;
  const oathSlotPrices = preset.research
    .filter((step) => step.row === nativeResearch.ROW_KNIGHT_OATHS)
    .sort((a, b) => a.tier - b.tier)
    .map(
      (step, index) =>
        `Slot ${n(nativeResearch.OATH_SLOTS_BASE + index + 1)}: ${n(step.essenceCost)} Essence, ${n(step.laborCost)} labor`,
    )
    .join("; ");
  const allPayTokens = listOr(Object.values(mainnetTokens).map((token) => token.symbol));
  const layerswapNetworkNames = {
    BASE_MAINNET: "Base",
    ARBITRUM_MAINNET: "Arbitrum",
    OPTIMISM_MAINNET: "Optimism",
    POLYGON_MAINNET: "Polygon",
    ETHEREUM_MAINNET: "Ethereum",
    BSC_MAINNET: "BNB Chain",
    SOLANA_MAINNET: "Solana",
  };
  const layerswapRouteGroups = new Map();
  for (const source of layerswapSources) {
    const network = layerswapNetworkNames[source.network];
    if (!network) throw new Error(`Missing Layerswap network name for ${source.network}`);
    layerswapRouteGroups.set(source.token, [...(layerswapRouteGroups.get(source.token) ?? []), network]);
  }
  const layerswapRoutes = [...layerswapRouteGroups.entries()]
    .map(([token, networks]) => `${token} on ${listAnd(networks)}`)
    .join("; ");
  const directEvmTokens = listOr(
    directRailTokensOf(
      "evm",
      railPayTokens.evm.map((key) => externalPayTokens[key]),
      true,
    ).map((token) => token.symbol),
  );
  const starknetWalletsOr = listOr([...new Set(starknetWallets.map(({ name }) => name))]);
  const shopTabsAnd = listAnd(Object.values(shopWords.tabs));
  const onceOnlyOfferNames = ONCE_ONLY_SHOP_PACKS.map((packId) => shopWords.packs[packId]);
  const featuredOffersAnd = listAnd([...onceOnlyOfferNames, shopWords.pass, shopWords.packs[BEST_VALUE_PACK]]);
  const giftOffersAnd = listAnd([...onceOnlyOfferNames, shopWords.pass]);
  const rerollRule = `Spend a held Oath Reroll item or ${n(nativeFragments.ITEM_PRICE_OATH_REROLL)} Fragments to reroll one offered Oath once per pick on the ${personalLayersAnd}.`;
  const staminaPerMinute = `+${Number(((stamina.staminaGainPerTick * 60) / tick).toFixed(2))}/min`;
  const bit = (id) => 1 << (id - 1);
  const precision = BigInt(RESOURCE_PRECISION);
  const vitriolLoss = Number(
    oathDeepLossPerTick(bit(nativeOaths.VITRIOL), BigInt(preset.deep.lossPerTick) * precision) / precision,
  );
  const angerAttack = oathAttackStamina(bit(nativeOaths.ANGER), stamina.staminaAttackReq);
  const furyBase = oathFuryRefund(bit(nativeOaths.FURY), stamina.staminaAttackReq);
  const furyAnger = oathFuryRefund(bit(nativeOaths.FURY) | bit(nativeOaths.ANGER), angerAttack);
  const skillAfter = Math.floor(nativeOaths.SKILL_BELOW_STAMINA / 2);
  const pickBase = {
    attackStamina: stamina.staminaAttackReq,
    revealStamina: stamina.staminaExploreStaminaCost,
    maxStamina: stamina.staminaKnightMax,
    staminaPerSecond: stamina.staminaGainPerTick / tick,
    deepLossPerTick: preset.deep.lossPerTick,
  };
  const baneRules = {
    beast_percent: preset.banes.beastPercent,
    stamina_percent: preset.banes.staminaPercent,
    production_percent: preset.banes.productionPercent,
  };
  return [
    {
      page: "frontier",
      phrases: [
        (() => {
          const perHour = Math.round((stamina.staminaGainPerTick * 3600) / tick);
          const shortHours = Math.round((2 * seasonDayUnitSeconds(preset)) / 3600);
          const longHours = Math.round((6 * seasonDayUnitSeconds(preset)) / 3600);
          return `An ${n(shortHours)}-hour day gives an army ${n(stamina.staminaKnightMax + shortHours * perHour)} total stamina; a ${n(longHours)}-hour day gives ${n(stamina.staminaKnightMax + longHours * perHour)}.`;
        })(),
        `all ${FRONTIER_BUILDING_TYPES.length} buildings`,
        `the ${aspects.length} Aspects`,
        `${deepSites.length} site kinds`,
        `all ${aspectOrderCount} Oaths`,
        `all ${relicKinds.length} relic kinds`,
        `switch between ${allLayersAnd}`,
        `graphics quality (${settingsQualitiesOr})`,
        `If an order gets no answer within ${n(ACTION_ANSWER_WINDOW_MS / 1000)} seconds, the pending marker clears and a notice tells you on both desktop and phone ("${new TransactionNoAnswerError("").message}")`,
        `app top bar on desktop holds ${desktopAppPlacesAnd}, with ${chatWords.chat} docked at the bottom right. On a phone, ${cosmeticsWords.title} lives under ${appWords.you} → ${cosmeticsWords.title}.`,
      ],
    },
    {
      page: "frontier/armies",
      phrases: [
        `${sharedWords.frontierTroopNames[TroopType.Knight].other} ${buildingName(nativeResearch.BARRACKS, true)} ${sharedWords.combatClass.blade}`,
        `takes ${100 - nativeRules.FRONTIER_KNIGHT_GUARD_DAMAGE_PERCENT}% less damage while guarding`,
        `${sharedWords.frontierTroopNames[TroopType.Archer].other} ${buildingName(nativeResearch.RANGE, true)} (castle level ${nativeResearch.RANGE_LEVEL + 1} (${rankName(nativeResearch.RANGE_LEVEL)})) ${sharedWords.combatClass.bow}`,
        `Deals ${100 - nativeRules.FRONTIER_ARCHER_DAMAGE_PERCENT}% less damage than ${sharedWords.frontierTroopNames[TroopType.Knight].other}.`,
        `${sharedWords.frontierTroopNames[TroopType.Paladin].other} ${buildingName(nativeResearch.SCOUTS_LODGE, true)} (castle level ${nativeResearch.SCOUTS_LODGE_LEVEL + 1} (${rankName(nativeResearch.SCOUTS_LODGE_LEVEL)})) ${sharedWords.combatClass.blade}`,
        `Deals ${100 - nativeRules.FRONTIER_SCOUT_DAMAGE_PERCENT}% less damage than ${sharedWords.frontierTroopNames[TroopType.Knight].other}.`,
        `An army holds ${n(stamina.staminaKnightMax)} stamina and recovers ${stamina.staminaGainPerTick} every ${tick / 60} minutes (${staminaPerMinute}), so an empty bar fills in ${((stamina.staminaKnightMax / stamina.staminaGainPerTick) * tick) / 3600} hours.`,
        `Revealing a tile costs ${stamina.staminaExploreStaminaCost} for ${sharedWords.frontierTroopNames[TroopType.Knight].other} and ${sharedWords.frontierTroopNames[TroopType.Archer].other}, and ${nativeRules.SCOUT_EXPLORE_STAMINA} for ${sharedWords.frontierTroopNames[TroopType.Paladin].other}. A step on an explored tile costs ${stamina.staminaTravelStaminaCost}, and an attack needs ${stamina.staminaAttackReq}.`,
        `adding +${n(logisticsBonus)} bonus stamina at rank V for ${n(stamina.staminaKnightMax + logisticsBonus)} max stamina total.`,
        `The Titans Oath adds a flat +${n(nativeOaths.TITANS_STAMINA)} on top of Logistics (${n(stamina.staminaKnightMax + nativeOaths.TITANS_STAMINA)} max stamina at Logistics 0 up to ${n(stamina.staminaKnightMax + logisticsBonus + nativeOaths.TITANS_STAMINA)} at Logistics V`,
        `A slot's first army of the day starts with a full bar (${n(stamina.staminaKnightMax)} stamina, plus your Logistics bonus).`,
        `Two adjacent armies of the same troop kind can merge, moving troops only.`,
        `beside any camp your realm cleared today (supply post) on the ${personalLayersOr}`,
        `refills ${n(nativeRules.WELL_REFILL_PERCENT)}% of its maximum: ${n(Math.round((stamina.staminaKnightMax * nativeRules.WELL_REFILL_PERCENT) / 100))} on a ${n(stamina.staminaKnightMax)} bar,`,
        staminaRule,
      ],
    },
    {
      page: "frontier/combat",
      phrases: [
        `Each attack costs ${stamina.staminaAttackReq} stamina (${angerAttack} with the Anger Oath). Extra stamina above ${stamina.staminaAttackReq} adds no damage; defenders need ${stamina.staminaDefenseReq} stamina and take no low-stamina penalty.`,
        `round(${n(Number(BigInt(config.troop.damage.damageScalingFactor) / 2n ** 64n))} × troops ÷ (both sides' troops)^${(contract.combatBetaTenths / 10).toFixed(1)})`,
        `${sharedWords.frontierTroopNames[TroopType.Archer].other} deal ${100 - nativeRules.FRONTIER_ARCHER_DAMAGE_PERCENT}% less damage and ${sharedWords.frontierTroopNames[TroopType.Paladin].other} deal ${100 - nativeRules.FRONTIER_SCOUT_DAMAGE_PERCENT}% less damage than ${sharedWords.frontierTroopNames[TroopType.Knight].other}.`,
        `${sharedWords.frontierTroopNames[TroopType.Knight].other} holding a Deep site slot take ${100 - nativeRules.FRONTIER_KNIGHT_GUARD_DAMAGE_PERCENT}% less damage.`,
        deepSites
          .filter((site) => !preset.deep.beasts[site.key].bow)
          .map((site) => DEEP_BEASTS[site.key].name)
          .join(", "),
        deepSites
          .filter((site) => preset.deep.beasts[site.key].bow)
          .map((site) => DEEP_BEASTS[site.key].name)
          .join(", "),
      ],
    },
    {
      page: "frontier/expedition",
      phrases: (() => {
        const campBps = preset.depths[0].campLaborBps;
        if (preset.depths.some((depth) => depth.campLaborBps !== campBps)) {
          throw new Error("Camp Labor ratio differs across layers; update expedition balance check");
        }
        const riftBps = preset.depths[0].riftEssenceBps;
        if (preset.depths.some((depth) => depth.riftEssenceBps !== riftBps)) {
          throw new Error("Rift Essence ratio differs across layers; update expedition balance check");
        }
        return [
          ...preset.depths.map(
            (depth, index) => `${sharedWords.layerNames[index]} ${depth.revealPercent}% ${n(depth.revealCap)}`,
          ),
          `${n(contract.herdGuardMultiplier)}x its starting guard on the ${sharedWords.layerNames[0]}`,
          `${n(campBps / 100)}% of its starting guard on the ${sharedWords.layerNames[0]}, ${n(depthRewardPercent(1))}% of that in the ${sharedWords.layerNames[1]}, ${n(depthRewardPercent(2))}% in the ${sharedWords.layerNames[2]}`,
          `${n(riftBps / 100)}% of its starting guard on the ${sharedWords.layerNames[0]}`,
          `Each personal layer has a fixed map edge around your realm: armies are not offered moves or reveals past that edge, and an order past it is refused ("${sharedWords.revert.mapEdge}").`,
          `Appears on the tile until any adjacent army presses Use, opening a pick of ${n(contract.oathDrawCount)} Oaths and removing the Shrine.`,
          `Each ruin holds either a relic or a Fragment cache, never both.`,
          `${nativeFragments.SURFACE_CACHE_PERCENT}% on the ${sharedWords.layerNames[0]}`,
        ];
      })(),
    },
    {
      page: "frontier/beasts",
      phrases: [
        `Labor (${n(preset.depths[0].campLaborBps / 100)}% starting guard) + supply post`,
        ...frontierGuardPhrases(preset),
        ...[0, 1, 2].map((depth) => {
          const low = previewRuinGuardBounds(depth + 1, depth);
          const high = previewRuinGuardBounds(depth + relicsPerLayer, depth);
          return `${beastOf("ruin", depth).name} (${n(low[0])}–${n(low[1])} to ${n(high[0])}–${n(high[1])})`;
        }),
      ],
    },
    {
      page: "frontier/realm",
      phrases: [
        `A new realm starts with ${start(26)} ${sharedWords.frontierTroopNames[TroopType.Knight].other} waiting at home (no army is deployed yet), ${start(35)} wheat, and ${start(23)} labor.`,
        `receive ${catchUpPay} at every castle level up to ${catchUpLevel}.`,
        `boosts quest labor and Essence by +${n(nativeQuest.REALM_BONUS_PERCENT - 100)}%; a home settled on a Wonder Realm NFT, the Ancient Seal, or an active Welcome Pack boosts both by +${n(preset.dailyQuest.bonusPercent - 100)}% (the highest applies).`,
        ...armies.map(
          (count, index) =>
            `Level ${index + 1} (${rankName(index)}) ${n(buildablePlotCount(index))} ${n(count)} ${n(caps[index])} ${castleLaborRate(index)} ${n(preset.board.resourceStoreCaps[Math.max(index, nativeRules.CATCH_UP_LIMIT)])} ${n(preset.board.laborStoreCaps[Math.max(index, nativeRules.CATCH_UP_LIMIT)])}`,
        ),
        `Price per troop kind: ${oathSlotPrices}.`,
      ],
    },
    {
      page: "frontier/buildings",
      phrases: [
        `Buildings are sorted by group: ${buildGroupsList}.`,
        `Your castle makes ${castleLaborRate(0)} labor per hour at every level up to ${catchUpLevel}.`,
        ...FRONTIER_BUILDING_TYPES.map((id) => buildingName(id, true)),
        [1, 2, 3, 4, 5, 6]
          .map(
            (copy) =>
              `${Number(buildingCopyMultiplier(copy - 1, config.buildings.buildingFixedCostScalePercent).toFixed(2))}x`,
          )
          .join(", "),
        ...[
          ...new Map(
            FRONTIER_BUILDING_TYPES.filter((id) => !isOnePerRealm(id)).reduce((groups, id) => {
              const base = config.buildings.simpleBuildingCost[id][0].amount;
              return groups.set(base, [...(groups.get(base) ?? []), buildingName(id, true)]);
            }, new Map()),
          ).entries(),
        ].map(
          ([base, names]) =>
            `${names.join(", ")} ${[1, 2, 3, 4, 5, 6]
              .map((copy) =>
                n(Math.floor(buildingCopyCost(base, copy - 1, config.buildings.buildingFixedCostScalePercent))),
              )
              .join(" ")}`,
        ),
        `Farm Wheat (${rateOf(BuildingType.ResourceWheat)}/h) Level 1 (${rankName(0)}) ${buildingPrice(config, BuildingType.ResourceWheat)}`,
        `${buildingName(BuildingType.ResourceKnightT1, true)} ${sharedWords.frontierTroopNames[TroopType.Knight].other} (${rateOf(BuildingType.ResourceKnightT1)}/h) Level 1 (${rankName(0)}) ${buildingPrice(config, BuildingType.ResourceKnightT1)}`,
        `${buildingName(BuildingType.ResourceArcherT1, true)} ${sharedWords.frontierTroopNames[TroopType.Archer].other} (${rateOf(BuildingType.ResourceArcherT1)}/h) Level 2 (${rankName(1)}) ${buildingPrice(config, BuildingType.ResourceArcherT1)}`,
        `${buildingName(BuildingType.ScoutsLodge, true)} ${sharedWords.frontierTroopNames[TroopType.Paladin].other} (${rateOf(BuildingType.ScoutsLodge)}/h) Level 2 (${rankName(1)}) ${buildingPrice(config, BuildingType.ScoutsLodge)}`,
        `Supply yard Max stamina (Logistics) Level 3 (${rankName(2)}) ${buildingPrice(config, BuildingType.SupplyYard)}`,
      ],
    },
    {
      page: "frontier/aspects",
      phrases: [
        `The ${aspects.length} Aspects and their ${aspectOrderCount} Orders`,
        ...aspects.map((aspect) => aspect.name),
        ...aspectOrders.map((order) => order.orderName),
        `${n(finishHeight)} height wins the season immediately.`,
        `${n(ASPECT_REWARD.lordsPerHeight)} LORDS per height point reached`,
        `+${n(ASPECT_REWARD.finishBonus)} LORDS`,
        `at least ${n(ASPECT_REWARD.gloryToShare)} Glory`,
        `Essence cores, Ethereal mines, and beaten troops give no Glory.`,
      ],
    },
    {
      page: "frontier/deep",
      phrases: [
        "The Deep is a shared hexagon",
        "Your army arrives at your Aspect's gate for the day.",
        ...Array.from({ length: preset.deep.growth.length + 1 }, (_, index) => {
          const size = index + 1;
          const geometry = {
            ring_spacing: preset.deep.ringSpacing,
            growth: preset.deep.growth,
            edge_rings: preset.deep.edgeRings,
          };
          return `${size} ${index === 0 ? "Start" : n(preset.deep.growth[index - 1])} ${n(deepSiteCount(size))} ${n(deepGateRadius(geometry, size))} ${n(deepMapRadius(geometry, size))} ${n(deepMapTileCount(geometry, size))}`;
        }),
        `The ${deepSites.length} site kinds and their beasts`,
        `Clearing the last defender claims the site for your player. Your army stays beside the site`,
        ...deepSites.map((site) => site.name),
        `a claimed Deep site has ${n(nativeRules.DEEP_GUARD_SLOTS)} guard slots.`,
        "Any player of the owner's Aspect can garrison any Deep site, guarded or not.",
        `including an Essence core's ${n(preset.deep.corePerTick)} Essence and an Ethereal mine's ${n(preset.deep.minePerTick)} labor — is one pool for the whole site, split among its surviving guards by troop count.`,
        `the Heart pays ${n(preset.deep.buildingPay.center)} hyperstructure height and Glory per tick. A ring Archive pays ${n(preset.deep.buildingPay.ring)}.`,
        `armies and garrison slots lose ${n(preset.deep.lossPerTick)} troops each, or ${n(vitriolLoss)} with Vitriol`,
        `${n(preset.deep.corePerTick)} Essence per tick (no Glory)`,
        `${n(preset.deep.minePerTick)} labor per tick (no Glory)`,
        `reaches ${n(preset.deep.altarThreshold)}`,
        ...deepSites.map((site) => `${DEEP_BEASTS[site.key].name} (${n(preset.deep.beasts[site.key].count)})`),
      ],
    },
    {
      page: "frontier/oaths",
      phrases: [
        `to open a pick of ${n(contract.oathDrawCount)} Oaths and remove the shrine.`,
        `award a pick of ${n(contract.oathDrawCount)} Oaths to the army that lands the last hit.`,
        `All ${aspectOrderCount} Oaths`,
        ...aspectOrders.map(
          (order) =>
            `${order.orderName} ${aspects.find((a) => a.id === order.aspect).name} ${oathEffectDescription(order.orderId, pickBase)}.`,
        ),
        `refunds ${n(nativeOaths.FURY_REFUND_PERCENT)}% of the winning attack's cost only — ${n(furyBase)} stamina on a normal attack, or ${n(furyAnger)} stamina with Anger.`,
        `An army attacking from ${n(stamina.staminaAttackReq + skillAfter)} stamina drops to ${n(skillAfter)} (below ${n(nativeOaths.SKILL_BELOW_STAMINA)}), gains Skill's +${n(nativeOaths.SKILL_DAMAGE_PERCENT)}% damage, and if that attack clears the target, Fury refunds ${n(furyBase)} stamina so the army ends on ${n(skillAfter + furyBase)}.`,
        `so an army with Titans holds ${n(stamina.staminaKnightMax + nativeOaths.TITANS_STAMINA)} max stamina at Logistics 0 up to ${n(stamina.staminaKnightMax + logisticsBonus + nativeOaths.TITANS_STAMINA)} at Logistics V`,
        `discarding skips the offered Oaths with no reward.`,
        rerollRule,
        `Strong Oath pairs`,
        `Vitriol cuts poison by ${n(nativeOaths.VITRIOL_TROOPS_PER_TICK)} troops per tick in the field and in a guard slot`,
        (() => {
          const net = (mask) => {
            const cost = oathAttackStamina(mask, stamina.staminaAttackReq);
            return cost - oathFuryRefund(mask, cost);
          };
          const anger = orders.find((o) => o.orderId === nativeOaths.ANGER).orderName;
          const fury = orders.find((o) => o.orderId === nativeOaths.FURY).orderName;
          return `Stamina spent across 7 won attacks ${n(7 * net(0))} stamina ${anger}: ${n(7 * net(bit(nativeOaths.ANGER)))} stamina ${fury}: ${n(7 * net(bit(nativeOaths.FURY)))} stamina ${n(7 * net(bit(nativeOaths.ANGER) | bit(nativeOaths.FURY)))} stamina`;
        })(),
        (() => {
          const rage = orders.find((o) => o.orderId === nativeOaths.RAGE).orderName;
          const perfection = orders.find((o) => o.orderId === nativeOaths.PERFECTION).orderName;
          const both = (
            Number(oathSitePay(bit(nativeOaths.RAGE) | bit(nativeOaths.PERFECTION), 1000n, true)) / 10
          ).toFixed(1);
          return `${rage}: ${n(Number(oathSitePay(bit(nativeOaths.RAGE), 1000n, true)) / 10)}% ${perfection}: ${n(Number(oathSitePay(bit(nativeOaths.PERFECTION), 1000n, true)) / 10)}% ${both}%`;
        })(),
      ],
    },
    {
      page: "frontier/relics",
      phrases: [
        `Relics come in ${sharedWords.tier.length} tiers`,
        `All ${relicKinds.length} relic kinds`,
        `These are the only ${relicKinds.length} relic kinds in Season 1. No relic or Oath reveals more than 1 tile at a time.`,
        ...relicKinds.map(
          (kind) =>
            `${relicWords.kinds[kind]} ${relicEffect({ kind, rank: 1 }, pickBase)} ${relicEffect({ kind, rank: nativeRules.ATTRIBUTE_CAP }, pickBase)}`,
        ),
        ...preset.depths.map((depth, index) => {
          const odds = Object.entries(depth.chest)
            .filter(([, bps]) => bps > 0)
            .map(([key, bps]) => {
              const name = sharedWords.tier.find((word) => word.toLowerCase() === key);
              if (!name) throw new Error(`Missing sharedWords.tier entry for chest tier "${key}"`);
              return `${name} (${n(bps / 100)}%)`;
            })
            .join(", ");
          return `${sharedWords.layerNames[index]}: ${odds}`;
        }),
      ],
    },
    {
      page: "frontier/quests",
      phrases: [
        `Each of the ${dailyQuests.length} daily quests comes once every ${dailyQuests.length} days`,
        ...dailyQuests.map((quest) => `${quest.name} ${questObjective(quest)}`),
        `up to ${n(config.realmMaxLevel)}x at castle level ${n(config.realmMaxLevel)} (${rankName(config.realmMaxLevel - 1)})`,
        `Every castle level up to ${catchUpLevel} collects ${catchUpPay}; the target stays your own level's.`,
        `boosts daily quest labor and Essence by +${n(nativeQuest.REALM_BONUS_PERCENT - 100)}%. A home settled on a Wonder Realm NFT, an Ancient Seal, or an active Welcome Pack`,
        `boosts both by +${n(preset.dailyQuest.bonusPercent - 100)}%. They do not stack: the highest applies.`,
        `+${n(nativeFragments.SEAL_DAILY_QUEST_FRAGMENTS)} Fragments`,
        shopWords.sealPaysNext(Math.ceil(nativeFragments.SEAL_FRAGMENTS / nativeFragments.SEAL_DAILY_QUEST_FRAGMENTS)),
        `+${n(nativeFragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS)} Fragments per daily quest for ${n(Math.round(nativeFragments.WELCOME_PACK_BOOST_SECONDS / 86_400))} days`,
      ],
    },
    {
      page: "frontier/banes",
      phrases: [
        `The first ${n(preset.banes.quietDays)} game days never have a World Bane. From day ${n(preset.banes.quietDays + 1)} onward`,
        `adds +${n(preset.banes.chanceStep)}% to the chance of one on the next day.`,
        `${worldBaneHead(nativeBane.ASH_FALL, baneRules).name} applies to all realm building production (wheat, labor, and troop training).`,
        `Once ${n(preset.banes.quorumPercent)}% of your Aspect's members who deployed at least one army on the previous game day finish theirs, the World Bane ends for your Aspect`,
        `Archive guards still earn their full Glory (${n(preset.deep.buildingPay.center)} at the Heart or ${n(preset.deep.buildingPay.ring)} in a ring per tick, split by troop count) during a Team Bane.`,
        `World Banes stop for the rest of the season.`,
        ...worldBanes.map((entry) => {
          const head = worldBaneHead(entry.id, baneRules);
          const q = baneQuests.find((item) => item.id === entry.quest);
          const offset = (entry.quest - nativeQuest.STAND) * config.realmMaxLevel;
          const targets = preset.banes.questCounts
            .slice(offset, offset + config.realmMaxLevel)
            .map(n)
            .join(" / ");
          return `${head.name} ${head.rule}. ${q.name}: ${questObjective(q)} ${targets}`;
        }),
        ...Object.entries(aspectWords.triumph).map(([stageKey]) => {
          const stage = Number(stageKey);
          const percent = {
            [nativeRace.CLEAR_MIST_STAGE]: preset.race.clearMistPercent,
            [nativeRace.SECOND_WIND_STAGE]: preset.race.secondWindPercent,
            [nativeRace.PALE_MOON_STAGE]: preset.race.paleMoonPercent,
            [nativeRace.SPOILS_STAGE]: preset.race.spoilsPercent,
          }[stage];
          if (percent === undefined) throw new Error(`Missing Triumph check for stage ${stageKey}`);
          const head = triumphHead(stage, percent);
          return `${head.name} ${head.rule}.`;
        }),
      ],
    },
    {
      page: "frontier/shop-and-referrals",
      phrases: [
        anySpendEnabled ? `Spending Fragments is on.` : `Spending Fragments is turned off.`,
        `three tabs (${shopTabsAnd}; any empty tab is hidden)`,
        `${shopWords.tabs.featured}: offers you can still get for yourself (${featuredOffersAnd}).`,
        `${shopWords.tabs.gifts}: offers you already own that you can buy as gift codes (${giftOffersAnd})`,
        `Fragment bundles cost $${(FRAGMENT_CENTS / 100).toFixed(2)} per Fragment, up to ${n(FRAGMENTS_A_DAY)} Fragments per day`,
        `${fragmentsPageWords.methods.stripe}: ${fragmentsPageWords.stripeHeading}.`,
        `${fragmentsPageWords.methods.starknet}: lists your ${walletWords.realmsWallet} first`,
        `(${starknetWalletsOr}). Accepts ${allPayTokens}.`,
        `${fragmentsPageWords.methods.wallet} (${fragmentsPageWords.methodNotes.wallet}):`,
        `Through Layerswap, it accepts ${layerswapRoutes} (plus ${directEvmTokens} on Ethereum).`,
        `${n(nativeFragments.SEAL_FRAGMENTS)} Fragments / $${(SEAL_PRICE_CENTS / 100).toFixed(2)}`,
        `Lasts the whole season. Gives +${n(preset.dailyQuest.bonusPercent - 100)}% daily quest labor and Essence, +${n(nativeFragments.SEAL_DAILY_QUEST_FRAGMENTS)} Fragments per daily quest`,
        `Realm NFT (your home settled on it) +${n(nativeQuest.REALM_BONUS_PERCENT - 100)}%`,
        `Wonder Realm NFT (your home settled on it) +${n(preset.dailyQuest.bonusPercent - 100)}%`,
        shopWords.sealPaysNext(Math.ceil(nativeFragments.SEAL_FRAGMENTS / nativeFragments.SEAL_DAILY_QUEST_FRAGMENTS)),
        shopWords.giftPass,
        staminaRule,
        rerollRule,
        fillRelicsRule,
        `Welcome Pack $${(nativeFragments.PACK_PRICE_WELCOME / 100).toFixed(2)}`,
        `Once per account. Grants ${n(nativeFragments.WELCOME_PACK_FRAGMENTS)} Fragments, ${n(nativeFragments.WELCOME_PACK_REFILLS)}× Stamina Refill, ${n(nativeFragments.WELCOME_PACK_REROLLS)}× Oath Reroll, ${n(Math.round(nativeFragments.WELCOME_PACK_BOOST_SECONDS / 86_400))} days of +${n(preset.dailyQuest.bonusPercent - 100)}% daily quest labor and Essence (does not stack with the Ancient Seal or a Realm NFT; the highest applies), and +${n(nativeFragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS)} Fragments per daily quest`,
        `Expedition Pack $${(nativeFragments.PACK_PRICE_EXPEDITION / 100).toFixed(2)}`,
        `${n(nativeFragments.EXPEDITION_PACK_REFILLS)}× Stamina Refill, ${n(nativeFragments.EXPEDITION_PACK_REROLLS)}× Oath Reroll, and ${n(nativeFragments.EXPEDITION_PACK_FILL_RELICS)}× Fill Relics.`,
        `${n(nativeFragments.REFILL_PACK_QTY)}× Stamina Refills $${(nativeFragments.PACK_PRICE_REFILLS_10 / 100).toFixed(2)}`,
        `${n(nativeFragments.REROLL_PACK_QTY)}× Oath Rerolls $${(nativeFragments.PACK_PRICE_REROLLS_10 / 100).toFixed(2)}`,
        `${n(nativeFragments.FILL_RELICS_PACK_QTY)}× Fill Relics $${(nativeFragments.PACK_PRICE_FILL_RELICS_10 / 100).toFixed(2)}`,
        `Nothing sold adds Glory:`,
        `reaches ${n(FRIEND_GLORY)} Glory in the Deep pays you ${n(FRIEND_FRAGMENTS)} Fragments, once per friend, with no cap per season.`,
      ],
    },
    {
      page: "account/lords",
      phrases: [
        `When paying from a Starknet wallet, the Shop accepts ${allPayTokens} for Fragments, packs, and the Ancient Seal (card and other wallets are also supported).`,
      ],
    },
  ];
};

export const payoutWalletPhrases = (changeHoldSeconds, claimWindowSeconds, starknetWallets) => {
  const walletNames = [...new Set(starknetWallets.map(({ name }) => name))];
  const wallets =
    walletNames.length > 2
      ? `${walletNames.slice(0, -1).join(", ")}, or ${walletNames.at(-1)}`
      : walletNames.join(" or ");
  return [
    {
      page: "account/payout-wallet",
      phrases: [
        `Tap I have a wallet to connect ${wallets} (Ready was formerly Argent).`,
        `A wallet is paid once it has been linked for ${changeHoldSeconds / 3600} hours, your first wallet too.`,
        `the first Frontier payout to the new wallet also waits ${changeHoldSeconds / 3600} hours from when it is requested`,
      ],
    },
    {
      page: "account/lords",
      phrases: [`link one within ${claimWindowSeconds / 86400} days after the results are posted`],
    },
  ];
};

/** The phrases every rules page that states a stamina, guard, chest or points number must show. */
export const publicDataPhrases = (release, heraldLimits, dashboardOrigins, publicData) => {
  const aspectMapLiteral = `{ ${aspects.map((aspect) => `${aspect.id}: "${aspect.name}"`).join(", ")} }`;
  const routeChecks = publicData.routes.map((route) =>
    route.base === "herald"
      ? `${route.method} ${release.public_herald_url}${route.path}`
      : `${route.method} ${release.public_rpc_url}`,
  );
  return [
    {
      page: "data/dashboard",
      phrases: [
        dashboardOrigins.heraldUrl,
        dashboardOrigins.rpcUrl,
        dashboardOrigins.identityOrigin,
        `Player actions count confirmed transactions that recorded a timed story or battle once each.`,
      ],
    },
    {
      page: "data/get-the-data",
      phrases: [
        `Copy-paste agent prompt`,
        `Herald base URL is ${release.public_herald_url}`,
        `Shard Starknet JSON-RPC URL is ${release.public_rpc_url}`,
        `Read-only only: never send write calls, transactions, or mutations.`,
        `Show the top Glory earners per Aspect this season.`,
        publicData.leaderboardRule,
        publicData.snapshotModelsList,
        ...publicData.rateEtiquette,
        ...routeChecks,
        ...publicData.routes.map((route) => `${route.method} ${route.path}`),
        `curl -sS ${release.public_herald_url}/games`,
        `curl -sS -X POST ${release.public_rpc_url}`,
        `const ASPECTS = ${aspectMapLiteral};`,
        `Page size limit defaults to ${heraldLimits.ROSTER_PAGE_DEFAULT} and accepts 1 to ${heraldLimits.ROSTER_PAGE_LIMIT}.`,
        `Page size limit defaults to ${heraldLimits.HISTORY_PAGE_DEFAULT} and accepts 1 to ${heraldLimits.HISTORY_PAGE_LIMIT}.`,
        `limit=${heraldLimits.ROSTER_PAGE_LIMIT}&offset=`,
        `story=RealmCreatedStory&limit=${heraldLimits.HISTORY_PAGE_LIMIT}`,
        "&before=${page.next_cursor}",
        ...aspects.map((aspect) => `${aspect.id} ${aspect.name}`),
      ],
    },
  ];
};

export const expectedPhrases = (
  frontier,
  frontierPreset,
  nativeRules,
  nativeFragments,
  nativeOaths,
  nativeRace,
  extra,
) => [...frontierPhrases(frontier, frontierPreset, nativeRules, nativeFragments, nativeOaths, nativeRace, extra)];

export const expectedPageIcons = ({
  aspectMeaning,
  buildingMeaning,
  frontierPreset,
  iconUrl,
  relicKinds,
  relicMeaning,
  worldBaneHead,
}) => {
  const baneRules = {
    beast_percent: frontierPreset.banes.beastPercent,
    stamina_percent: frontierPreset.banes.staminaPercent,
    production_percent: frontierPreset.banes.productionPercent,
  };
  return [
    {
      page: "frontier/buildings",
      icons: FRONTIER_BUILDING_TYPES.map((id) => iconUrl(buildingMeaning(id, true), 128)),
    },
    {
      page: "frontier/relics",
      icons: relicKinds.map((kind) => iconUrl(relicMeaning(kind), 128)),
    },
    {
      page: "frontier/banes",
      icons: worldBanes.map((entry) => iconUrl(worldBaneHead(entry.id, baneRules).icon, 128)),
    },
    {
      page: "data/dashboard",
      icons: aspects.map((aspect) => iconUrl(aspectMeaning(aspect.id), 128)),
    },
  ];
};

export const missingIcons = (dist, pages) =>
  pages.flatMap(({ page, icons }) => {
    const html = readFileSync(join(dist, page, "index.html"), "utf8");
    return icons.filter((src) => !html.includes(`src="${src}"`)).map((src) => ({ page, run: [`missing icon ${src}`] }));
  });

/**
 * The relic table, the Blitz preset's relic rules, Frontier's native preset, the text export's path, Blitz's ledger and
 * chest presets, and the co-signer's payout-wallet hold, read from their TypeScript sources through Vite.
 */
export const loadBalanceSources = async () => {
  const { createServer } = await import("vite");
  const server = await createServer({ configFile: false, logLevel: "silent", appType: "custom" });
  try {
    const { nativePresetForId, nativePresetIdFor } = await server.ssrLoadModule(
      join(here, "../../../config/source/native.ts"),
    );
    const frontierPreset = nativePresetForId(nativePresetIdFor("frontier"));
    const { frontierPreset: historicalFrontierPreset } = await server.ssrLoadModule(
      join(here, "../../../config/source/frontier/native.ts"),
    );
    const { loadNativePresetConfiguration } = await server.ssrLoadModule(
      join(here, "../../../config/deployer/clean/registrar/native-preset.ts"),
    );
    const frontierConfig = loadNativePresetConfiguration("madara.frontier", frontierPreset.id);
    const {
      nativeBaneConstants: nativeBane,
      nativeFragmentConstants: nativeFragments,
      nativeOathConstants: nativeOaths,
      nativeQuestConstants: nativeQuest,
      nativeRaceConstants: nativeRace,
      nativeResearchConstants: nativeResearch,
      nativeRuleConstants: nativeRules,
    } = await server.ssrLoadModule(join(here, "../../../contracts/l3/world-native/schema/balance.gen.ts"));
    const { PAYOUT_WALLET_CHANGE_SECONDS } = await server.ssrLoadModule(
      join(here, "../../../packages/value-ledger/src/payout-wallet.ts"),
    );
    const { RACE_CLAIM_WINDOW_SECONDS } = await server.ssrLoadModule(
      join(here, "../../../packages/value-ledger/src/codecs.ts"),
    );
    const { nativeCommandBits: commandBits } = await server.ssrLoadModule(
      join(here, "../../../contracts/l3/world-native/schema/commands.gen.ts"),
    );
    const { RELICS_PER_LAYER: relicsPerLayer, previewRuinGuardBounds } = await server.ssrLoadModule(
      join(here, "../../../contracts/l3/world-native/schema/site-previews.gen.ts"),
    );
    const {
      words: {
        aspectPage: aspectWords,
        buildGroups,
        chat: chatWords,
        cosmetics: cosmeticsWords,
        desktopAppPlace: desktopAppPlaceWords,
        fragmentsPage: fragmentsPageWords,
        relic: relicWords,
        settings: settingsWords,
        shop: shopWords,
        wallet: walletWords,
        app: appWords,
      },
      DESKTOP_APP_PLACES: desktopAppPlaces,
    } = await server.ssrLoadModule(join(here, "../../game/src/ui/design-system/kit/words.ts"));
    const { STARKNET_WALLETS: starknetWallets } = await server.ssrLoadModule(
      join(here, "../../game/src/ui/modules/identity/starknet-wallets.ts"),
    );
    const { aspectMeaning, iconUrl } = await server.ssrLoadModule(
      join(here, "../../game/src/ui/design-system/icon-meaning.ts"),
    );
    const {
      buildingMeaning,
      RELIC_KINDS: relicKinds,
      relicMeaning,
    } = await server.ssrLoadModule(join(here, "../../game/src/ui/design-system/domain-icon-meaning.ts"));
    const { seasonDayUnitSeconds } = await server.ssrLoadModule(
      join(here, "../../../config/source/common/season-clock.ts"),
    );
    const { depthRewardPercent } = await server.ssrLoadModule(join(here, "../docs/utils/contract-constants.ts"));
    const { CONTRACT: contract } = await server.ssrLoadModule(
      join(here, "../../../packages/types/src/constants/contract-constants.ts"),
    );
    const { buildablePlotCount } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/utils/castle-reach.ts"),
    );
    const { buildingCopyCost, buildingCopyMultiplier } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/utils/building-cost-mode.ts"),
    );
    const { isOnePerRealm } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/utils/realm-research.ts"),
    );
    const { oathAttackStamina, oathDeepLossPerTick, oathFuryRefund, oathSitePay } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/utils/oaths.ts"),
    );
    const { logisticsStamina } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/utils/attribute-tiers.ts"),
    );
    const {
      EXTERNAL_PAY_TOKENS: externalPayTokens,
      MAINNET_TOKENS: mainnetTokens,
      RAIL_PAY_TOKENS: railPayTokens,
    } = await server.ssrLoadModule(join(here, "../../../packages/chain/src/tokens.ts"));
    const { LAYERSWAP_SOURCES: layerswapSources, directRailTokensOf } = await server.ssrLoadModule(
      join(here, "../../../packages/chain/src/layerswap.ts"),
    );
    const { oathEffectDescription } = await server.ssrLoadModule(
      join(here, "../../game/src/ui/features/frontier/army/oath-details.ts"),
    );
    const { relicEffect } = await server.ssrLoadModule(
      join(here, "../../game/src/ui/features/frontier/relics/relic-catalog.ts"),
    );
    const { triumphHead, worldBaneHead } = await server.ssrLoadModule(join(here, "../docs/utils/bane-faces.ts"));
    const devRelease = JSON.parse(readFileSync(join(here, "../../../deploy/release/dev.json"), "utf8"));
    const productionRelease = JSON.parse(readFileSync(join(here, "../../../deploy/release/production.json"), "utf8"));
    const environments = JSON.parse(readFileSync(join(here, "../../../deploy/first/environments.json"), "utf8"));
    const { isDevEnvironment } = await server.ssrLoadModule(join(here, "../../game/src/shell/frame/environment.ts"));
    const devBuild = isDevEnvironment(process.env.VITE_PUBLIC_ENVIRONMENT);
    const dashboardOrigins = {
      heraldUrl: (devBuild ? devRelease : productionRelease).public_herald_url,
      rpcUrl: (devBuild ? devRelease : productionRelease).public_rpc_url,
      identityOrigin: (devBuild ? environments.dev : environments.production).origin,
    };
    const heraldLimits = await server.ssrLoadModule(join(here, "../../herald/src/http-limits.ts"));
    const {
      LEADERBOARD_RULE: leaderboardRule,
      PUBLIC_ROUTES: publicRoutes,
      RATE_ETIQUETTE: rateEtiquette,
      SNAPSHOT_MODELS: snapshotModels,
    } = await server.ssrLoadModule(join(here, "../docs/utils/public-data.ts"));
    const publicData = {
      routes: publicRoutes,
      leaderboardRule,
      rateEtiquette,
      snapshotModelsList: snapshotModels.join(", "),
    };
    return {
      frontierPreset,
      frontierConfig,
      historicalFrontierPreset,
      nativeBane,
      nativeFragments,
      nativeOaths,
      nativeQuest,
      nativeRace,
      nativeResearch,
      nativeRules,
      aspectWords,
      appWords,
      buildGroups,
      chatWords,
      cosmeticsWords,
      desktopAppPlaces,
      desktopAppPlaceWords,
      fragmentsPageWords,
      relicWords,
      settingsWords,
      shopWords,
      walletWords,
      starknetWallets,
      relicKinds,
      commandBits,
      aspectMeaning,
      buildingMeaning,
      iconUrl,
      relicMeaning,
      seasonDayUnitSeconds,
      contract,
      buildablePlotCount,
      buildingCopyCost,
      buildingCopyMultiplier,
      isOnePerRealm,
      oathAttackStamina,
      oathDeepLossPerTick,
      oathFuryRefund,
      oathSitePay,
      relicsPerLayer,
      previewRuinGuardBounds,
      depthRewardPercent,
      logisticsStamina,
      mainnetTokens,
      externalPayTokens,
      railPayTokens,
      layerswapSources,
      directRailTokensOf,
      oathEffectDescription,
      relicEffect,
      triumphHead,
      worldBaneHead,
      productionRelease,
      devBuild,
      productionPlayOrigin: environments.production.origin,
      dashboardOrigins,
      heraldLimits,
      publicData,
      payoutWalletChangeSeconds: PAYOUT_WALLET_CHANGE_SECONDS,
      raceClaimWindowSeconds: RACE_CLAIM_WINDOW_SECONDS,
    };
  } finally {
    await server.close();
  }
};

/** A built page's visible text, one entry per text node, in order. */
export const visibleText = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")
    // React separates adjacent text ("5" and "%") with an empty comment; they read as one.
    .replaceAll("<!-- -->", "")
    .split(/<[^>]+>/)
    .map((text) =>
      text
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .trim(),
    )
    .filter(Boolean);

/** A built page's visible text as one line: nodes joined by a space, whitespace collapsed, none before punctuation. */
export const pageLine = (html) =>
  visibleText(html)
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/ ([:,.;)%])/g, "$1");

/** The phrases a built site does not show, each with its page. */
export const missingPhrases = (dist, pages) =>
  pages.flatMap(({ page, phrases }) => {
    const line = pageLine(readFileSync(join(dist, page, "index.html"), "utf8"));
    return phrases.filter((phrase) => !line.includes(phrase)).map((phrase) => ({ page, run: [phrase] }));
  });

/** The text export's page sections, each as one line with its markdown marks dropped, keyed like the built pages. */
export const exportPages = (llm) =>
  new Map(
    llm.split("\n\n---\n\n").map((section) => [
      section.match(/^file: docs\/pages\/(\S+)\.mdx/)?.[1]?.replace(/\/index$/, ""),
      section
        .replace(/\\(.)/g, "$1")
        .replace(/<\/?[A-Za-z][^>]*>/g, " ")
        .replace(/\*\*|\||`/g, " ")
        .replace(/\s+/g, " ")
        .replace(/ ([:,.;)%])/g, "$1"),
    ]),
  );

const mdx = remark().use(remarkMdx).use(remarkGfm);

/**
 * Every `{expression}` the export still holds, by page: the generator writes each value it renders, so any left is a
 * value shipped as code, whatever its name.
 */
const unevaluatedExpressions = (llm) =>
  llm.split("\n\n---\n\n").flatMap((section) => {
    const page = section.match(/^file: (\S+)/)?.[1] ?? "llm.txt";
    const body = section.replace(/^file: .*\nmeta: (\{[\s\S]*?\n\}|\{\})\n\n/, "");
    const left = [];
    const walk = (node) => {
      for (const child of node.children ?? []) {
        if (child.type === "mdxTextExpression" || child.type === "mdxFlowExpression") left.push(child.value);
        walk(child);
      }
    };
    walk(mdx.parse(body));
    return left.map((value) => ({ page: `llm.txt ${page}`, run: [`unevaluated {${value}}`] }));
  });

/** The phrases the text export does not show, and every expression it ships unevaluated, each with its page. */
export const exportProblems = (llm, pages) => {
  const sections = exportPages(llm);
  const missing = pages.flatMap(({ page, phrases }) =>
    phrases
      .filter((phrase) => !(sections.get(page) ?? "").includes(phrase))
      .map((phrase) => ({ page: `llm.txt ${page}`, run: [phrase] })),
  );
  return [...missing, ...unevaluatedExpressions(llm)];
};

/**
 * Values no page may show: NaN or Infinity (a key read wrong), and the u64 maximum in any scale (a limit the game sets to
 * "none", which a page states in words). A zero from a missing key fails earlier, at prerender (`ETERNUM_CONFIG`).
 */
const FORBIDDEN_VALUES = [/\bNaN\b/, /\bInfinity\b/, /18,?446,?744,?073/, /\bquest\s+labor\b(?!\s+and\s+Essence)/i];

/** Each forbidden value a text shows, with a little of what surrounds it. */
export const forbiddenIn = (text) =>
  FORBIDDEN_VALUES.flatMap((pattern) => {
    const match = text.match(pattern);
    return match ? [`forbidden value: …${text.slice(Math.max(0, match.index - 60), match.index + 30)}…`] : [];
  });

/** Every built page, and the text export, showing a forbidden value. */
export const forbiddenValues = (dist, llm) => [
  ...fg
    .sync("**/index.html", { cwd: dist })
    .flatMap((file) =>
      forbiddenIn(pageLine(readFileSync(join(dist, file), "utf8"))).map((found) => ({ page: file, run: [found] })),
    ),
  ...forbiddenIn(llm).map((found) => ({ page: "llm.txt", run: [found] })),
];

/**
 * Every table, header cell or cell in the built pages that sets its own inline font size or leading. The reading scale's
 * table step lives in docs/styles.css alone (--docs-table-size, --docs-table-leading), so a component table reads it as an
 * MDX table does; a size of its own would override it.
 */
export const tableSizeOverrides = (dist) =>
  fg.sync("**/index.html", { cwd: dist }).flatMap((file) =>
    [...readFileSync(join(dist, file), "utf8").matchAll(/<(table|thead|tbody|tr|th|td)\b[^>]*\bstyle="([^"]*)"/g)]
      .map(([, tag, style]) => [tag, style.match(/(?:font-size|line-height):\s*[^;]+/)?.[0]])
      .filter(([, size]) => size !== undefined)
      .map(([tag, size]) => ({
        page: file,
        run: [`<${tag}> sets its own ${size}; tables read the reading scale's step`],
      })),
  );

export const FORBIDDEN_MODE_TERMS = [/\bblitz\b/i, /\bdevcon\b/i, /\bseason\s*0\b/i];

export const FORBIDDEN_RETIRED_HUD_TERMS = [
  /\bnext\s+up\b/i,
  /\bup\s+next\b/i,
  /\bwar\s+hall\b/i,
  /\bworkers\s+hut\b/i,
  /\bwhat\s+you\s+can'?t\s+do\b/i,
  /\bwhat\s+you\s+can\s+do\b/i,
  /\bfar-eye\b/i,
  /\bshow\s+everything\b/i,
  /\bleaves\s+a\s+flag\b/i,
];

const FORBIDDEN_PLAYER_MODE_TERMS = [...FORBIDDEN_MODE_TERMS, /\beternum\b/i, ...FORBIDDEN_RETIRED_HUD_TERMS];

const isDeveloperPath = (file) => file.startsWith("development/") || file.startsWith("docs/pages/development/");

export const forbiddenModeMatches = (text, allowEternumName = false) =>
  (allowEternumName ? FORBIDDEN_MODE_TERMS : FORBIDDEN_PLAYER_MODE_TERMS).flatMap((pattern) => {
    const match = text.match(pattern);
    return match ? [`forbidden term: …${text.slice(Math.max(0, match.index - 40), match.index + 30)}…`] : [];
  });

export const forbiddenModePages = (dist, llm) => [
  ...fg.sync("**/index.html", { cwd: dist }).flatMap((file) =>
    forbiddenModeMatches(pageLine(readFileSync(join(dist, file), "utf8")), isDeveloperPath(file)).map((found) => ({
      page: file,
      run: [found],
    })),
  ),
  ...llm.split("\n\n---\n\n").flatMap((section) => {
    const file = section.match(/^file: (\S+)/)?.[1] ?? "llm.txt";
    return forbiddenModeMatches(section, isDeveloperPath(file)).map((found) => ({
      page: `llm.txt ${file}`,
      run: [found],
    }));
  }),
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] ?? join(here, "../dist"));
  const sources = await loadBalanceSources();
  const {
    frontierPreset,
    frontierConfig,
    nativeFragments,
    nativeOaths,
    nativeRace,
    nativeRules,
    payoutWalletChangeSeconds,
    raceClaimWindowSeconds,
  } = sources;
  const llm = readFileSync(join(dist, "llm.txt"), "utf8");
  const phrases = [
    ...expectedPhrases(frontierConfig, frontierPreset, nativeRules, nativeFragments, nativeOaths, nativeRace, sources),
    ...payoutWalletPhrases(payoutWalletChangeSeconds, raceClaimWindowSeconds, sources.starknetWallets),
    ...publicDataPhrases(sources.productionRelease, sources.heraldLimits, sources.dashboardOrigins, sources.publicData),
  ];
  const missing = [
    ...missingPhrases(dist, phrases),
    ...missingIcons(dist, expectedPageIcons(sources)),
    ...exportProblems(llm, phrases),
    ...forbiddenValues(dist, llm),
    ...forbiddenModePages(dist, llm),
    ...tableSizeOverrides(dist),
  ];
  for (const { page, run } of missing) console.error(`${page}: expected "${run.join(" | ")}"`);
  if (missing.length) process.exit(1);
  console.log("Rendered balance and the text export match each mode's config, with no NaN or u64 maximum shown.");
}
