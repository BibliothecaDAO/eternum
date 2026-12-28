import { sharedWords, aspectName, DEEP_BEASTS, deepSites, type RankedWords, rankedText } from "@bibliothecadao/types";
import { accountAspect } from "../utils/army-opponents";
import { armyRelicKindName } from "../utils/army-relics";
import {
  beastOfPetKind,
  buildingName,
  fightVerdict,
  formatCharge,
  formatClockTime,
  formatExact,
  formatGain,
  guardedSiteKind,
  GuardSlot,
  guardSlotName,
  rankName,
  RealmLevels,
  resourceName,
  scaledToUnits,
  StructureType,
  troopName,
  TroopTier,
  type TroopType,
  VERDICT_WORDS,
} from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import { displayPlayerName, getStructureName, siteDisplayName, type PlayerNameResolver } from "../utils/entities";
import { readExpeditionRules } from "../utils/expeditions";
import { readFrontierBeast, siteFrontierBeast } from "../utils/frontier-beast";
import { Position } from "./position";
import { StoryEventSystemUpdate } from "./types";
import { configManager } from "../managers/config-manager";
import { feltEquals } from "../client/herald-http";
import { divideByPrecision } from "../utils/utils";
import { deliveryLandsAt } from "../utils/resource-arrivals";
import type { NativeStoryVariant } from "../../../../contracts/l3/world-native/schema/client.gen";
import { battleSidesOf, fightSidesOf, type BattleSide } from "./battle-sides";

type StoryEventIcon =
  | "realm"
  | "building"
  | "production"
  | "battle"
  | "resource"
  | "troop"
  | "prize"
  | "travel"
  | "alert"
  | "scroll";

export interface StoryEventPresentation {
  title: string;
  description?: string;
  /** The same title and description with their ranks as parts, where a story names a rank ("Battle II"). */
  ranked?: { title: RankedWords; description?: RankedWords };
  icon: StoryEventIcon;
  owner?: string | null;
  /**
   * Where the title names the story's owner (the index of `owner` in it), as the formatter wrote it; null where it names
   * them nowhere, though a word in it may read like their name (a player named "army" in "… to the army").
   */
  ownerAt?: number | null;
}

/** What a capture takes with the structure: what the structure owns (its armies, the deliveries bound for it) is the captor's. */
export const CAPTURE_AFTERMATH = "Its armies and deliveries went with it";

type StoryFormatter = (
  event: StoryEventSystemUpdate,
  payload: Record<string, unknown>,
  components?: NativeFactStore,
  resolvePlayerName?: PlayerNameResolver,
) => StoryEventPresentation;

/** A rank of I to V as a part of ranked words; undefined for none or one out of range. */
const rankOf = (rank: number | null): { rank: number } | undefined =>
  rank === null || rank < 1 || rank > 5 ? undefined : { rank };

/** A story worded with ranks in it: its plain title and description from the same ranked words. */
const rankedStory = (
  title: RankedWords,
  description: RankedWords | undefined,
  icon: StoryEventIcon,
): StoryEventPresentation => ({
  title: rankedText(title),
  description: description && rankedText(description),
  ranked: { title, description },
  icon,
});
/** What a story model other than StoryEvent's own variants reaches the feed as. */
type StoryEventModel = "BattleEvent" | "RaidEvent";

/** Historical stories remain readable after their commands retire from the current release. */
const archivedFormatters = {
  TradeCreated: (_event, payload) => {
    const order = payload.order as Record<string, unknown>;
    return {
      title: "Trade listed",
      description: `${resourceName(Number(order.offered_resource), false)} for ${resourceName(Number(order.requested_resource), false)}`,
      icon: "resource",
    };
  },
  TradeAccepted: (_event, payload) => ({
    title: "Trade filled",
    description: `${resourceAmount(payload.offered_amount, payload.offered_resource)} for ${resourceAmount(payload.requested_amount, payload.requested_resource)}`,
    icon: "resource",
  }),
  TradeCancelled: (_event, payload) => ({
    title: "Trade cancelled",
    description: `Trade ${formatNumber(payload.value) ?? sharedWords.unknown}`,
    icon: "resource",
  }),
  BankSwap: (_event, payload) => ({
    title: payload.buy ? "Bought at the bank" : "Sold at the bank",
    description: `${resourceAmount(payload.resource_amount, payload.resource_type)} for ${formatResourceAmount(payload.lords_amount) ?? sharedWords.unknown} ${sharedWords.lords}`,
    icon: "resource",
  }),
  BankLiquidity: (_, payload) => ({
    title: payload.add ? "Liquidity added" : "Liquidity withdrawn",
    description: `${resourceName(Number(payload.resource_type), false)} / Lords`,
    icon: "resource",
  }),
  FaithPointsClaimedStory: (_event, payload, components) => ({
    title: "Faith points earned",
    description: joinPieces([
      describeStructureName(payload.wonder_id, components),
      `+${formatNumber(payload.new_points) ?? sharedWords.unknown} (${formatNumber(payload.total_points) ?? sharedWords.unknown} in all)`,
    ]),
    icon: "prize",
  }),
  FaithPledged: (_event, payload, components) => ({
    title: "Faith given",
    description: `${describeStructureName(payload.structure_id, components) ?? sharedWords.unknown} → ${describeStructureName(payload.wonder_id, components) ?? sharedWords.unknown}`,
    icon: "realm",
  }),
  FaithRemoved: (_event, payload, components) => ({
    title: "Faith withdrawn",
    description: `${describeStructureName(payload.structure_id, components) ?? sharedWords.unknown} from ${describeStructureName(payload.wonder_id, components) ?? sharedWords.unknown}`,
    icon: "realm",
  }),
  TierBought: (event, payload, components, resolvePlayerName) => {
    const attribute = formatEnum(payload.attribute);
    const tier = rankOf(toNumber(payload.tier));
    const price = toNumber(payload.price);
    if (!attribute || !tier || price === null) throw new Error("Incomplete tier purchase story");
    const army = describeExplorer(payload.explorer_id, components, playerOf(event, components, resolvePlayerName));
    return rankedStory([`${attribute} `, tier], [`${army} · ${price} XP`], "scroll");
  },
  SkillPointSpent: (event, payload, components, resolvePlayerName) => {
    const choice = formatEnum(payload.choice);
    const point = toNumber(payload.point_rank);
    const stamina = toNumber(payload.stamina);
    const tier = rankOf(toNumber(payload.tier));
    const pointRank = rankOf(point);
    if (!choice || !pointRank || stamina === null || (choice !== "Stamina" && !tier))
      throw new Error("Incomplete skill point story");
    const army = describeExplorer(payload.explorer_id, components, playerOf(event, components, resolvePlayerName));
    return rankedStory(
      choice === "Stamina" || !tier ? [`Stamina +${stamina}`] : [`${choice} `, tier],
      [`${army} · `, pointRank, ` point · +${stamina} stamina`],
      "scroll",
    );
  },
} satisfies Record<string, StoryFormatter>;
export type ArchivedStoryVariant = keyof typeof archivedFormatters;

