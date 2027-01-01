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
  deepGateRadius,
  deepSiteCount,
  ONCE_ONLY_SHOP_PACKS,
  SHOP_PACKS,
  shopPacksOffered,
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
  DEEP_BEASTS,
  FRAGMENT_CENTS,
  FRAGMENT_SPEND_COMMANDS,
  FRAGMENTS_A_DAY,
  FRIEND_FRAGMENTS,
  FRONTIER_BUILDING_TYPES,
  RACE_POOL_LORDS,
  RESOURCE_PRECISION,
  SEAL_PRICE_CENTS,
  TroopType,
  aspects,
  buildingName,
  buildingOpensAtLevel,
  dailyQuests,
  deepSites,
  getProducedResource,
  orders,
  questObjective,
  rankName,
  resourceName,
  BuildingType,
} from "@bibliothecadao/types";

const here = fileURLToPath(new URL(".", import.meta.url));
const seasonPass = sharedWords.ancientSeal.one;
const laborMine = deepSites.find(({ key }) => key === "mine").name;

/** Thousands with commas, as the pages write them. */
const n = (value) => value.toLocaleString("en-US");

const poolLords = (wei) => n(Number(wei / 10n ** 18n));

/** A building's price as the realm page states it: every resource it takes, by the catalog's name. */
const buildingPrice = (config, id) =>
  config.buildings.simpleBuildingCost[id]
    .map(({ resource, amount }) => `${n(amount)} ${resourceName(resource, true)}`)
    .join(" + ");

/**
 * Frontier's numbers, from its generated config (stamina, tick, start, castle) and its native preset (days' depths,
 * guards, chests), as its four rules pages state them.
 */

export const frontierGuardPhrases = (preset) => [
  "Layer Ring 1 Ring 2 Ring 3 The Dark Dark growth per tile",
  ...preset.rings.layers.map(({ guards, darkGrowthPercent }, layer) =>
    [sharedWords.layerNames[layer], ...guards.map(n), `+${darkGrowthPercent}%`].join(" "),
  ),
];

const RING_NAMES = ["Ring 1", "Ring 2", "Ring 3", "the Dark"];

export const frontierFindPhrases = (preset) => {
  const [surface, veil] = preset.rings.layers;
  return [
    ...surface.guardPayPercents.map(
      (percent, ring) =>
        `${sharedWords.layerNames[0]}, ${RING_NAMES[ring]} ${surface.emptyTilePayPercent}% of army in labor ${percent}%`,
    ),
    ...surface.findPercents.map((find, ring) => {
      const odds = [find.herd, find.camp, find.rift, find.band, find.shrine, find.well];
      const nothing = 100 - odds.reduce((sum, percent) => sum + percent, 0);
      return `${sharedWords.layerNames[0]}, ${RING_NAMES[ring]} ${[...odds, nothing].map((percent) => `${percent}%`).join(" ")}`;
    }),
    ...veil.findPercents.map((find, ring) => {
      const odds = [find.herd, find.shrine, find.well];
      const nothing = 100 - odds.reduce((sum, percent) => sum + percent, 0);
      return `${sharedWords.layerNames[1]}, ${RING_NAMES[ring]} ${[...odds, nothing].map((percent) => `${percent}%`).join(" ")}`;
    }),
    `After ${n(preset.rings.emptyRevealLimit)} empty explores in a row`,
  ];
};

function packPhrases(preset, nativeFragments, shopWords, listAnd) {
  const items = (packId) =>
    SHOP_PACKS[packId].items.map(({ kind, count }) => `${n(count)}× ${shopWords.items[kind].name}`);
  const count = (packId) => n(SHOP_PACKS[packId].items[0].count);
  const named = {
    Welcome: [
      "Welcome Pack",
      `Once per account. Grants ${n(SHOP_PACKS.Welcome.fragments)} Fragments, ${items("Welcome").join(", ")}, ${n(SHOP_PACKS.Welcome.questBoostDays)} days of +${n(preset.dailyQuest.bonusPercent - 100)}% daily quest labor and Essence (does not stack with the ${seasonPass} or a Realm NFT; the highest applies), and +${n(nativeFragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS)} Fragments per daily quest`,
    ],
    Expedition: ["Expedition Pack", `${listAnd(items("Expedition"))}.`],
    Refills10: [`${count("Refills10")}× Stamina Refills`],
    Rerolls10: [`${count("Rerolls10")}× Oath Rerolls`],
    FillRelics10: [`${count("FillRelics10")}× Fill Elixirs`],
  };
  return [...ONCE_ONLY_SHOP_PACKS, ...shopPacksOffered(null, null)].flatMap((packId) => {
    if (!named[packId]) throw new Error(`The shop page has no row for the ${packId} pack`);
    const [name, ...contents] = named[packId];
    return [`${name} $${(SHOP_PACKS[packId].cents / 100).toFixed(2)}`, ...contents];
  });
}

