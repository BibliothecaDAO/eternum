import { type AspectId, type RankedWords } from "@bibliothecadao/types";
import { realmMeaning } from "@/ui/design-system/domain-icon-meaning";
import { realmPaintingKind } from "@/ui/design-system/home-icons";

import { realmOrderAspect } from "@bibliothecadao/eternum";
import type { FrontierSpecies } from "../structures/frontier-beast";
import { beastMeaning, mineMeaning, structureMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import {
  NEUTRAL_OWNER_NAME,
  StructureType,
  TROOP_TYPES,
  structureName,
  frontierSiteName,
  formatExact,
  type TroopType,
} from "@bibliothecadao/types";

import { ownerTint } from "@/three/ui/map-tints";
import type { UiColor } from "@/three/ui/ui-node";
import type { SeatSide, Side } from "@/tokens";
import { sideOf } from "@/utils/entity-ownership";

import type { ArmyData, StructureInfo } from "../types";

/**
 * To a watching viewer, whose a thing is in place of its relation's colour (`watchedSide`, entity-ownership.ts): its
 * player's seat colour and initial, written in `ink`; nobody's in grey, with no initial.
 */
export interface PlateWatched {
  /** The player's seat in the game's order; null for nobody's. */
  seat: number | null;
  colour: string;
  mark: { letter: string; ink: "dark" | "light" } | null;
}

export const isLastToFall = (plate: MapPlate): boolean =>
  plate.kind === "army" || (plate.guards ?? []).filter(({ count }) => count > 0).length <= 1;

export const plateAtZero = (plate: MapPlate): MapPlate =>
  plate.kind === "army"
    ? { ...plate, troops: { ...plate.troops, count: 0 } }
    : { ...plate, guards: plate.guards?.map((guard) => ({ ...guard, count: 0 })) ?? null };

export const plateTint = ({ relation, watched }: { relation: Side; watched?: PlateWatched }): UiColor =>
  ownerTint(watched ?? relation);

/** A troop stack: a guard slot, or an army's troops. Its painting is its type and tier (`knight-t2`). */
export interface PlateTroops {
  type: "archer" | "knight" | "paladin";
  tier: 1 | 2 | 3 | null;
  count: number;
  beast?: FrontierSpecies;
  /** A guard slot's stamina, when it is known: a structure's plate, opened, draws it. */
  stamina?: StaminaBar;
}

/** An army's plate: its owner over its troops and stamina; opened, the realm it comes from. */
export interface ArmyPlate {
  kind: "army";
  relation: Side;
  owner: string;
  ownerAspect?: AspectId;
  homeName: string;
  troops: PlateTroops;
  /** Its stamina; absent when it is not known. */
  stamina?: StaminaBar;
  /** It fought and is on its battle cooldown: the map keeps its label in view (`keep`, map-plate-layout). */
  inBattle?: boolean;
  /** Whose it is to a watching viewer; absent while the viewer plays. */
  watched?: PlateWatched;
  crest?: AspectId;
}

/**
 * A structure's plate: whose it is, its name and its guard; for a camp or a rift, its lore name and guard. Opened: its
 * guard slots, the troops on their way to it, and for a camp or a rift its owner, its kind and what it holds.
 */
export interface StructurePlate {
  kind: "structure";
  relation: Side;
  /** Whose it is; empty while its owner's name is unknown. */
  owner: string;
  ownerAspect?: AspectId;
  /** The standing guard species, shown as the title above its strength. */
  beast?: string;
  /** A realm's or a hyperstructure's own name; else its kind's ("Camp", "Rift"). */
  name: string;
  /** Whether `name` is the place's own, set as a title, rather than its kind's. */
  named: boolean;
  /** A site's name, as its holder and every list read it (siteDisplayName); absent for a realm or a Hyperstructure. */
  place?: string;
  /** What taking it gives, said in words: "1,200 Essence", "50 Labor"; a Shrine's point, "[III] +1". */
  reward?: RankedWords | string;
  /** The same as an amount of a unit, for a mark that shows it (the lab's icon study). */
  holding?: { amount: number; unit: string };
  /**
   * Guard slots in slot order; empty when it stands undefended. Null where the game grants no guard slots and it holds
   * none (a Frontier realm: nobody can attack it), so its plate has no guard row.
   */
  guards: PlateTroops[] | null;
  /** Troops on their way to it (the player's own reinforcements), soonest first, at most three. */
  arrivals: { troops: PlateTroops; secondsLeft: number }[];
  /** Its guard fought and is on its battle cooldown: the map keeps its label in view (`keep`, map-plate-layout). */
  inBattle?: boolean;
  /** Its kind's painting, drawn only as the pin of a plate with no room. */
  icon: IconMeaning;
  crest?: AspectId;
  distance?: number;
  /** Whose it is to a watching viewer; absent while the viewer plays. */
  watched?: PlateWatched;
}

/**
 * The guards a structure has to tell its plate: none where the game grants no guard slots and it holds none (a Frontier
 * realm, which nobody can attack), so its plate has no guard row; else its guards, empty when it stands undefended.
 */
export const guardsToTell = <T>(guards: T[], gameHasGuardSlots: boolean): T[] | undefined =>
  guards.length > 0 || gameHasGuardSlots ? guards : undefined;

/** What taking a camp or a rift gives: an amount of a unit ("Essence", "Labor"). */
export type PlateReward = { amount: number; unit: string } | { label: RankedWords | string };

const rewardText = (reward: PlateReward | undefined): RankedWords | string | undefined => {
  if (!reward) return undefined;
  if ("label" in reward) return reward.label;
  return reward.amount > 0 ? `${formatExact(reward.amount)} ${reward.unit}` : undefined;
};

const rewardHolding = (reward: PlateReward | undefined): { amount: number; unit: string } | undefined =>
  reward && "amount" in reward && reward.amount > 0 ? reward : undefined;

export type MapPlate = ArmyPlate | StructurePlate;

export const standsAtFeet = (plate: MapPlate): boolean => {
  if (plate.watched) return false;
  if (plate.kind === "army") return plate.troops.tier === null;
  return plate.beast !== undefined && plate.crest === undefined && plate.distance === undefined;
};

/**
 * An owner as the manager names it, through the one name rule (readPlayerName); nobody's thing is the neutral side's.
 * The plate never makes a player's name.
 */
const ownerOf = (owner: { address: bigint; ownerName: string }) =>
  owner.address === 0n ? NEUTRAL_OWNER_NAME : owner.ownerName.trim();

/** A watched side as the plate draws it: the seat's colour, and its player's initial where the seat and a name are known. */
export const plateWatched = (side: SeatSide | null | undefined, owner: string): { watched?: PlateWatched } => {
  if (!side) return {};
  const letter = owner.trim().charAt(0).toUpperCase();
  return {
    watched: {
      seat: side.seat,
      colour: side.colour,
      mark: side.seat === null || !letter ? null : { letter, ink: side.ink },
    },
  };
};

export const plateTroopType = (category: string | null | undefined): PlateTroops["type"] => {
  switch (category) {
    case "Archer":
      return "archer";
    case "Paladin":
      return "paladin";
    default:
      return "knight";
  }
};

export const plateTroopCategory = (type: PlateTroops["type"]): TroopType => {
  const category = TROOP_TYPES.find((candidate) => candidate.toLowerCase() === type);
  if (!category) throw new Error(`Unknown troop type ${type}`);
  return category;
};

const tierOf = (tier: number | string, frontier: boolean): PlateTroops["tier"] => {
  if (frontier) return null;
  const value = typeof tier === "number" ? tier : Number(tier.replace(/^T/, ""));
  return value === 3 ? 3 : value === 2 ? 2 : 1;
};

export const plateTroopMeaning = (troops: PlateTroops): IconMeaning =>
  `${troops.type}-t${troops.tier ?? 1}` as IconMeaning;

/**
 * Whether a structure's plate tells its guards' stamina. A standing Frontier site's guards (a ruin, a Troll camp, beasts,
 * a rift: `siteKind`) never move or explore, so their stamina tells nothing (owner, 30 October 2026: "we can drop the
 * stamina bar for enemies in frontier"); every other structure's guards keep it (owner, 19 October: "we do need to see
 * army stamina on structure hover"), as every army's plate does.
 */
export const tellsGuardStamina = (structure: Pick<StructureInfo, "siteKind">): boolean =>
  structure.siteKind === undefined;

/** A named structure's kinds: a realm and a hyperstructure carry their own names; the rest are named by their kind. */
const NAMED: ReadonlySet<StructureType> = new Set([StructureType.Realm, StructureType.Hyperstructure]);

export const buildStructurePlate = (
  structure: Pick<
    StructureInfo,
    | "entityId"
    | "structureName"
    | "structureType"
    | "mineKind"
    | "isMine"
    | "isAlly"
    | "owner"
    | "guardArmies"
    | "incomingTroopArrivals"
    | "frontierBeast"
    | "level"
    | "hasWonder"
    | "realmOrder"
    | "realmAspect"
    | "realmSkin"
    | "battleTimerLeft"
  > & { watched?: SeatSide | null; frontier: boolean },
  nowSeconds = 0,
  reward?: PlateReward,
): StructurePlate => {
  const named = NAMED.has(structure.structureType) && structure.structureName.trim().length > 0;
  const guards =
    structure.guardArmies
      ?.filter((guard) => guard.count > 0)
      .toSorted((a, b) => a.slot - b.slot)
      .map((guard) => ({
        type: plateTroopType(guard.category),
        tier: tierOf(guard.tier, structure.frontier),
        count: guard.count,
        ...(structure.frontierBeast ? { beast: structure.frontierBeast.beast } : {}),
        ...(guard.stamina && guard.stamina.max > 0 ? { stamina: guard.stamina } : {}),
      })) ?? null;
  const realmAspect = realmOrderAspect(structure.realmOrder, structure.realmAspect);
  return {
    kind: "structure",
    relation: sideOf(structure),
    owner: ownerOf(structure.owner),
    beast: structure.frontierBeast?.name,
    name: named
      ? structure.structureName.trim()
      : structure.frontier && structure.mineKind == null
        ? frontierSiteName(structure.structureType, structure.frontierBeast)
        : structureName(structure.structureType, structure.mineKind ?? undefined),
    named,
    // A site's name as its holder and every list read it (siteDisplayName, through the manager): the plate never makes one.
    place: named ? undefined : structure.structureName.trim() || undefined,
    reward: rewardText(reward),
    holding: rewardHolding(reward),
    icon: structure.frontierBeast
      ? beastMeaning(structure.frontierBeast.beast)
      : structure.structureType === StructureType.Mine && structure.mineKind !== undefined
        ? mineMeaning(structure.mineKind)
        : structure.structureType === StructureType.Realm
          ? realmMeaning(
              structure.level,
              structure.hasWonder,
              structure.realmSkin !== undefined ? realmPaintingKind(structure.realmSkin, realmAspect) : undefined,
              realmAspect,
            )
          : structureMeaning(structure.structureType),
    guards,
    ...(inBattle(structure.battleTimerLeft) ? { inBattle: true } : {}),
    ...plateWatched(structure.watched, ownerOf(structure.owner)),
    arrivals: (structure.incomingTroopArrivals ?? [])
      .map((arrival) => ({
        troops: {
          type: plateTroopType(arrival.troopType),
          tier: tierOf(arrival.troopTier, structure.frontier),
          count: arrival.count,
        },
        secondsLeft: Math.max(0, Number(arrival.arrivesAt) - nowSeconds),
      }))
      .toSorted((a, b) => a.secondsLeft - b.secondsLeft)
      .slice(0, 3),
  };
};

export const buildArmyPlate = (
  army: Pick<
    ArmyData,
    | "entityId"
    | "isMine"
    | "owner"
    | "category"
    | "tier"
    | "troopCount"
    | "currentStamina"
    | "maxStamina"
    | "battleTimerLeft"
  > & {
    isAlly?: boolean;
    watched?: SeatSide | null;
    frontier: boolean;
    aspect: AspectId | null;
  },
  homeName: string,
  /** The stamina one explore costs: a segment of its bar. */
  perExplore: number,
): ArmyPlate => ({
  kind: "army",
  relation: sideOf(army),
  owner: ownerOf(army.owner),
  homeName,
  troops: { type: plateTroopType(army.category), tier: tierOf(army.tier, army.frontier), count: army.troopCount },
  stamina:
    army.currentStamina === undefined || army.maxStamina <= 0
      ? undefined
      : {
          current: Math.max(0, Math.min(army.maxStamina, army.currentStamina)),
          max: army.maxStamina,
          perExplore,
        },
  ...(inBattle(army.battleTimerLeft) ? { inBattle: true } : {}),
  ...plateWatched(army.watched, ownerOf(army.owner)),
  ...(army.aspect !== null ? { crest: army.aspect, ownerAspect: army.aspect } : {}),
});

/**
 * Its troops fought and are still on their battle cooldown (the time its manager keeps left on it): it is under attack,
 * or attacking.
 */
const inBattle = (battleTimerLeft: number | undefined): boolean => (battleTimerLeft ?? 0) > 0;

/**
 * Guard slots in the order an attacker meets them: the contract attacks the highest occupied slot first, slot zero last
 * (`GuardState::next`, contracts/l3/world-native/src/logic/guards.cairo). Slots come in slot order, empty ones left out.
 */
export const attackOrder = (guards: readonly PlateTroops[]): PlateTroops[] => [...guards].reverse();
