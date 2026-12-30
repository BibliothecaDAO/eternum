import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { keepLastReading } from "@/hooks/helpers/kept-reading";
import { useCallback } from "react";
import type { Tone } from "@/ui/design-system/kit/tone";
import { knownAmount } from "@/ui/utils/utils";
import { DEEP_PAYOUT_MODELS, type ExpeditionRules, ResourceManager, sharingStore } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { BuildingType, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { realmWait, type Stock } from "@/ui/design-system/kit/reasons";
import { madePerHour } from "./hud/army-order";
import { standingBuildings } from "./production/store-makers";
import { FRONTIER_STORES, STORE_KINDS, type StoreKind } from "./stores";

const AMBER_FILL_SHARE = 0.8;

/** One of the realm's stores as the strip and Production read it, in whole units; unknown is undefined. */
type RealmStore = {
  amount: number | undefined;
  limit: number | undefined;
  filled: number | undefined;
  perHour: number | undefined;
  castleOnly: boolean;
  /** Seconds until its next whole unit is in, counted from what has accrued since the last; none when it does not fill. */
  nextIn: number | undefined;
  /** Seconds until it is full at the current rate; 0 when full, none when it does not fill. */
  fullIn: number | undefined;
  tone: Tone;
};

export const readRealmStore = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  rules: ExpeditionRules,
  kind: StoreKind,
  clock: { now: number },
  manager = new ResourceManager(store, safeInteger(realm.entity_id), realm.game_id),
): RealmStore => {
  const stock = FRONTIER_STORES[kind].resource;
  const realmId = safeInteger(realm.entity_id);
  const sharing = sharingStore(stock).map((resource) => {
    const held = manager.balanceWithProduction(clock.now, resource);
    return {
      resource,
      balance: knownAmount(held?.balance),
      isFull: held?.hasReachedMaxCapacity,
      perHour: madePerHour(manager, resource, clock.now),
    };
  });
  const { balance, isFull, perHour } = sharing.find(({ resource }) => resource === stock)!;
  const rawLimit = manager.storeLimit(stock);
  const limit = rawLimit === undefined ? undefined : Number(rawLimit / RESOURCE_PRECISION_BIGINT);
  const full = limit !== undefined && isFull;
  const total = wholeUnits(sumKnown(sharing.map((shared) => shared.balance)));
  const filled = full ? limit : total === undefined ? undefined : Math.min(total, limit ?? total);
  const fillPerHour = sumKnown(sharing.map((shared) => shared.perHour));
  const fullIn = secondsUntilFull(filled, limit, fillPerHour);
  const nextIn = secondsUntilNextUnit(balance, { perHour, limit });
  const castleOnly =
    stock === ResourcesIds.Labor && standingBuildings(store, realmId, BuildingType.ResourceLabor) === 0;
  return {
    amount: wholeUnits(balance),
    limit,
    filled,
    perHour,
    castleOnly,
    nextIn,
    fullIn,
    tone: storeTone(filled, limit, fullIn),
  };
};

const sumKnown = (amounts: readonly (number | undefined)[]): number | undefined =>
  amounts.reduce<number | undefined>(
    (sum, amount) => (sum === undefined || amount === undefined ? undefined : sum + amount),
    0,
  );

const wholeUnits = (balance: number | undefined) => (balance === undefined ? undefined : Math.floor(balance));

/** What the stock holds with the part of a unit already made, until that part makes a whole one at the rate. */
const secondsUntilNextUnit = (
  held: number | undefined,
  { perHour, limit }: Pick<Stock, "perHour" | "limit">,
): number | undefined => {
  const wait = realmWait({ held, perHour, limit }, Math.floor(held ?? 0) + 1);
  return typeof wait === "number" ? wait : undefined;
};

const secondsUntilFull = (
  amount: number | undefined,
  limit: number | undefined,
  perHour: number | undefined,
): number | undefined => {
  if (amount === undefined || limit === undefined) return undefined;
  if (amount >= limit) return 0;
  if (perHour === undefined || perHour <= 0) return undefined;
  return Math.ceil(((limit - amount) / perHour) * 3_600);
};

export const nearFullShare = (amount: number | undefined, limit: number | undefined): number | undefined =>
  amount !== undefined && limit !== undefined && amount < limit
    ? Math.min(0.99, Math.floor((amount / limit) * 100) / 100)
    : undefined;

const storeTone = (amount: number | undefined, limit: number | undefined, fullIn: number | undefined): Tone => {
  if (fullIn === undefined) return "calm";
  if (fullIn === 0) return "amber";
  return amount !== undefined && limit !== undefined && limit > 0 && amount / limit >= AMBER_FILL_SHARE
    ? "amber"
    : "calm";
};

export const REALM_STORE_MODELS = [
  ...DEEP_PAYOUT_MODELS,
  "ResourceBalance",
  "ResourceProduction",
  "ResourceWeight",
  "BoardRules",
  "NatureRules",
  "PlaceRules",
  "RealmResearch",
  "ResearchRules",
  "Building",
  "StructureBuildings",
  "StructureBuildingsMore",
  "Pet",
  "PetRules",
  "Structure",
  "ExplorerTroops",
  "ArmyProgress",
  "TileOccupancy",
] as const;

/** The realm's four stores, as the strip, the Realm dot and Production read them; none without a realm. */
export const useRealmStores = (
  realm: NativeRows["Structure"] | null,
  rules: ExpeditionRules,
): Record<StoreKind, RealmStore> | null => {
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      realm ? readRealmStores(store, realm, rules, defaultTick) : null,
    [realm, rules],
  );
  return useTickSelection(REALM_STORE_MODELS, select);
};

export const readRealmStores = keepLastReading(
  (
    store: NativeFactStore,
    realm: NativeRows["Structure"],
    rules: ExpeditionRules,
    now: number,
  ): Record<StoreKind, RealmStore> => {
    const manager = new ResourceManager(store, safeInteger(realm.entity_id), realm.game_id);
    const readings = STORE_KINDS.map((kind) => [kind, readRealmStore(store, realm, rules, kind, { now }, manager)]);
    return Object.fromEntries(readings) as Record<StoreKind, RealmStore>;
  },
);