export const frontierPhrases = (
  config,
  preset,
  nativeRules,
  nativeFragments,
  nativeOaths,
  {
    barPlaces,
    buildGroups,
    hallWords,
    profileWords,
    fragmentsPageWords,
    relicWords,
    settingsWords,
    shopWords,
    walletWords,
    starknetWallets,
    relicKinds,
    commandBits,
    seasonDayUnitSeconds,
    nativeQuest,
    nativeResearch,
    contract,
    buildablePlotCount,
    pastureCapForLevel,
    buildingCopyCost,
    buildingCopyMultiplier,
    oathAttackStamina,
    oathDeepLossPerTick,
    oathFuryRefund,
    oathSitePay,
    researchStamina,
    researchRow,
    mainnetTokens,
    externalPayTokens,
    railPayTokens,
    layerswapSources,
    oathEffectDescription,
    relicEffect,
    boonTable,
  },
) => {
  const stamina = config.troop.stamina;
  const surfacePays = preset.rings.layers[0].guardPayPercents;
  const tick = config.tick.armiesTickIntervalInSeconds;
  const start = (id) => n(config.startingResources.find((r) => r.resource === id).amount);
  const limit = config.troop.limit;
  const castleLevel = (level) => `castle level ${level + 1} (${rankName(level)})`;
  const caps = [
    limit.settlementDeploymentCap,
    limit.cityDeploymentCap,
    limit.kingdomDeploymentCap,
    limit.empireDeploymentCap,
  ];
  const finishHeight = preset.race.height;
  const aspectOrders = orders.filter((order) => order.aspect !== null);
  const aspectOrderCount = aspectOrders.length;
  const rateOf = (buildingId) =>
    n(Math.round(config.resources.productionByComplexRecipeOutputs[getProducedResource(buildingId)] * 3600));
  const castleLaborRate = (level) =>
    n(Math.round(config.resources.productionByComplexRecipeOutputs[23] * contract.castleLaborStep ** level * 3600));
  const commandOn = (name) => (preset.commandMask & BigInt(commandBits[name])) !== 0n;
  const anySpendEnabled = FRAGMENT_SPEND_COMMANDS.some((name) => commandOn(name));
  const staminaAtSix = stamina.staminaKnightMax + researchStamina(6);
  const researchPrice = (row, level) =>
    n(
      Number(
        researchRow(
          {
            first_essence: preset.researchRules.firstEssence.map(BigInt),
            rows: preset.researchRules.rows.map((rule) => ({
              row: rule.row,
              opens_at: rule.opensAt,
              last_level: rule.lastLevel,
              ladder: rule.ladder,
            })),
          },
          config.buildings.buildingFixedCostScalePercent,
          row,
        ).essence(level),
      ),
    );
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
  const phonePlacesAnd = listAnd(barPlaces.phone);
  const staminaRule = `Refills 100% of one army's bar. Each next Stamina Refill on that army today gives ${n(nativeFragments.STAMINA_REFILL_DECAY_PERCENT)}% less, resetting each game day. Above the ${sharedWords.layerNames[3]} only.`;
  const fillRelicsRule = `Fills every empty non-active elixir slot with a Tier I elixir on the ${personalLayersAnd} (${n(nativeFragments.ITEM_PRICE_FILL_RELICS)} Fragments per Fill Elixirs item; Fragments only). Does not work inside the ${sharedWords.layerNames[3]}.`;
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
  const directEvmTokens = listOr(railPayTokens.evm.map((key) => externalPayTokens[key].symbol));
  const starknetWalletsOr = listOr([...new Set(starknetWallets.map(({ name }) => name))]);
  const shopTabsAnd = listAnd(Object.values(shopWords.tabs));
  const onceOnlyOfferNames = ONCE_ONLY_SHOP_PACKS.map((packId) => shopWords.packs[packId]);
  const giftOffersAnd = listAnd([...onceOnlyOfferNames, shopWords.pass]);
  const rerollRule = `Spend a held Oath Reroll item or ${n(nativeFragments.ITEM_PRICE_OATH_REROLL)} Fragments to reroll one offered Oath on the ${personalLayersAnd}. Each offered Oath can be rerolled once.`;
  const staminaPerMinute = `+${Number(((stamina.staminaGainPerTick * 60) / tick).toFixed(2))}/min`;
  const bit = (id) => 1 << (id - 1);
  const precision = BigInt(RESOURCE_PRECISION);
  const deepRings = preset.deep.sizes.flat();
  const deepOuterRing = preset.deep.sizes[0].at(-1);
  const deepPayOf = (key) => n(deepRings.find((ring) => ring.sites[key]).pay);
  const deepFamilies = [...new Set(deepSites.map(({ family }) => family))];
  const deepBeastNames = (bow) =>
    deepFamilies
      .filter((family) => preset.deep.bows[family] === bow)
      .map((family) => DEEP_BEASTS[family].name)
      .join(", ");
  const angerAttack = oathAttackStamina(bit(nativeOaths.ANGER), stamina.staminaAttackReq);
  const furyBase = oathFuryRefund(bit(nativeOaths.FURY), stamina.staminaAttackReq);
  const furyAnger = oathFuryRefund(bit(nativeOaths.FURY) | bit(nativeOaths.ANGER), angerAttack);
  const pickBase = {
    attackStamina: stamina.staminaAttackReq,
    revealStamina: stamina.staminaExploreStaminaCost,
    maxStamina: stamina.staminaKnightMax,
    staminaPerSecond: stamina.staminaGainPerTick / tick,
    deepLossPerTick: deepOuterRing.poison,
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
        `the ${aspects.length} Factions`,
        `${deepFamilies.length} site kinds`,
        `all ${aspectOrderCount} Oaths`,
        `all ${relicKinds.length} elixir kinds`,
        `switch between ${allLayersAnd}`,
        `graphics quality (${settingsQualitiesOr})`,
        `If an order gets no answer within ${n(ACTION_ANSWER_WINDOW_MS / 1000)} seconds, the pending marker clears and a notice tells you on both desktop and phone ("${new TransactionNoAnswerError("").message}")`,
        `Outside a match, open a place from the islands. On phones and portrait tablets the bottom bar holds ${phonePlacesAnd}. On desktop the bar shows ${barPlaces.home} alone, with ${barPlaces.chat} at the lower right. ${barPlaces.about} holds this guide, our socials and the policies. Your name at the top left opens the ${hallWords.title}, and ${profileWords.settings} is at the top right.`,
      ],
    },
    {
      page: "frontier/armies",
      phrases: [
        `${sharedWords.frontierTroopNames[TroopType.Knight].other} ${buildingName(nativeResearch.BARRACKS, true)} ${sharedWords.combatClass.blade}`,
        `${sharedWords.frontierTroopNames[TroopType.Archer].other} ${buildingName(nativeResearch.RANGE, true)} (castle level ${buildingOpensAtLevel(nativeResearch.RANGE) + 1} (${rankName(buildingOpensAtLevel(nativeResearch.RANGE))})) ${sharedWords.combatClass.bow}`,
        `Fires a ${nativeRules.FRONTIER_VOLLEY_PERCENT}% opening volley when attacking. Deals ${100 - nativeRules.FRONTIER_ARCHER_DAMAGE_PERCENT}% less damage than ${sharedWords.frontierTroopNames[TroopType.Knight].other} in melee.`,
        `${sharedWords.frontierTroopNames[TroopType.Paladin].other} ${buildingName(nativeResearch.SCOUTS_LODGE, true)} (castle level ${buildingOpensAtLevel(nativeResearch.SCOUTS_LODGE) + 1} (${rankName(buildingOpensAtLevel(nativeResearch.SCOUTS_LODGE))})) ${sharedWords.combatClass.blade}`,
        `Deals ${100 - nativeRules.FRONTIER_SCOUT_DAMAGE_PERCENT}% less damage than ${sharedWords.frontierTroopNames[TroopType.Knight].other} in melee.`,
        `An army holds ${n(stamina.staminaKnightMax)} stamina and recovers ${stamina.staminaGainPerTick} every ${tick / 60} minutes (${staminaPerMinute}), so an empty bar fills in ${((stamina.staminaKnightMax / stamina.staminaGainPerTick) * tick) / 3600} hours.`,
        `Exploring a tile costs ${stamina.staminaExploreStaminaCost} for ${sharedWords.frontierTroopNames[TroopType.Knight].other} and ${sharedWords.frontierTroopNames[TroopType.Archer].other}, and ${nativeRules.SCOUT_EXPLORE_STAMINA} for ${sharedWords.frontierTroopNames[TroopType.Paladin].other}. A step on an explored tile costs ${stamina.staminaTravelStaminaCost}, and an attack needs ${stamina.staminaAttackReq}.`,
        `For example, Stamina level 6 gives a ${n(staminaAtSix)} bar.`,
        `The Titans Oath adds a flat +${n(nativeOaths.TITANS_STAMINA)} on top of Stamina research (${n(stamina.staminaKnightMax + nativeOaths.TITANS_STAMINA)} max stamina at Stamina 0, or ${n(staminaAtSix + nativeOaths.TITANS_STAMINA)} at Stamina 6`,
        `Your realm leads ${n(limit.settlementArmies)} armies at ${castleLevel(0)}, and one army more for each castle level: ${n(limit.cityArmies)} at ${castleLevel(1)}, ${n(limit.kingdomArmies)} at ${castleLevel(2)} and ${n(limit.empireArmies)} at ${castleLevel(3)}, of every troop kind together. Once they are all out, Deploy says so ("${sharedWords.revert.armyLimit}").`,
        `You can merge troops between two adjacent armies of the same troop kind. It moves troops only.`,
        `beside your ${sharedWords.layerNames[1]} Outpost (opened by defeating today's Veil Boss)`,
        `refills ${n(nativeRules.WELL_REFILL_PERCENT)}% of its maximum (${n(Math.round((stamina.staminaKnightMax * nativeRules.WELL_REFILL_PERCENT) / 100))} on a ${n(stamina.staminaKnightMax)} bar,`,
        staminaRule,
      ],
    },
    {
      page: "frontier/combat",
      phrases: [
        `Each attack costs ${stamina.staminaAttackReq} stamina (${angerAttack} with the Anger Oath). Defending costs ${stamina.staminaDefenseReq} stamina. The battle resolves in one attack.`,
        `round(strength ÷ ${n(Math.round(2 ** 64 / Number(config.troop.damage.damageScalingFactor)))})`,
        `${sharedWords.frontierTroopNames[TroopType.Archer].other} deal ${100 - nativeRules.FRONTIER_ARCHER_DAMAGE_PERCENT}% less damage and ${sharedWords.frontierTroopNames[TroopType.Paladin].other} deal ${100 - nativeRules.FRONTIER_SCOUT_DAMAGE_PERCENT}% less damage than ${sharedWords.frontierTroopNames[TroopType.Knight].other}.`,
        deepBeastNames(false),
        deepBeastNames(true),
      ],
    },
    {
      page: "frontier/expedition",
      phrases: [
        ...frontierFindPhrases(preset),
        `Each personal layer has a fixed map edge around your realm: armies are not offered moves or explores past that edge, and an order past it is refused ("${sharedWords.revert.mapEdge}").`,
        `Stands on the tile until an adjacent army presses Use, opening an Oath pick of ${n(contract.oathDrawCount)} Oaths and removing the shrine.`,
      ],
    },
    {
      page: "frontier/beasts",
      phrases: [
        `Labor (${surfacePays[0]}% to ${surfacePays.at(-1)}% of starting guard, ${sharedWords.layerNames[0]} only)`,
        `rings are ${preset.rings.width} tiles wide, with the Dark outside them), ${preset.rings.layers[0].spreadPercent}% more or less`,
        ...frontierGuardPhrases(preset),
      ],
    },
    {
      page: "frontier/realm",
      phrases: [
        `A new realm starts with ${start(26)} ${sharedWords.frontierTroopNames[TroopType.Knight].other} waiting at home (no army is deployed yet), ${start(35)} wheat, and ${start(23)} Labor.`,
        `boosts quest labor and Essence by +${n(nativeQuest.REALM_BONUS_PERCENT - 100)}%; a home settled on a Wonder Realm NFT, the ${seasonPass}, or an active Welcome Pack boosts both by +${n(preset.dailyQuest.bonusPercent - 100)}% (the highest applies).`,
        ...caps.map(
          (cap, index) =>
            `Level ${index + 1} (${rankName(index)}) ${n(buildablePlotCount(index))} ${n(pastureCapForLevel(index))} ${n(cap)} ${castleLaborRate(index)} ${n(preset.board.resourceStoreCaps[index])}`,
        ),
        `Each ${buildingName(nativeResearch.DONKEY_STABLE, true)} adds ${(nativeResearch.STABLE_STALLS * preset.board.storageStepBps) / 100}% of base capacity to both wheat and labor.`,
        `Oath slot 2 opens at ${rankName(1)} for ${researchPrice(nativeResearch.OATH_SLOTS_RESEARCH, 1)} Essence. Oath slot 3 opens at ${rankName(2)} for ${researchPrice(nativeResearch.OATH_SLOTS_RESEARCH, 2)} Essence and needs Oath slot 2.`,
        `For example, Fields costs ${listAnd([1, 2, 3, 4, 5, 6, 7].map((level) => researchPrice(nativeResearch.FIELDS_RESEARCH, level)))} Essence for levels 1 through 7.`,
      ],
    },
    {
      page: "frontier/buildings",
      phrases: [
        `You can build ${caps.map((_, level) => n(pastureCapForLevel(level))).join(" / ")} Pastures at ${caps.map((_, level) => rankName(level)).join(" / ")}, respectively.`,
        `Buildings are sorted by group: ${buildGroupsList}.`,
        `Your castle makes ${castleLaborRate(0)} labor per hour at castle level 1 (${rankName(0)}) and doubles it at each level.`,
        ...FRONTIER_BUILDING_TYPES.map((id) => buildingName(id, true)),
        [1, 2, 3, 4, 5, 6]
          .map(
            (copy) =>
              `${Number(buildingCopyMultiplier(copy - 1, config.buildings.buildingFixedCostScalePercent).toFixed(2))}x`,
          )
          .join(", "),
        ...[
          ...new Map(
            FRONTIER_BUILDING_TYPES.reduce((groups, id) => {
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
      ],
    },
    {
      page: "frontier/beasts",
      phrases: [`Oath pick (${n(contract.oathDrawCount)} Oaths)`],
    },
    {
      page: "frontier/aspects",
      phrases: [
        `The ${aspects.length} Factions and their ${aspectOrderCount} Orders`,
        ...aspects.map((aspect) => aspect.name),
        ...aspectOrders.map((order) => order.orderName),
        `${n(finishHeight)} Progress wins the season immediately.`,
        `up to ${poolLords(Object.values(RACE_POOL_LORDS).reduce((sum, lords) => sum + lords, 0n))} LORDS are shared`,
        `Glory pool ${poolLords(RACE_POOL_LORDS.glory)} Realms that defeated at least one Veil Boss`,
        `Progress pool ${poolLords(RACE_POOL_LORDS.progress)} Realms that earned Progress`,
        `Winners' bonus ${poolLords(RACE_POOL_LORDS.winnersBonus)} Realms of the winning Faction`,
      ],
    },
    {
      page: "frontier/deep",
      phrases: [
        "The Deep is a shared layer",
        "Your army arrives at your Faction's gate for the day.",
        ...preset.deep.sizes.flatMap((rings, index) => {
          const gate = deepGateRadius(
            {
              ring_spacing: preset.deep.ringSpacing,
              growth: preset.deep.growth,
              edge_rings: preset.deep.drawnDarkRings,
            },
            index + 1,
          );
          return [
            ...rings.map(
              (ring, place) =>
                `${n(place * preset.deep.ringSpacing)} ${deepSites
                  .filter(({ key }) => ring.sites[key])
                  .map(({ key, name }) => `${ring.sites[key]} ${name}`)
                  .join(", ")} ${n(ring.guard)} ${n(ring.poison)}`,
            ),
            `${n(gate)} The gates None ${n(preset.deep.gatePoison)}`,
            `Past ${n(gate)} The Dark None ${n(preset.deep.darkPoison)}`,
            `${n(deepSiteCount(index + 1))} sites`,
          ];
        }),
        `The day after ${n(preset.deep.growth[0])} different Realms send an army into the Deep, it grows to ${n(deepSiteCount(2))} sites`,
        `The ${deepFamilies.length} site kinds and their beasts`,
        `Clearing the last defender claims the site for your player. Your army stays beside the site`,
        ...deepSites.filter(({ key }) => deepRings.some((ring) => ring.sites[key])).map((site) => site.name),
        `a claimed Deep site has ${n(nativeRules.DEEP_GUARD_SLOTS)} guard slots.`,
        "Any player of the owner's Faction can garrison any Deep site, guarded or not.",
        `An Essence core pays ${deepPayOf("core")} Essence per tick (${deepPayOf("richCore")} on a rich core), and a ${laborMine} pays ${deepPayOf("mine")} labor per tick (${deepPayOf("richMine")} on a rich mine).`,
        `the Heart adds ${n(preset.deep.buildingPay.center)} Progress per tick, and a ring Archive adds ${n(preset.deep.buildingPay.ring)} (the whole Faction gains it).`,
        `Each step you reach pays Glory once (${new Intl.ListFormat("en").format(preset.glory.byStep.map(n))} for steps 1 to ${n(preset.glory.byStep.length)}; Crown has ${n(preset.glory.achievements.crown.times.length)} steps).`,
        `Glory Boost raises your Glory by ${n(preset.glory.questRenownPercent)}% for each daily quest you finish, up to ${n(preset.glory.questRenownPercent * preset.glory.renownQuestLimit)}%.`,
        `Vitriol lowers poison by ${n(nativeOaths.VITRIOL_TROOPS_PER_TICK)} per tick`,
        `Poison in the Dark kills ${n(preset.deep.darkPoison)} troops per tick`,
        `${deepPayOf("core")} Essence per tick (${deepPayOf("richCore")} rich), shared by guards`,
        `${deepPayOf("mine")} labor per tick (${deepPayOf("richMine")} rich), shared by guards`,
        `${n(preset.deep.altarProgress)} personal Progress per minute (shared by guards), plus 1 minute on the Blessing bar per minute held (full at ${n(preset.deep.altarThreshold)})`,
        `guards share ${n(preset.deep.altarProgress)} personal Progress per minute by surviving troop count.`,
        `A full bar (${n(preset.deep.altarThreshold)} minutes) gives a Blessing to your Faction`,
        ...deepFamilies.map((family) => DEEP_BEASTS[family].name),
      ],
    },
    {
      page: "frontier/oaths",
      phrases: [
        `to open an Oath pick of ${n(contract.oathDrawCount)} Oaths and remove the shrine.`,
        `Clearing one opens an Oath pick of ${n(contract.oathDrawCount)} Oaths for the army that lands the last hit and pays no resources.`,
        `All ${aspectOrderCount} Oaths`,
        ...aspectOrders.map(
          (order) =>
            `${order.orderName} ${aspects.find((a) => a.id === order.aspect).name} ${oathEffectDescription(order.orderId, pickBase)}.`,
        ),
        `refunds ${n(nativeOaths.FURY_REFUND_PERCENT)}% of the winning attack's cost only: ${n(furyBase)} stamina on a normal attack, or ${n(furyAnger)} stamina with Anger.`,
        `Skill: adds +${n(nativeOaths.SKILL_DAMAGE_PERCENT)}% damage on attack and defense. When attacking, it finishes any defender left below ${n(nativeOaths.SKILL_EXECUTION_PERCENT)}% of its starting troops after the opening volley or any melee round.`,
        `so an army with Titans holds ${n(stamina.staminaKnightMax + nativeOaths.TITANS_STAMINA)} max stamina at Stamina 0, or ${n(staminaAtSix + nativeOaths.TITANS_STAMINA)} at Stamina 6`,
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
          const both = n(
            Number(
              (Number(oathSitePay(bit(nativeOaths.RAGE) | bit(nativeOaths.PERFECTION), 1000n, true)) / 10).toFixed(1),
            ),
          );
          return `${rage}: ${n(Number(oathSitePay(bit(nativeOaths.RAGE), 1000n, true)) / 10)}% ${perfection}: ${n(Number(oathSitePay(bit(nativeOaths.PERFECTION), 1000n, true)) / 10)}% ${both}%`;
        })(),
      ],
    },
    {
      page: "frontier/relics",
      phrases: [
        `All ${relicKinds.length} elixir kinds`,
        `These are the only ${relicKinds.length} elixir kinds. No elixir or Oath explores more than 1 tile at a time.`,
        ...relicKinds.map(
          (kind) =>
            `${relicWords.kinds[kind]} ${relicEffect({ kind, rank: 1 }, pickBase)} ${relicEffect({ kind, rank: nativeRules.ATTRIBUTE_CAP }, pickBase)}`,
        ),
      ],
    },
    {
      page: "frontier/quests",
      phrases: [
        `Each of the ${dailyQuests.length} daily quests comes once every ${dailyQuests.length} days`,
        ...dailyQuests.map((quest) => {
          const offset = quest.id * config.realmMaxLevel;
          const targets = preset.dailyQuest.baseCounts.slice(offset, offset + config.realmMaxLevel).map(n);
          return `${quest.name} ${questObjective(quest)} ${targets.join(" ")}`;
        }),
        `in the last ${n(nativeQuest.UPGRADE_DAYS_BEFORE + 1)} days counts too`,
        `boosts daily quest labor and Essence by +${n(nativeQuest.REALM_BONUS_PERCENT - 100)}%. A home settled on a Wonder Realm NFT, a ${seasonPass}, or an active Welcome Pack`,
        `boosts both by +${n(preset.dailyQuest.bonusPercent - 100)}%. They do not stack: the highest applies.`,
        `+${n(nativeFragments.SEAL_DAILY_QUEST_FRAGMENTS)} Fragments`,
        shopWords.sealPaysNext(Math.ceil(nativeFragments.SEAL_FRAGMENTS / nativeFragments.SEAL_DAILY_QUEST_FRAGMENTS)),
        `+${n(nativeFragments.WELCOME_PACK_DAILY_QUEST_FRAGMENTS)} Fragments per daily quest for ${n(SHOP_PACKS.Welcome.questBoostDays)} days`,
      ],
    },
    {
      page: "frontier/banes",
      phrases: [
        `The bar is full at ${n(preset.deep.altarThreshold)} minutes.`,
        ...boonTable({
          Traveller: preset.boons.travellerPercent,
          Hunter: preset.boons.hunterPercent,
          Worker: preset.boons.workerPercent,
          Warrior: preset.boons.warriorPercent,
        })
          .split("\n")
          .map((row) => row.replaceAll(" | ", " ")),
      ],
    },
    {
      page: "frontier/shop-and-referrals",
      phrases: [
        anySpendEnabled ? `Spending Fragments is on.` : `Spending Fragments is turned off.`,
        `on ${barPlaces.home}, press the ${barPlaces.shop} sign.`,
        `On ${barPlaces.home}, press the ${barPlaces.skins} sign to preview every castle rank and equip castle and army skins for your account at any time, even before you create a Realm.`,
        `three tabs (${shopTabsAnd})`,
        `Once you own one of these, buying it again gives you a gift code: ${giftOffersAnd}.`,
        `Your first payment also gives you ${shopWords.firstPurchase.line}, once per account.`,
        `Fragment bundles cost $${(FRAGMENT_CENTS / 100).toFixed(2)} per Fragment, up to ${n(FRAGMENTS_A_DAY)} Fragments per day`,
        `${fragmentsPageWords.methods.stripe}: ${fragmentsPageWords.stripeHeading}.`,
        `${fragmentsPageWords.methods.starknet}: lists your ${walletWords.realmsWallet} first`,
        `(${starknetWalletsOr}). Accepts ${allPayTokens}.`,
        `${fragmentsPageWords.methods.wallet} (${fragmentsPageWords.methodNotes.wallet}):`,
        `Through Layerswap, it accepts ${layerswapRoutes} (plus ${directEvmTokens} on Ethereum).`,
        `${n(nativeFragments.SEAL_FRAGMENTS)} Fragments / $${(SEAL_PRICE_CENTS / 100).toFixed(2)}`,
        `Lasts the whole season. Gives +${n(preset.dailyQuest.bonusPercent - 100)}% daily quest labor and Essence and +${n(nativeFragments.SEAL_DAILY_QUEST_FRAGMENTS)} Fragments per daily quest`,
        `Realm NFT (your home settled on it) +${n(nativeQuest.REALM_BONUS_PERCENT - 100)}%`,
        `Wonder Realm NFT (your home settled on it) +${n(preset.dailyQuest.bonusPercent - 100)}%`,
        shopWords.sealPaysNext(Math.ceil(nativeFragments.SEAL_FRAGMENTS / nativeFragments.SEAL_DAILY_QUEST_FRAGMENTS)),
        shopWords.giftPass,
        staminaRule,
        rerollRule,
        fillRelicsRule,
        ...packPhrases(preset, nativeFragments, shopWords, listAnd),
        `Nothing sold adds Glory:`,
        `defeats their first Veil Boss, you both get ${n(FRIEND_FRAGMENTS)} Fragments, once ever per friend, with no cap.`,
      ],
    },
    {
      page: "account/lords",
      phrases: [
        `When paying from a Starknet wallet, the Shop accepts ${allPayTokens} for Fragments, packs, and the ${seasonPass} (card and other wallets are also supported).`,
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
        `Tap Link Starknet wallet to connect ${wallets} (Ready was formerly Argent).`,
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
  const routeChecks = publicData.routes.map((route) => `${route.method} ${publicData.routeUrl(route)}`);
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
        `Show the top Glory earners per Faction this season.`,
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

export const expectedPhrases = (frontier, frontierPreset, nativeRules, nativeFragments, nativeOaths, extra) => [
  ...frontierPhrases(frontier, frontierPreset, nativeRules, nativeFragments, nativeOaths, extra),
];

export const expectedPageIcons = ({
  aspectMeaning,
  buildingMeaning,
  frontierPreset,
  iconUrl,
  relicKinds,
  relicMeaning,
}) => {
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
  const { createModuleServer } = await import("../module-server.mjs");
  const server = await createModuleServer();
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
      nativeFragmentConstants: nativeFragments,
      nativeOathConstants: nativeOaths,
      nativeQuestConstants: nativeQuest,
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
    const {
      PLACE_BAR: placeBar,
      words: {
        buildGroups,
        placeBar: placeBarWords,
        hall: hallWords,
        profile: profileWords,
        fragmentsPage: fragmentsPageWords,
        relic: relicWords,
        settings: settingsWords,
        shop: shopWords,
        wallet: walletWords,
      },
    } = await server.ssrLoadModule(join(here, "../../game/src/ui/design-system/kit/words.ts"));
    const wordsOf = (places) => places.map((place) => placeBarWords[place]);
    const barPlaces = {
      phone: wordsOf(placeBar.inOrder),
      ...placeBarWords,
    };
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
    const { CONTRACT: contract } = await server.ssrLoadModule(
      join(here, "../../../packages/types/src/constants/contract-constants.ts"),
    );
    const { buildablePlotCount, pastureCapForLevel } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/utils/castle-reach.ts"),
    );
    const { buildingCopyCost, buildingCopyMultiplier } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/utils/building-copy-cost.ts"),
    );
    const { researchRow } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/utils/realm-research.ts"),
    );
    const { oathAttackStamina, oathDeepLossPerTick, oathFuryRefund, oathSitePay } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/utils/oaths.ts"),
    );
    const { researchStamina } = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/managers/troop-stamina.ts"),
    );
    const {
      EXTERNAL_PAY_TOKENS: externalPayTokens,
      MAINNET_TOKENS: mainnetTokens,
      RAIL_PAY_TOKENS: railPayTokens,
    } = await server.ssrLoadModule(join(here, "../../../packages/chain/src/tokens.ts"));
    const { LAYERSWAP_SOURCES: layerswapSources } = await server.ssrLoadModule(
      join(here, "../../../packages/chain/src/layerswap.ts"),
    );
    const { oathEffectDescription } = await server.ssrLoadModule(
      join(here, "../../game/src/ui/features/frontier/army/oath-details.ts"),
    );
    const { relicEffect } = await server.ssrLoadModule(
      join(here, "../../game/src/ui/features/frontier/relics/relic-catalog.ts"),
    );
    const { boonTable } = await server.ssrLoadModule(join(here, "../docs/utils/boon-table.ts"));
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
    const heraldLimits = await server.ssrLoadModule(
      join(here, "../../../packages/core/src/sync/herald-http-limits.ts"),
    );
    const {
      LEADERBOARD_RULE: leaderboardRule,
      PUBLIC_ROUTES: publicRoutes,
      RATE_ETIQUETTE: rateEtiquette,
      SNAPSHOT_MODELS: snapshotModels,
      routeUrl,
    } = await server.ssrLoadModule(join(here, "../docs/utils/public-data.ts"));
    const publicData = {
      routes: publicRoutes,
      routeUrl,
      leaderboardRule,
      rateEtiquette,
      snapshotModelsList: snapshotModels.join(", "),
    };
    return {
      frontierPreset,
      frontierConfig,
      historicalFrontierPreset,
      nativeFragments,
      nativeOaths,
      nativeQuest,
      nativeResearch,
      nativeRules,
      barPlaces,
      buildGroups,
      hallWords,
      profileWords,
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
      pastureCapForLevel,
      buildingCopyCost,
      buildingCopyMultiplier,
      oathAttackStamina,
      oathDeepLossPerTick,
      oathFuryRefund,
      oathSitePay,
      researchStamina,
      researchRow,
      mainnetTokens,
      externalPayTokens,
      railPayTokens,
      layerswapSources,
      oathEffectDescription,
      relicEffect,
      boonTable,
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
    .replace(/<span class="docs-cell-label[^"]*">[\s\S]*?<\/span>/g, "")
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

export const FORBIDDEN_RETIRED_FRONTIER_TERMS = [
  /\bboons?\b/i,
  /\bbanes?\b/i,
  /\btactics?\b/i,
  /\bwarbound\b/i,
  /\brelics?\b/i,
  /\bconscription\b/i,
  /\brenown\b/i,
  /\bkingdom\b/i,
  /\bhyperstructure\s+archive\b/i,
  /\baspect\s+of\b/i,
  /\bward\b/i,
  /\bplunder\b/i,
];

const FORBIDDEN_PLAYER_MODE_TERMS = [...FORBIDDEN_MODE_TERMS, /\beternum\b/i, ...FORBIDDEN_RETIRED_HUD_TERMS];

const isDeveloperPath = (file) => file.startsWith("development/") || file.startsWith("docs/pages/development/");
const isFrontierPath = (file) => file.startsWith("frontier/") || file.startsWith("docs/pages/frontier/");

const stripFrontierExportPaths = (text) =>
  text
    .replace(/^file:\s*\S+/gm, "")
    .replace(/\(\/frontier\/[a-z0-9#/-]+\)/gi, "()")
    .replace(/<GameIcon\b[^>]*\/>/g, "")
    .replace(/name="frontier\/[^"]+"/gi, 'name=""');

export const forbiddenFrontierMatches = (text) => {
  const cleaned = stripFrontierExportPaths(text);
  return FORBIDDEN_RETIRED_FRONTIER_TERMS.flatMap((pattern) => {
    const match = cleaned.match(pattern);
    return match ? [`retired Frontier term: …${cleaned.slice(Math.max(0, match.index - 40), match.index + 30)}…`] : [];
  });
};

export const forbiddenModeMatches = (text, allowEternumName = false) =>
  (allowEternumName ? FORBIDDEN_MODE_TERMS : FORBIDDEN_PLAYER_MODE_TERMS).flatMap((pattern) => {
    const match = text.match(pattern);
    return match ? [`forbidden term: …${text.slice(Math.max(0, match.index - 40), match.index + 30)}…`] : [];
  });

export const forbiddenModePages = (dist, llm) => [
  ...fg.sync("**/index.html", { cwd: dist }).flatMap((file) => {
    const text = pageLine(readFileSync(join(dist, file), "utf8"));
    const found = [
      ...forbiddenModeMatches(text, isDeveloperPath(file)),
      ...(isFrontierPath(file) ? forbiddenFrontierMatches(text) : []),
    ];
    return found.map((item) => ({ page: file, run: [item] }));
  }),
  ...llm.split("\n\n---\n\n").flatMap((section) => {
    const file = section.match(/^file: (\S+)/)?.[1] ?? "llm.txt";
    const found = [
      ...forbiddenModeMatches(section, isDeveloperPath(file)),
      ...(isFrontierPath(file) ? forbiddenFrontierMatches(section) : []),
    ];
    return found.map((item) => ({ page: `llm.txt ${file}`, run: [item] }));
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
    nativeRules,
    payoutWalletChangeSeconds,
    raceClaimWindowSeconds,
  } = sources;
  const llm = readFileSync(join(dist, "llm.txt"), "utf8");
  const phrases = [
    ...expectedPhrases(frontierConfig, frontierPreset, nativeRules, nativeFragments, nativeOaths, sources),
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
