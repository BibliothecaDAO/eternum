import { words } from "@/ui/design-system/kit/words";
import { buildingOutput } from "@/ui/shared/lib/building-output";
import { buildingOutputLevel, doctrineBps, getBuildingQuantity, readProductionPercent } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  BUILDINGS_CENTER,
  BuildingType,
  castleLaborScale,
  formatCount,
  formatRate,
  getNeighborHexes,
  RESOURCE_PRECISION,
  ResourcesIds,
} from "@bibliothecadao/types";

import { buildingForms } from "../build/building-names";
import { FRONTIER_STORES, madeStore, type MadeResource, storeBuilding, storeMadeBy } from "../stores";

/**
 * The buildings of a type standing on a realm, from its facts (the packed counts Blitz's tables read too). The castle's
 * own labor producer stands among the Workshops there, and is not one: no research raises it (construction.cairo).
 */
export const standingBuildings = (store: NativeFactStore, realmId: number, category: BuildingType): number => {
  const count = getBuildingQuantity(realmId, category, store);
  return category === BuildingType.ResourceLabor ? Math.max(0, count - 1) : count;
};

/** What all of a type's standing buildings make: their product and its rate a second. */
type BuildingsMake = { resource: MadeResource; perSecond: number };

/**
 * What every standing building of a type makes together, the one figure its card shows ("+25/min"). None for a type
 * that makes nothing stored, or while the realm's research is unknown (never the unresearched rate).
 */
export const buildingsMake = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  category: BuildingType,
  now: number,
): BuildingsMake | undefined => {
  const made = storeMadeBy(category);
  const resource = made === undefined ? undefined : FRONTIER_STORES[made].resource;
  const perSecond = resource === undefined ? undefined : standingRate(store, realm, resource, now);
  if (resource === undefined || perSecond === undefined) return undefined;
  return { resource, perSecond };
};

const plotKey = ({ col, row }: { col: number; row: number }) => `${col},${row}`;
const CASTLE_PLOT = plotKey({ col: BUILDINGS_CENTER[0]!, row: BUILDINGS_CENTER[1]! });

const standingRate = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  resource: MadeResource,
  now: number,
): number | undefined => {
  const category = storeBuilding(madeStore(resource));
  const plots = [...store.inGame("Building", realm.game_id)]
    .filter(({ structure_id }) => structure_id === realm.entity_id)
    .map((building) => ({ col: building.inner_col, row: building.inner_row, category: building.category }));
  const board = new Map(plots.map((plot) => [plotKey(plot), plot.category]));
  const standing = plots.filter((plot) => plot.category === category && plotKey(plot) !== CASTLE_PLOT);
  if (standing.length !== standingBuildings(store, safeInteger(realm.entity_id), category)) return undefined;
  const rates = standing.map(({ col, row }) =>
    buildingRate(
      store,
      realm,
      resource,
      now,
      getNeighborHexes(col, row).flatMap((beside) => board.get(plotKey(beside)) ?? []),
    ),
  );
  return rates.reduce<number | undefined>(
    (sum, rate) => (sum === undefined || rate === undefined ? undefined : sum + rate),
    0,
  );
};

export const buildingRate = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  resource: MadeResource,
  now: number,
  touching: readonly BuildingType[] = [],
): number | undefined => {
  const category = storeBuilding(madeStore(resource));
  const level = buildingOutputLevel(store, realm.game_id, realm.entity_id, category);
  const percent = readProductionPercent(store, realm.game_id, realm.entity_id, now);
  const doctrine = doctrineBps(store, realm.game_id, realm.entity_id, category);
  if (level === undefined || percent === undefined || doctrine === undefined) return undefined;
  const { total } = buildingOutput(store, realm, category, { level, touching });
  return (((total * (10_000 + doctrine)) / 10_000) * percent) / 100;
};

/**
 * What makes a store's rate, line by line, so its parts add up to the rate the card shows: the buildings standing with
 * their combined production, and for labor the castle's own producer (player, 25 October: "+17" counted a castle no screen
 * showed). None where no building stands and no castle makes it. While the realm's research is unknown, what each
 * building makes is too: its line says how many stand and nothing more, never the unresearched rate.
 */
export const storeMakerLines = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  resource: MadeResource,
  now: number,
): string[] => {
  const kind = madeStore(resource);
  const category = storeBuilding(kind);
  const count = standingBuildings(store, safeInteger(realm.entity_id), category);
  const together = standingRate(store, realm, resource, now);
  const standing = formatCount(count, buildingForms(category));
  const lines =
    count > 0 ? [together === undefined ? standing : words.storeMakers.buildings(standing, formatRate(together))] : [];
  if (resource === ResourcesIds.Labor) lines.push(words.storeMakers.castle(formatRate(castleLabor(store, realm, now))));
  return lines;
};

export const castleLabor = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  now: number,
): number | undefined => {
  const percent = readProductionPercent(store, realm.game_id, realm.entity_id, now);
  const rate = store.require("ResourceRule", { game_id: realm.game_id, resource_type: ResourcesIds.Labor }).realm_rate;
  const grown = Number(rate) * castleLaborScale(realm.base.level);
  return percent === undefined ? undefined : (grown / RESOURCE_PRECISION) * (percent / 100);
};
