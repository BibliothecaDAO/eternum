import {
  isSamePlot,
  placeFill,
  placeLiking,
  type PlaceFill,
  placesAround,
  placesGain,
  readPlaceRules,
  readRealmBoard,
  waitingPet,
  type RealmPet,
  ResourceManager,
  storeHolds,
  type TileManager,
} from "@bibliothecadao/eternum";
import { readRealmCart, safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { BUILDINGS_CENTER, type HexPosition, type ResourcesIds } from "@bibliothecadao/types";

import type { VillageLife } from "../terrain/village-lanes";

type RealmBuildings = ReturnType<TileManager["existingBuildings"]>;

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
    waiting: waiting && appearance(waiting),
    plots: buildings.filter(isOnPlot).map(({ col, row, category, facing, paused }) => {
      const plot = { col, row, category };
      return {
        col,
        row,
        category,
        facing,
        paused,
        boost: placesAround(rules, board, plot).reduce((sum, around) => sum + placesGain(rules, around), 0),
        affinity: placeLiking(rules, board, plot),
        fill: fillShare(placeFill(rules, board, plot)),
        pets: board.pets.filter((pet) => isSamePlot(pet, plot)).map(appearance),
        full: (storeHolds(category) ?? []).some((resource) => isStoreFull(stores, resource, now)),
      };
    }),
    cart: readRealmCart(store, realm, now) !== null,
  };
};

const fillShare = (fill: PlaceFill | undefined): number => (fill?.rooms ? fill.taken / fill.rooms : 0);

const isOnPlot = ({ col, row }: HexPosition): boolean => col !== BUILDINGS_CENTER[0] || row !== BUILDINGS_CENTER[1];

const isStoreFull = (stores: ResourceManager, resource: ResourcesIds, now: number): boolean =>
  stores.storeLimit(resource) !== undefined &&
  stores.balanceWithProduction(now, resource)?.hasReachedMaxCapacity === true;

function appearance({ id, kind, looks }: RealmPet) {
  return { id, kind, looks };
}
