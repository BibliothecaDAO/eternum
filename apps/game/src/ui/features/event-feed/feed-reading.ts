import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { type IconMeaning, resourceMeaning } from "@/ui/design-system/icon-meaning";

import { configManager, findGain, isAmbush, siteIdentity } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  buildingName,
  fightVerdict,
  formatCharge,
  formatGain,
  type RankedWords,
  resourceName,
  type ResourcesIds,
  scaledToUnits,
  type StructureType,
  VERDICT_WORDS,
} from "@bibliothecadao/types";

/**
 * A Feed row as Frontier's Feed draws it (owner, 26 October 2026: "in the feed I wanna see the player names even for
 * exploring"; option A): who did it, what they did and to what, what came of it, and what it paid.
 */
type FeedReading = ToldReading | OwnWords;

/** A story taken apart: who did it, what they did and to what, what came of it, and what it paid. */
export interface ToldReading {
  /** The player who acted: a fight's attacker, any other story's owner. */
  actor: string;
  /** The act after the name: "explored", "cleared", "attacked". */
  verb: string;
  /** What the act was done to or made: troops, an attribute, a building; a player; or a site, painted by its guard. */
  object?:
    | { name: RankedWords | string; icon?: IconMeaning }
    | { player: string; icon: IconMeaning }
    | { name: string; site: number };
  outcome?: { word: string; tone: "good" | "bad" | "neutral" };
  /** What it paid, as its story's rule writes it: a find under a unit pays nothing to show (findGain). */
  reward?: { amountText: string; icon: IconMeaning; name: string };
}

/**
 * A story this reading does not take apart, in its own words: who did it is its owner, a player; a story no player owns
 * (a season's end) has no one to name.
 */
type OwnWords =
  | {
      actor?: string;
      words: string;
      /** Where the words name the actor, as the story formatter wrote them (`ownerAt`); none where they do not. */
      named?: { at: number; length: number };
    }
  /** Words with a rank in them ("Battle II"), which never name the actor inside them. */
  | { actor?: string; words: RankedWords; named?: undefined };

const BUILDING_CHANGES: Record<string, string> = {
  Created: "built",
  Destroyed: "deleted",
  Paused: "paused",
  Resumed: "resumed",
};

/** One story, read for the Feed from the same payload and facts its words are written from. */
export const readFeedStory = (story: ProcessedStoryEvent, store: NativeFactStore): FeedReading => {
  const payload = story.storyPayload;
  const actor = actorOf(story);
  switch (story.story) {
    case "ExplorationReward": {
      const site = siteAt(payload.coord, store);
      return {
        actor,
        verb: site ? "found" : "explored",
        object: site && siteObject(site.entity_id, store),
        reward: paid(payload.resource_type, payload.amount, findGain),
      };
    }
    case "SitePayout": {
      const reward = payload.reward as { resource_type: unknown; amount: unknown } | null;
      return {
        actor,
        verb: "cleared",
        object: siteObject(payload.site_id, store, payload.category == null ? undefined : Number(payload.category)),
        reward: reward ? paid(reward.resource_type, reward.amount, formatGain) : undefined,
      };
    }
    case "BattleEvent": {
      if (isAmbush(payload)) return ownWords(story);
      const attacker = payload.attacker as Record<string, unknown>;
      const defender = payload.defender as Record<string, unknown>;
      const verdict = fightVerdict({ army: BigInt(String(attacker.after)), guard: BigInt(String(defender.after)) });
      return {
        actor,
        verb: "attacked",
        object:
          BigInt(String(defender.player)) === 0n
            ? siteObject(payload.defender_id, store)
            : { player: String(defender.player), icon: "military" },
        outcome: {
          word: VERDICT_WORDS[verdict],
          tone: verdict === "victory" ? "good" : verdict === "army-lost" ? "bad" : "neutral",
        },
      };
    }
    case "ExplorerCreateStory":
      return {
        actor,
        verb: "raised",
        object: {
          name: story.presentation.description ?? "an army",
          icon: troopMeaning({ category: String(payload.category), tier: String(payload.tier) }),
        },
      };
    case "TroopsTransferred":
      return {
        actor,
        verb: "moved",
        object: { name: `${formatCharge(scaledToUnits(BigInt(String(payload.amount ?? 0))))} troops` },
      };
    case "BuildingPaymentStory":
    case "BuildingPlacementStory": {
      const change = story.story === "BuildingPaymentStory" ? "Created" : String(payload.change);
      const verb = BUILDING_CHANGES[change];
      if (!verb) throw new Error(`Unknown building change ${change}`);
      return { actor, verb, object: { name: buildingName(Number(payload.category), true) } };
    }
    default:
      return ownWords(story);
  }
};

const ownWords = ({ owner, presentation }: ProcessedStoryEvent): OwnWords =>
  presentation.ranked
    ? { actor: playerOwner(owner), words: presentation.ranked.title }
    : { actor: playerOwner(owner), words: presentation.title, named: ownerNamed(presentation) };

/** A fight is its attacker's act; any other story its owner's. */
const actorOf = (story: ProcessedStoryEvent): string =>
  story.story === "BattleEvent"
    ? String((story.storyPayload.attacker as Record<string, unknown>).player)
    : String(story.owner ?? "0x0");

/** A story's owner when a player owns it: an address other than zero. */
const playerOwner = (owner: unknown): string | undefined => {
  const address = String(owner ?? "");
  return address.startsWith("0x") && BigInt(address) !== 0n ? address : undefined;
};

/** Where a story's words name its owner, as its formatter marked it. */
const ownerNamed = ({ ownerAt, owner }: ProcessedStoryEvent["presentation"]): OwnWords["named"] =>
  ownerAt === null || ownerAt === undefined || !owner ? undefined : { at: ownerAt, length: owner.length };

/** What a story paid, written by its rule; none when the rule writes nothing. */
const paid = (
  resource: unknown,
  amount: unknown,
  rule: (units: number | undefined) => string | null,
): ToldReading["reward"] => {
  const written = rule(scaledToUnits(BigInt(String(amount ?? 0))));
  if (written === null) return undefined;
  const id = Number(resource) as ResourcesIds;
  return { amountText: written, icon: resourceMeaning(id), name: resourceName(id, true) };
};

export const foundSite = (story: ProcessedStoryEvent, store: NativeFactStore): boolean =>
  story.story === "ExplorationReward" && siteAt(story.storyPayload.coord, store) !== undefined;

/** The site the revealed tile holds, as the game's facts keep it. */
const siteAt = (coord: unknown, store: NativeFactStore) => {
  const place = coord as { x: unknown; y: unknown; alt: unknown } | undefined;
  if (!place) return undefined;
  const [site] = store.sitesAt(configManager.getActiveGameId(), Number(place.x), Number(place.y), Boolean(place.alt));
  return site;
};

/** A site by its one name; the line paints it by its guard (useSiteBeastMeaning). */
const siteObject = (entityId: unknown, store: NativeFactStore, category?: StructureType): ToldReading["object"] => {
  const id = Number(entityId);
  return { name: siteIdentity(id, store, category).name, site: id };
};
