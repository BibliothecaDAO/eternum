import { ResourcesIds } from "@bibliothecadao/types";
import type { NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { mapDay } from "../../utils/days";
import type { NativeFactStore } from "../native-fact-store";
import { seasonCalendar } from "./season-calendar";

export const REALM_CART_MODELS = ["RealmCart", "GameRegistry", "SliceRules"] as const;

export interface RealmCart {
  waiting: { resource: ResourcesIds; amount: bigint }[];
  lostAt: number;
}

export function readRealmCart(
  store: NativeFactStore,
  realm: Pick<NativeRows["Structure"], "game_id" | "entity_id">,
  timestamp: number,
): RealmCart | null {
  const cart = store.get("RealmCart", { game_id: realm.game_id, structure_id: realm.entity_id });
  const today = cart && mapDay(seasonCalendar(store, realm.game_id), timestamp);
  if (!cart || !today || cart.day !== BigInt(today.index)) return null;
  const waiting = [
    { resource: ResourcesIds.Wheat, amount: cart.wheat },
    { resource: ResourcesIds.Labor, amount: cart.labor },
  ].filter(({ amount }) => amount > 0n);
  return waiting.length > 0 ? { waiting, lostAt: today.end } : null;
}