/**
 * One presentation for every story the chain can tell: each generated Story variant and each story model. A new
 * variant is a type error here until it has its line, so no story ever reaches the feed as raw fields.
 */
const formatters: Record<NativeStoryVariant | StoryEventModel | ArchivedStoryVariant, StoryFormatter> = {
  ...archivedFormatters,
  ExplorationReward: (event, payload, components, resolvePlayerName) => {
    const site = discoveredSite(payload, components);
    return {
      title: site
        ? findLine(
            `${siteDisplayName(site.id)} found`,
            `${playerOf(event, components, resolvePlayerName)} found ${siteDisplayName(site.id)}`,
            payload,
            isFrontier(components),
          )
        : findLine(
            "Explored",
            `${playerOf(event, components, resolvePlayerName)} explored`,
            payload,
            isFrontier(components),
          ),
      description: joinPieces([
        site?.kind,
        describeExplorer(payload.explorer_id, components, playerOf(event, components, resolvePlayerName)),
        "Reveal",
      ]),
      icon: "resource",
    };
  },
  SpireDiscovered: (event, payload, components, resolvePlayerName) => ({
    title: findLine(
      "Dormant spire found",
      `${playerOf(event, components, resolvePlayerName)} found a dormant spire`,
      payload,
      isFrontier(components),
    ),
    description: joinPieces([
      describeExplorer(payload.explorer_id, components, playerOf(event, components, resolvePlayerName)),
      "Reveal",
    ]),
    icon: "prize",
  }),
  StructureCapturedStory: (event, payload, components, resolvePlayerName) => {
    const category = readStructure(event.entityId, components)?.base.category;
    const carriesAssets = category !== undefined && category !== StructureType.DeepSite;
    return {
      title:
        deepCaptureLine(event.entityId, payload, components, resolvePlayerName) ??
        [
          `${nameOwner(payload.new_owner, components, resolvePlayerName) ?? "Someone"} took ${subjectOf(event.entityId, components)} from ${
            isViewer(payload.previous_owner, event.viewerAddress)
              ? "you"
              : (nameOwner(payload.previous_owner, components, resolvePlayerName) ?? "its holder")
          }`,
          carriesAssets && toBigIntSafe(payload.previous_owner) ? CAPTURE_AFTERMATH : null,
        ]
          .filter(Boolean)
          .join(". "),
      icon: "battle",
    };
  },
  BlitzFinalized: () => ({ title: "Blitz finalized", icon: "scroll" }),
  SitePayout: (event, payload, components, resolvePlayerName) => {
    const category = toNumber(payload.category);
    if (category === null || payload.reward === undefined) throw new Error("Incomplete site payout story");
    const label = guardedSiteKind(category, siteBeast(payload.site_id, components));
    const reward =
      payload.reward === null ? "No resource reward" : formatResourceList([payload.reward], isFrontier(components));
    if (!reward) throw new Error("Incomplete site resource reward");
    const siteId = toNumber(payload.site_id);
    if (siteId === null) throw new Error("Site payout story names no site");
    const player = playerOf(event, components, resolvePlayerName);
    const cleared = isViewer(event.ownerAddress, event.viewerAddress ?? null)
      ? `${siteDisplayName(siteId)} cleared`
      : `${player} cleared ${siteDisplayName(siteId)}`;
    return {
      title: cleared,
      description: joinPieces([label, describeExplorer(payload.explorer_id, components, player), reward]),
      icon: "prize",
    };
  },
  SiteUsed: (event, payload, components, resolvePlayerName) => {
    const benefit = payload.benefit as Record<string, unknown> | undefined;
    const well = benefit?.Well !== undefined ? toNumber(benefit.Well) : undefined;
    const title =
      benefit?.Shrine !== undefined
        ? sharedWords.shrineUsedLine
        : benefit?.ShrinePoint !== undefined
          ? sharedWords.shrineUsed
          : well !== undefined && well !== null
            ? sharedWords.wellUsedLine(formatExact(well))
            : null;
    if (title === null) throw new Error("Incomplete site use story");
    return {
      title,
      description: describeExplorer(payload.explorer_id, components, playerOf(event, components, resolvePlayerName)),
      icon: "scroll",
    };
  },
  RelicCollected: (event, payload, components, resolvePlayerName) => {
    const kind = formatEnum(payload.kind);
    const outcome = formatEnum(payload.outcome);
    const found = rankOf(toNumber(payload.found_rank));
    const previous = rankOf(toNumber(payload.previous_rank));
    const result = rankOf(toNumber(payload.result_rank));
    const kindLabel = kind ? armyRelicKindName(kind) : undefined;
    if (!kindLabel || !outcome || !found || !result) throw new Error("Incomplete relic story");
    const army = describeExplorer(payload.explorer_id, components, playerOf(event, components, resolvePlayerName));
    if (outcome === "ExtendedActive") {
      return rankedStory([`${kindLabel} `, result, " extended"], [`${army} · time added to the active relic`], "prize");
    }
    if (outcome === "ReplacedActive" && previous) {
      return rankedStory(
        ["Active ", `${kindLabel} `, previous, " ended"],
        [`${army} · `, result, " carried unused"],
        "scroll",
      );
    }
    if (outcome === "DiscardedActive") {
      return rankedStory([`${kindLabel} `, found, " lost"], [`${army} · active `, result, " continues"], "scroll");
    }
    if (outcome === "Merged" && previous) {
      return rankedStory(
        [`${kindLabel} `, result, " forged"],
        [`${army} · `, previous, " + ", found, " → ", result],
        "prize",
      );
    }
    if (outcome === "Replaced" && previous) {
      return rankedStory([`${kindLabel} `, result, " replaced"], [`${army} · `, previous, " → ", result], "prize");
    }
    if (outcome === "Discarded") {
      return rankedStory([`${kindLabel} `, found, " lost"], [`${army} · kept `, result], "scroll");
    }
    return rankedStory([`${kindLabel} `, result, " collected"], [army], "prize");
  },
  PetFreed: (event, payload, components, resolvePlayerName) => {
    const { name } = beastOfPetKind(Number(payload.kind));
    return {
      title: sharedWords.petFreedLine(name),
      description: describeExplorer(payload.explorer_id, components, playerOf(event, components, resolvePlayerName)),
      icon: "prize",
    };
  },
  GiftSealBought: (event, payload, components, resolvePlayerName) => {
    const id = toNumber(payload.id);
    if (id === null) throw new Error("Incomplete gift seal story");
    return {
      title: isViewer(event.ownerAddress, event.viewerAddress ?? null)
        ? `${sharedWords.ancientSeal.one} gift bought`
        : `${playerOf(event, components, resolvePlayerName)} bought a ${sharedWords.ancientSeal.one} gift`,
      description: `${sharedWords.ancientSeal.one} gift ready to share`,
      icon: "prize",
    };
  },
  LordsWithdrawn: (event, payload, components, resolvePlayerName) => {
    const amount = toNumber(payload.amount);
    if (amount === null) throw new Error("Incomplete LORDS withdrawal story");
    // Another player's withdrawal names them: the story's owner is the withdrawing account.
    return {
      title: isViewer(event.ownerAddress, event.viewerAddress ?? null)
        ? "LORDS withdrawn"
        : `${playerOf(event, components, resolvePlayerName)} withdrew LORDS`,
      description: `${formatCharge(amount)} LORDS to wallet`,
      icon: "prize",
    };
  },
  RealmCreatedStory: (event, payload, components, resolvePlayerName) => {
    const coord = isFrontier(components) ? undefined : formatCoord(payload.coord);
    const ownerLabel = nameOwner(event.ownerAddress, components, resolvePlayerName);
    const realm = describeStructureName(event.entityId, components);
    return {
      // Another player's realm, which this client never synced, is told by its settler.
      title: realm ? `${realm} created` : `${ownerLabel ?? "Someone"} created a Realm`,
      description: joinPieces([
        realm && ownerLabel ? `Created by ${ownerLabel}` : undefined,
        coord ? `at ${coord}` : undefined,
      ]),
      icon: "realm",
    };
  },
  BuildingPlacementStory: (event, payload, components, resolvePlayerName) => {
    const building = formatBuildingCategory(payload.category, components) ?? "Building";
    const status = describeBuildingStatus(payload);
    const at = describeEntity(event.entityId, components);
    const player = playerOf(event, components, resolvePlayerName);
    return {
      title: at
        ? `${building} ${status} at ${at}`
        : status === "built"
          ? `${player} built ${withArticle(building)}`
          : `${player}'s ${building} ${status}`,
      icon: "building",
    };
  },
  // Paid in the same transaction as the building it pays for: the same action, told by the same title.
  BuildingPaymentStory: (event, payload, components, resolvePlayerName) => {
    const cost = formatResourceList(payload.cost, isFrontier(components));
    const building = formatBuildingCategory(payload.category, components) ?? "Building";
    const at = describeEntity(event.entityId, components);
    return {
      title: at
        ? `${building} built at ${at}`
        : `${playerOf(event, components, resolvePlayerName)} built ${withArticle(building)}`,
      description: cost ? `Paid ${cost}` : undefined,
      icon: "building",
    };
  },
  ProductionStory: (event, payload, components, resolvePlayerName) => {
    const receivedId = toNumber(payload.received_resource_type);
    const amount = formatResourceAmount(payload.received_amount);
    const cost = formatResourceList(payload.cost, isFrontier(components));
    const made = receivedId !== null ? resourceName(receivedId, isFrontier(components)) : "Resource";
    const started =
      receivedId !== null
        ? resourceAmount(payload.received_amount, receivedId, isFrontier(components))
        : `${amount} ${made}`;
    const at = describeEntity(event.entityId, components);
    return {
      title: at
        ? `${made} production started at ${at}`
        : `${playerOf(event, components, resolvePlayerName)} started ${made} production`,
      description: joinPieces([amount ? started : undefined, cost ? `for ${cost}` : undefined]),
      icon: "production",
    };
  },
  StructureLevelUpStory: (event, payload, components, resolvePlayerName) => {
    const level = toNumber(payload.new_level);
    const realm =
      describeEntity(event.entityId, components) ?? `${playerOf(event, components, resolvePlayerName)}'s realm`;
    return {
      title: `${realm} became ${level !== null ? describeLevel(level) : "stronger"}`,
      icon: "building",
    };
  },
  BattleEvent: (event, payload, store, resolvePlayerName) => {
    const { attacker, defender } = battleSidesOf(payload);
    const { army, guard } = fightSidesOf(payload);
    const frontier = isFrontier(store);
    const attackerName = nameFightParticipant(attacker.player, payload.attacker_id, store, resolvePlayerName);
    const defenderName = nameFightParticipant(defender.player, payload.defender_id, store, resolvePlayerName);
    const outcome = frontier
      ? VERDICT_WORDS[fightVerdict({ army: army.after, guard: guard.after })]
      : battleOutcome(
          { name: attackerName, standing: attacker.after > 0n },
          { name: defenderName, standing: defender.after > 0n },
        );
    // A beast guarding an ownerless Frontier site fights as its species ("Troll"), never the troop row the chain keeps.
    const forces = (value: Record<string, unknown>, entityId: unknown) =>
      (frontier && toBigIntSafe(value.player) === 0n
        ? foughtBeast(entityId, value.category, store)?.name
        : undefined) ?? describeTroopKind(value, frontier);
    const side = (label: string, value: BattleSide, entityId: unknown) => [
      `${label} forces: ${forces(value, entityId)} [ ${formatUnitAmount(value.before)} ]`,
      `${label} losses: ${formatResourceAmount(value.before - value.after)}`,
      `${label} Troops Left: ${formatResourceAmount(value.after)}`,
    ];
    const place = (value: BattleSide, entityId: unknown, name: string | undefined) =>
      describeEntity(entityId, store) ?? (frontier && toBigIntSafe(value.player) === 0n ? name : "Army");
    const sides = `${attackerName ?? "Attacker"} vs ${defenderName ?? "Defender"}`;
    // The viewer's own loss leads: who won is then plain, and the army it cost is what they need to read.
    const lost = frontier ? null : lostArmyLine(payload, event.viewerAddress ?? null);
    return {
      title: lost ? `${lost} · ${sides}` : `${sides} · ${outcome}`,
      description: joinPieces([
        `Attacker [${attackerName}]: ${place(attacker, payload.attacker_id, attackerName)}`,
        `Defender [${defenderName}]: ${place(defender, payload.defender_id, defenderName)}`,
        ...side("Attacker", attacker, payload.attacker_id),
        ...side("Defender", defender, payload.defender_id),
        `Outcome: ${outcome}`,
      ]),
      icon: "battle",
    };
  },
  RaidEvent: (_, payload, components) => ({
    title: `Raid on ${subjectOf(payload.structure_id, components)} ${payload.success ? "succeeded" : "repelled"}`,
    description: payload.success ? formatResourceList(payload.requested_loot, isFrontier(components)) : "Nothing taken",
    icon: "battle",
  }),
  // Either end may be a structure or an army; one no longer in the store is left unsaid rather than guessed.
  ResourceTransferStory: (event, payload, components) => {
    const destination = describeEntity(payload.to_entity_id, components);
    const source = describeEntity(payload.from_entity_id, components);
    const minted = payload.is_mint === true;
    return {
      title: minted
        ? `Resources minted${destination ? ` at ${destination}` : ""}`
        : `Resources sent${destination ? ` to ${destination}` : ""}`,
      description: joinPieces([
        source && !minted ? `from ${source}` : undefined,
        formatResourceList(payload.resources, isFrontier(components)),
        formatLanding(event.timestamp, payload.travel_time),
      ]),
      icon: "resource",
    };
  },
  ResourceBurnStory: (event, payload, components, resolvePlayerName) => {
    const at = describeEntity(event.entityId, components);
    return {
      title: at ? `Resources spent at ${at}` : `${playerOf(event, components, resolvePlayerName)} spent resources`,
      description: formatResourceList(payload.resources, isFrontier(components)),
      icon: "resource",
    };
  },
  ResourceReceiveArrivalStory: (event, payload, components, resolvePlayerName) => ({
    title: `${formatResourceList(payload.resources, isFrontier(components)) ?? "Resources"} arrived at ${
      describeEntity(event.entityId, components) ?? `${playerOf(event, components, resolvePlayerName)}'s realm`
    }`,
    icon: "resource",
  }),
  GuardAddStory: (event, payload, components, resolvePlayerName) => {
    const at = describeEntity(payload.structure_id ?? event.entityId, components);
    return {
      title: at
        ? `${at}'s ${formatSlotLabel(payload.slot) ?? "guard"} reinforced`
        : `${playerOf(event, components, resolvePlayerName)} reinforced the ${formatSlotLabel(payload.slot) ?? "guard"}`,
      description: describeTroops(payload, "+", isFrontier(components)),
      icon: "troop",
    };
  },
  GuardDeleteStory: (event, payload, components, resolvePlayerName) => {
    const at = describeEntity(payload.structure_id ?? event.entityId, components);
    return {
      title: at
        ? `${at}'s ${formatSlotLabel(payload.slot) ?? "guard"} removed`
        : `${playerOf(event, components, resolvePlayerName)} removed the ${formatSlotLabel(payload.slot) ?? "guard"}`,
      icon: "troop",
    };
  },
  ExplorerCreateStory: (event, payload, components, resolvePlayerName) => {
    const at = describeEntity(payload.structure_id ?? event.entityId, components);
    return {
      title: at ? `Army raised at ${at}` : `${playerOf(event, components, resolvePlayerName)} raised an army`,
      description: describeTroops(payload, "", isFrontier(components)),
      icon: "troop",
    };
  },
  ExplorerAddStory: (event, payload, components, resolvePlayerName) => {
    const army = nameArmy(payload.explorer_id, components);
    return {
      title: army ? `${army} reinforced` : `${playerOf(event, components, resolvePlayerName)} reinforced an army`,
      description: describeTroops(payload, "+", isFrontier(components)),
      icon: "troop",
    };
  },
  ExplorerDeleteStory: (event, payload, components, resolvePlayerName) => {
    const army = nameArmy(payload.explorer_id, components);
    return {
      title: army ? `${army} deleted` : `${playerOf(event, components, resolvePlayerName)} deleted an army`,
      icon: "troop",
    };
  },
  TroopsTransferred: (event, payload, components, resolvePlayerName) => {
    const source = describeArmy(payload.source, event, components);
    const target = describeArmy(payload.target, event, components);
    if (source.name && target.name)
      return {
        title: `Troops moved: ${source.name} → ${target.name}`,
        description: troopCount(payload.amount),
        icon: "troop",
      };
    // An army or a structure this client never synced is told by its player: what moved, and between what.
    const side = ({ name, guard }: { name: string | null; guard: string | null }) =>
      name ?? (guard ? `the ${guard}` : "an army");
    const between =
      !source.guard && !target.guard && !source.name && !target.name
        ? "between armies"
        : `from ${side(source)} to ${side(target)}`;
    return {
      title: `${playerOf(event, components, resolvePlayerName)} moved ${troopCount(payload.amount).toLowerCase()} ${between}`,
      icon: "troop",
    };
  },
};

