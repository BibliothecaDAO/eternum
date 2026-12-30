import {
  isSamePlot,
  castleStore,
  placesGain,
  readPlaceRules,
  readRealmBoard,
  type RealmPet,
  ResourceManager,
  storeHolds,
  type TileManager,
} from "@bibliothecadao/eternum";
import {
  type NativeFactChange,
  readRealmCart,
  safeInteger,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { BUILDINGS_CENTER, getProducedResource, type HexPosition, type ResourcesIds } from "@bibliothecadao/types";

import type { VillageLife } from "../terrain/village-lanes";

type RealmBuildings = ReturnType<TileManager["existingBuildings"]>;

export const changesVillageLife = (change: NativeFactChange, gameId: number, realmId: bigint): boolean => {
  switch (change.model) {
    case "Pet":
      return [change.previous, change.current].some((pet) => pet?.game_id === gameId && pet.home_id === realmId);
    case "Building":
    case "BuildingFacing":
    case "RealmResearch":
    case "RealmCart": {
      const row = change.current ?? change.previous;
      return row?.game_id === gameId && row.structure_id === realmId;
    }
    default:
      return false;
  }
};

export const readVillageLife = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  buildings: RealmBuildings,
  now: number,
): VillageLife => {
  const stores = new ResourceManager(store, safeInteger(realm.entity_id), realm.game_id);
  const rules = readPlaceRules(store, realm);
  const board = readRealmBoard(store, realm);

  return {
    realmId: safeInteger(realm.entity_id),

    plots: buildings.filter(isOnPlot).map(({ col, row, category, facing, paused }) => {
      const made = getProducedResource(category);
      const plot = { col, row, category };
      return {
        col,
        row,
        category,
        facing,
        paused,
        producing: !paused && made !== undefined && stores.isProducingAt(made, now),
        boost: placesGain(rules, board, plot),
        pets: board.pets.filter((pet) => isSamePlot(pet, plot)).map(appearance),
        full: (storeHolds(category) ?? []).some((resource) => isStoreFull(stores, resource, now)),
      };
    }),
    donkeys: gateDonkeys(store, realm, now),
  };
};

function gateDonkeys(store: NativeFactStore, realm: NativeRows["Structure"], now: number): number {
  const cart = readRealmCart(store, realm, now);
  if (!cart) return 0;
  const waiting = cart.waiting.reduce((sum, item) => sum + item.amount, 0n);
  const base = castleStore(store.require("BoardRules", { game_id: realm.game_id }), realm.base.level);
  if (waiting * 4n <= base) return 1;
  if (waiting * 2n <= base) return 2;
  return waiting <= base ? 3 : 4;
}

const isOnPlot = ({ col, row }: HexPosition): boolean => col !== BUILDINGS_CENTER[0] || row !== BUILDINGS_CENTER[1];

const isStoreFull = (stores: ResourceManager, resource: ResourcesIds, now: number): boolean =>
  stores.storeLimit(resource) !== undefined &&
  stores.balanceWithProduction(now, resource)?.hasReachedMaxCapacity === true;

function appearance({ id, kind, looks }: RealmPet) {
  return { id, kind, looks };
}
