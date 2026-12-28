import {
  isSamePlot,
  placeLiking,
  placesAround,
  placesGain,
  readPlaceRules,
  readRealmBoard,
  realmAspect,
  waitingPet,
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
    case "PondFish":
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
  const rules = readPlaceRules(store, realm.game_id);
  const board = readRealmBoard(store, realm);
  const waiting = waitingPet(board);
  return {
    realmId: safeInteger(realm.entity_id),
    aspect: realmAspect(store, realm),
    waiting: waiting && appearance(waiting),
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
        boost: placesAround(rules, board, plot).reduce((sum, around) => sum + placesGain(rules, around), 0),
        affinity: placeLiking(rules, board, plot),
        pets: board.pets.filter((pet) => isSamePlot(pet, plot)).map(appearance),
        full: (storeHolds(category) ?? []).some((resource) => isStoreFull(stores, resource, now)),
      };
    }),
    cart: readRealmCart(store, realm, now) !== null,
  };
};

const isOnPlot = ({ col, row }: HexPosition): boolean => col !== BUILDINGS_CENTER[0] || row !== BUILDINGS_CENTER[1];

const isStoreFull = (stores: ResourceManager, resource: ResourcesIds, now: number): boolean =>
  stores.storeLimit(resource) !== undefined &&
  stores.balanceWithProduction(now, resource)?.hasReachedMaxCapacity === true;

function appearance({ id, kind, looks }: RealmPet) {
  return { id, kind, looks };
}