/** Whether a story has its line; one that does not (a variant retired from the enum) is never presented raw. */
export const hasStoryPresentation = (storyType: string): boolean => Object.hasOwn(formatters, storyType);

export function buildStoryEventPresentation(
  event: StoryEventSystemUpdate,
  components?: NativeFactStore,
  resolvePlayerName?: PlayerNameResolver,
): StoryEventPresentation {
  if (!hasStoryPresentation(event.storyType)) throw new Error(`No presentation for story ${event.storyType}`);
  const formatter = formatters[event.storyType as keyof typeof formatters];
  // The owner's name is written as a mark first, so where the title names them is the formatter's word, not a guess.
  const marked: PlayerNameResolver = (address) =>
    isOwner(address, event.ownerAddress) ? OWNER_MARK : (resolvePlayerName?.(address) ?? null);
  const base = formatter(event, event.storyPayload ?? {}, components, marked);
  const owner = nameOwner(event.ownerAddress, components, resolvePlayerName) ?? null;
  const ownerAt = base.title.indexOf(OWNER_MARK);
  const unmark = (text: string) => text.replaceAll(OWNER_MARK, owner ?? "");
  const unmarkWords = (words: RankedWords) => words.map((part) => (typeof part === "string" ? unmark(part) : part));
  return {
    ...base,
    title: unmark(base.title),
    description: base.description === undefined ? undefined : unmark(base.description),
    ranked: base.ranked && {
      title: unmarkWords(base.ranked.title),
      description: base.ranked.description && unmarkWords(base.ranked.description),
    },
    owner,
    ownerAt: ownerAt === -1 ? null : ownerAt,
  };
}

