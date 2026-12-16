import { knownAmount } from "@/ui/utils/utils";
import { configManager, getBalance } from "@bibliothecadao/eternum";
import { type NativeFactStore, type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import { freeTroopSlot, type TroopSlot, troopSlots } from "@bibliothecadao/eternum/troop-stamina";
import { type ID, type ResourcesIds, TroopType, type TroopTier, getTroopResourceId } from "@bibliothecadao/types";

import { resolveArmyTroopAvailability } from "./army-creation-policy";

type Store = NativeFactStore;

/**
 * Whole troops of one kind a structure holds, as far as this client sees: an army takes whole troops, and troops it
 * cannot see can't join one.
 */
export const heldTroops = (store: Store, structureId: ID, resourceId: ResourcesIds, tick: number): number =>
  Math.floor(knownAmount(getBalance(structureId, resourceId, tick, store).balance) ?? 0);

/** What a new field army of one troop can take from a structure now. */
interface FieldArmyRoom {
  /** Whole troops of that kind on hand. */
  held: number;
  /** Its living field armies, each filling a slot. */
  armies: number;
  /** Its field army slots. */
  maxArmies: number;
  free: TroopSlot | undefined;
  /** The most troops of that tier one army can hold at its level. */
  cap: number;
}

export const readFieldArmyRoom = (
  store: Store,
  structure: NativeRows["Structure"],
  troop: { type: TroopType; tier: TroopTier },
  tick: number,
): FieldArmyRoom | null => {
  const id = safeInteger(structure.entity_id);
  const slots = troopSlots(store, structure, troop.type, tick);
  if (!slots) return null;
  const free = freeTroopSlot(slots);
  return {
    held: heldTroops(store, id, getTroopResourceId(troop.type, troop.tier), tick),
    armies: slots.filter((slot) => slot.explorerId !== 0n).length,
    maxArmies: slots.length,
    free,
    cap: configManager.getMaxArmySize(Number(structure.base.level), troop.tier),
  };
};

/** A structure raises another field army only while its living armies leave a slot free. */
export const hasFreeFieldArmySlot = (room: Pick<FieldArmyRoom, "armies" | "maxArmies">): boolean =>
  room.armies < room.maxArmies;

/** The most troops a new field army can take from the structure now: none without a free slot, else its troops up to the cap. */
export const fieldArmyTroops = (room: FieldArmyRoom): number =>
  hasFreeFieldArmySlot(room) ? resolveArmyTroopAvailability(room.held, room.cap) : 0;