/** A private-use character, which no name or word holds, standing for the owner's name while a story is worded. */
const OWNER_MARK = "\u{F0000}";

/** Whether an address is the story's owner: a player, never the zero address. */
function isOwner(address: unknown, owner: unknown): boolean {
  const player = toBigIntSafe(address);
  return player !== null && player !== 0n && player === toBigIntSafe(owner);
}

const isFrontier = (store: NativeFactStore | undefined): boolean =>
  store !== undefined && readExpeditionRules(store, configManager.getActiveGameId()) !== null;

function formatBuildingCategory(value: unknown, store: NativeFactStore | undefined): string | undefined {
  const numeric = toNumber(value);
  if (numeric === null) {
    const label = formatEnum(value);
    return label ?? undefined;
  }
  return buildingName(numeric, isFrontier(store));
}

/** What each change a placement story carries (the contract's BuildingChange) reads as. */
const BUILDING_STATUS: Record<string, "built" | "deleted" | "paused" | "resumed"> = {
  Created: "built",
  Destroyed: "deleted",
  Paused: "paused",
  Resumed: "resumed",
};

/**
 * What a story is about, a structure or an army, as `describeEntity` names it; "a structure" once the store no longer
 * holds it (every caller passes a structure's id). Never an id.
 */
function subjectOf(structureId: unknown, components?: NativeFactStore): string {
  return describeEntity(structureId, components) ?? "a structure";
}

/** A realm's level by its name ("a City"); a level past the realm ladder by its number. */
function describeLevel(level: number): string {
  return level in RealmLevels ? `a ${rankName(level)}` : `level ${formatExact(level)}`;
}

function describeTroops(payload: Record<string, unknown>, sign: "+" | "", frontier: boolean): string | undefined {
  const amount = formatResourceAmount(payload.amount) ?? formatNumber(payload.amount ?? null) ?? undefined;
  const troops = describeTroopKind(payload, frontier);
  return amount ? `${sign}${amount}${troops ? ` ${troops}` : ""}` : troops;
}

function describeTroopKind(
  troops: Record<string, unknown>,
  frontier: boolean,
  scaled: bigint | null = amountToBigInt(troops.amount),
): string | undefined {
  const category = formatEnum(troops.category);
  if (!category || !(category in sharedWords.frontierTroopNames)) return category ?? undefined;
  return troopName(
    category as TroopType,
    (formatEnum(troops.tier) as TroopTier | null) ?? TroopTier.T1,
    frontier,
    scaled === null ? undefined : scaledToUnits(scaled),
  );
}

function describeBuildingStatus(payload: Record<string, unknown>) {
  const status = BUILDING_STATUS[formatEnum(payload.change) ?? ""];
  if (!status) throw new Error("Incomplete building placement story");
  return status;
}

/** A troop transfer's side: its guard slot's word for a guard, and its name when this client can name it. */
function describeArmy(
  value: unknown,
  event: StoryEventSystemUpdate,
  components?: NativeFactStore,
): { guard: string | null; name: string | null } {
  if (!value || typeof value !== "object") throw new Error("Missing troop transfer participant");
  const army = value as Record<string, unknown>;
  if (army.Explorer !== undefined) return { guard: null, name: nameArmy(army.Explorer, components) };
  if (!army.Guard || typeof army.Guard !== "object") throw new Error("Unknown troop transfer participant");
  const guard = army.Guard as Record<string, unknown>;
  const slot = formatSlotLabel(guard.slot) ?? "guard";
  const home = describeEntity(guard.structure_id ?? event.entityId, components);
  return { guard: slot, name: home ? `${home}'s ${slot}` : null };
}

/**
 * The player a story belongs to, by the client's one name rule: what names a structure or an army this client never
 * synced (another player's, in a game whose sync is scoped to the viewer's own ground).
 */
function playerOf(
  event: StoryEventSystemUpdate,
  components?: NativeFactStore,
  resolvePlayerName?: PlayerNameResolver,
): string {
  return nameOwner(event.ownerAddress, components, resolvePlayerName) ?? "Someone";
}

/** "a Hut", "an Archery range". */
function withArticle(noun: string): string {
  if (/[^s]s$/.test(noun)) return noun;
  return `${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`;
}

type StructureRow = NonNullable<ReturnType<typeof readStructure>>;

function readStructure(structureId: unknown, components?: NativeFactStore) {
  const entityId = toBigIntSafe(structureId);
  if (!components || entityId === null) return undefined;
  try {
    return components.get("Structure", { game_id: configManager.getActiveGameId(), entity_id: BigInt(entityId) });
  } catch {
    return undefined;
  }
}

function readExplorer(explorerId: unknown, components?: NativeFactStore) {
  const entityId = toBigIntSafe(explorerId);
  if (!components || entityId === null) return undefined;
  try {
    return components.get("ExplorerTroops", {
      game_id: configManager.getActiveGameId(),
      explorer_id: BigInt(entityId),
    });
  } catch {
    return undefined;
  }
}

/** The structure's name alone, undefined when native store has no row: a story never prints a raw entity id. */
function describeStructureName(structureId: unknown, components?: NativeFactStore): string | undefined {
  const structure = readStructure(structureId, components);
  return structure && components ? structureDisplayName(components, structure) : undefined;
}

function structureDisplayName(components: NativeFactStore, structure: StructureRow): string {
  return getStructureName(structure, components).name;
}

function describeExplorer(explorerId: unknown, components?: NativeFactStore, player?: string): string {
  return nameArmy(explorerId, components) ?? (player ? `${player}'s army` : "Army");
}

function nameArmy(explorerId: unknown, components?: NativeFactStore): string | null {
  const explorer = readExplorer(explorerId, components);
  const home = describeStructureName(explorer?.owner, components);
  if (!home) return null;
  const troops = !isFrontier(components) && explorer ? describeTroopKind(explorer.troops, false, null) : undefined;
  return `${home} ${troops ?? "army"}`;
}

function describeEntity(entityId: unknown, components?: NativeFactStore): string | undefined {
  const structureName = describeStructureName(entityId, components);
  if (structureName) return structureName;
  return readExplorer(entityId, components) ? describeExplorer(entityId, components) : undefined;
}

function formatResourceList(value: unknown, frontier: boolean): string | undefined {
  const entries = normalizeResourceEntries(value);
  if (!entries.length) return undefined;
  return entries
    .map(({ id, amount }) => {
      const formatted = formatResourceAmount(amount);
      return formatted ? `${resourceName(id, frontier)} ×${formatted}` : resourceName(id, frontier);
    })
    .join(", ");
}

function normalizeResourceEntries(value: unknown): Array<{ id: number; amount: unknown }> {
  if (!value) return [];
  const raw = Array.isArray(value)
    ? value
    : typeof value === "object" && value && "values" in value
      ? (value as { values: unknown }).values
      : [];

  if (!Array.isArray(raw)) return [];

  return raw
    .map((entry) => {
      if (Array.isArray(entry) && entry.length >= 2) {
        const [id, amount] = entry;
        const numericId = toNumber(id);
        return numericId === null ? null : { id: numericId, amount };
      }
      if (typeof entry === "object" && entry !== null) {
        const objectEntry = entry as Record<string, unknown>;
        const id = toNumber(objectEntry.resource_type ?? objectEntry.resource ?? objectEntry["0"]);
        const amount = objectEntry.amount ?? objectEntry["1"];
        return id === null ? null : { id, amount };
      }
      return null;
    })
    .filter((value): value is { id: number; amount: unknown } => value !== null);
}

function formatUnitAmount(value: unknown): string | undefined {
  const formatted = formatResourceAmount(value);
  if (formatted) return formatted;
  const fallback = formatNumber(value);
  return fallback ?? undefined;
}

function formatEnum(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 1) {
      return entries[0][0];
    }
  }
  return undefined;
}

/** Contract coordinates read as the map's normalized coordinates, the ones every tile panel shows. */
function formatCoord(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const coord = value as Record<string, unknown>;
  const x = toNumber(coord.x);
  const y = toNumber(coord.y);
  if (x === null || y === null) return undefined;
  const normalized = Position.fromContract({ x, y }).getNormalized();
  return `(${normalized.x}, ${normalized.y})`;
}

function formatNumber(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    return formatCharge(value);
  }
  if (typeof value === "bigint") {
    return formatCharge(Number(value));
  }
  if (typeof value === "string") {
    if (value.startsWith("0x")) {
      try {
        return BigInt(value).toString();
      } catch {
        return value;
      }
    }
    const numeric = Number(value);
    if (!Number.isNaN(numeric)) {
      return formatCharge(numeric);
    }
    try {
      return BigInt(value).toString();
    } catch {
      return value;
    }
  }
  return `${value}`;
}

function toNumber(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    if (value.startsWith("0x")) {
      try {
        return Number(BigInt(value));
      } catch {
        return null;
      }
    }
    const parsed = Number(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value === "bigint") {
    const asNumber = Number(value);
    return Number.isFinite(asNumber) ? asNumber : null;
  }
  return null;
}

function amountToBigInt(value: unknown): bigint | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return BigInt(Math.trunc(value));
  }
  if (typeof value === "string") {
    try {
      return value.startsWith("0x") ? BigInt(value) : BigInt(value);
    } catch {
      return null;
    }
  }
  return null;
}

function joinPieces(parts: Array<string | undefined>): string | undefined {
  const filtered = parts.filter((part): part is string => Boolean(part));
  return filtered.length ? filtered.join(" · ") : undefined;
}

function toBigIntSafe(value: unknown): bigint | null {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    try {
      return BigInt(Math.trunc(value));
    } catch {
      return null;
    }
  }
  if (typeof value === "string") {
    try {
      return BigInt(value);
    } catch {
      return null;
    }
  }
  return null;
}

/** Whether an address is the player the story is told to. */
function isViewer(address: unknown, viewerAddress: string | null): boolean {
  const player = toBigIntSafe(address);
  return player !== null && player !== 0n && viewerAddress !== null && player === BigInt(viewerAddress);
}

/** A number of troops, one troop or many ("1 troop", "1,000 troops"). */
function troopCount(amount: unknown): string {
  const count = formatResourceAmount(amount);
  if (count === undefined) return "Some troops";
  return `${count} ${count === "1" ? "troop" : "troops"}`;
}

function formatResourceAmount(amount: unknown): string | undefined {
  const bigIntAmount = amountToBigInt(amount);
  if (bigIntAmount === null) return undefined;
  return formatCharge(scaledToUnits(bigIntAmount));
}

function resourceAmount(amount: unknown, resource: unknown, frontier = false): string {
  const scaled = amountToBigInt(amount);
  const units = scaled === null ? undefined : scaledToUnits(scaled);
  return `${formatResourceAmount(amount) ?? sharedWords.unknown} ${resourceName(Number(resource), frontier, units)}`;
}

function formatSlotLabel(value: unknown): string | undefined {
  const numeric = toNumber(value);
  const label = formatEnum(value);
  const slot = numeric ?? (label ? GuardSlot[label as keyof typeof GuardSlot] : undefined);
  if (slot === undefined) return undefined;
  if (!(slot in GuardSlot)) throw new Error(`Invalid guard slot: ${String(value)}`);
  const name = guardSlotName(slot as GuardSlot);
  return name;
}

/**
 * When a delivery's goods land, by the rule the chain lands them (deliveryLandsAt): at the end of the delivery tick
 * its road ends in, not when the road ends. A story is history, so it says the clock time. An instant transfer has no
 * road and nothing to say.
 */
function formatLanding(sentAtMs: number, travelSeconds: unknown): string | undefined {
  const road = toNumber(travelSeconds);
  if (road === null || road === 0) return undefined;
  return `lands at ${formatClockTime(deliveryLandsAt(Math.floor(sentAtMs / 1000), road))}`;
}

/**
 * A fight's outcome as every surface shows it, whole, decided as the contract decides its winner (combat.cairo's
 * `battle_winner` and its guard branch): the side left standing when the other has no troops wins; both standing is
 * a draw; neither is both falling. The event's `winner_id` is not read: it records the winner as a home structure, a
 * guarded structure or an attacking structure depending on who attacked whom.
 */
/**
 * What a find gave, as every reader writes it (the feed's story, the day log, the reveal's rise): its gain from one
 * unit up ("+12"), and nothing below one, so a find under a unit says no amount at all (owner, 26 October: "djizus
 * explored", not "under 1 Labor"). Unknown is "—". The one rule for a find's amount; every reader asks it.
 */
export const findGain = (units: number | undefined): string | null =>
  units !== undefined && units < 1 ? null : formatGain(units);

/**
 * A find as the feed tells it: what was done and what it gave, "Explored: +100 Labor"; under a unit, who did it and
 * nothing more, "djizus explored" (findGain). Not where (the map shows it), nor an explore's points, a grant that never
 * changes (the voice rule "A find says what it gave").
 */
const findLine = (found: string, foundBy: string, payload: Record<string, unknown>, frontier: boolean): string => {
  const scaled = amountToBigInt(payload.amount);
  const units = scaled === null ? undefined : scaledToUnits(scaled);
  return findGain(units) === null
    ? foundBy
    : `${found}: ${findGain(units)} ${resourceName(Number(payload.resource_type), frontier, units)}`;
};

/** The viewer's side of a fight, when it fell: "Army lost: 1,000 Knights". Null when it stood, or is not theirs. */
const lostArmyLine = (payload: Record<string, unknown>, viewer: string | null): string | null => {
  const { attacker, defender } = battleSidesOf(payload);
  const side = [attacker, defender].find((entry) => feltEquals(entry.player, viewer));
  if (!side || side.after !== 0n) return null;
  const troops = formatExact(divideByPrecision(Number(side.before)));
  return `Army lost: ${troops} ${describeTroopKind(side, false, side.before) ?? "troops"}`;
};

function battleOutcome(attacker: { name?: string; standing: boolean }, defender: { name?: string; standing: boolean }) {
  if (attacker.standing && !defender.standing) return `${attacker.name ?? "Attacker"} wins`;
  if (defender.standing && !attacker.standing) return `${defender.name ?? "Defender"} wins`;
  return attacker.standing ? "Draw" : "Both sides fall";
}

/**
 * The one way a story names an owner: the ownerless address reads as Neutral, an address goes to the client's
 * resolver, then the chain name (the registration fallback reads as none), then the shortened address; anything
 * else is a structure id and reads by its name.
 */
function nameOwner(
  owner: unknown,
  components?: NativeFactStore,
  resolvePlayerName?: PlayerNameResolver,
): string | undefined {
  if (owner === undefined || owner === null) return undefined;
  if (typeof owner === "string" && owner.startsWith("0x")) return displayPlayerName(owner, resolvePlayerName?.(owner));
  return components ? (describeStructureName(owner, components) ?? undefined) : undefined;
}

function deepCaptureLine(
  siteId: unknown,
  payload: Record<string, unknown>,
  components?: NativeFactStore,
  resolvePlayerName?: PlayerNameResolver,
): string | undefined {
  const id = toBigIntSafe(siteId);
  const game_id = configManager.getActiveGameId();
  const site = components && id !== null ? components.get("DeepSite", { game_id, entity_id: id }) : undefined;
  const kind = site && deepSites.find((candidate) => candidate.id === site.kind);
  if (!components || !kind) return undefined;
  const taker = accountAspect(components, game_id, toBigIntSafe(payload.new_owner));
  const fromBeast = !toBigIntSafe(payload.previous_owner);
  const holder = fromBeast ? undefined : accountAspect(components, game_id, toBigIntSafe(payload.previous_owner));
  if (taker === undefined || (!fromBeast && holder === undefined)) return undefined;
  const player = nameOwner(payload.new_owner, components, resolvePlayerName) ?? "";
  const line =
    holder === undefined
      ? sharedWords.deepCaptureLines.slew(aspectName(taker), DEEP_BEASTS[kind.family].name, kind.name)
      : sharedWords.deepCaptureLines.seized(aspectName(taker), kind.name, aspectName(holder));
  return `${player} ${line}`;
}

function foughtBeast(siteId: unknown, category: unknown, store?: NativeFactStore) {
  const id = toNumber(siteId);
  const site =
    id === null ? undefined : store?.get("ExpeditionSite", { game_id: configManager.getActiveGameId(), entity_id: id });
  return store && site && siteFrontierBeast(store, site, (formatEnum(category) as TroopType | null) ?? undefined);
}

/** Encounter identity survives cleared guards and removed occupancy. */
function siteBeast(entityId: unknown, store?: NativeFactStore) {
  const id = toNumber(entityId);
  return store && id !== null ? readFrontierBeast(store, configManager.getActiveGameId(), id) : undefined;
}

/**
 * A battle's side: its recorded owner, or, for an ownerless Frontier site, the site by its one name (siteDisplayName),
 * the name its map label, its receipt and its clear's story give it. It needs only the site's id, so a site this client
 * has not synced is named the same.
 */
function nameFightParticipant(
  owner: unknown,
  entityId: unknown,
  store?: NativeFactStore,
  resolvePlayerName?: PlayerNameResolver,
): string | undefined {
  const siteId = toNumber(entityId);
  if (toBigIntSafe(owner) === 0n && siteId !== null && isFrontier(store)) return siteDisplayName(siteId);
  return nameOwner(owner, store, resolvePlayerName);
}

/**
 * The revealed tile's retained site, not an army's later position or a guess from the reward: its id, which names it
 * (siteDisplayName), and its kind as Frontier words it ("Troll", "Dark fey Rift").
 */
function discoveredSite(
  payload: Record<string, unknown>,
  store?: NativeFactStore,
): { id: number; kind: string } | undefined {
  if (!store || !payload.coord || typeof payload.coord !== "object") return undefined;
  const coord = payload.coord as Record<string, unknown>;
  const col = toNumber(coord.x);
  const row = toNumber(coord.y);
  if (col === null || row === null) return undefined;
  const [site] = store.sitesAt(configManager.getActiveGameId(), col, row, coord.alt === true);
  if (!site) return undefined;
  return { id: Number(site.entity_id), kind: guardedSiteKind(site.category, siteBeast(site.entity_id, store)) };
}
