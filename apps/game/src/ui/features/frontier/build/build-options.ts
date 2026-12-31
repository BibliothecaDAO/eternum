import {
  buildingCostRise,
  getBuildingCosts,
  buildingTypeTier,
  storeHolds,
  pastureCapForLevel,
  readPlaceRules,
  ResourceManager,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  BuildingType,
  buildingOpensAtLevel,
  FRONTIER_BUILDING_TYPES,
  getProducedResource,
  RESOURCE_PRECISION,
  ResourcesIds,
} from "@bibliothecadao/types";

import { buildingRate } from "../production/store-makers";
import { placeGainLine } from "./place-gain";
import { isTroopStore, madeStoreOf, storeMadeBy, type MadeResource } from "../stores";

/** What a Frontier building makes: what one of the realm's made stores holds. */
type Product = MadeResource;

const isProduct = (resource: ResourcesIds | undefined): resource is Product => madeStoreOf(resource) !== undefined;

export type BuildEffect =
  | { kind: "produces"; storage?: number; resource: Product; perHour: number | undefined }
  | { kind: "raises"; line: string }
  | { kind: "stores"; holds: readonly Product[]; adds: number | undefined }
  | { kind: "none" };

export type BuildGroup = "economy" | "army" | "places";

export const buildGroupOf = (category: BuildingType): BuildGroup => {
  if (storeHolds(category)) return "economy";
  const made = storeMadeBy(category);
  if (made === undefined) return "places";
  return isTroopStore(made) ? "army" : "economy";
};

export interface BuildOption {
  category: BuildingType;
  group: BuildGroup;
  opensAt: number;
  cap?: number;
  tier: number;
  cost: { resource: number; amount: number }[];
  /** How the price has risen: the copies already standing and what they multiply the base price by (1 with none). */
  rise: { standing: number; times: number };
  effect: BuildEffect;
  standing: "open" | { level: number };
  /** What it adds to the realm's wheat an hour, and the realm's wheat an hour once it stands (unknown while that is). */
  wheat: { change: number; after: number | undefined };
}

export const readBuildOptions = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  tick: number,
): BuildOption[] | undefined => {
  const wheat = new ResourceManager(store, safeInteger(realm.entity_id)).wheatPerHour(tick);
  const options: BuildOption[] = [];
  for (const category of FRONTIER_BUILDING_TYPES) {
    const cost = getBuildingCosts(safeInteger(realm.entity_id), store, category);
    if (cost === undefined) return undefined;
    const effect = readBuildingEffect(store, realm, category, tick);
    const change = wheatChange(effect);
    options.push({
      category,
      group: buildGroupOf(category),
      opensAt: buildingOpensAtLevel(category),
      cap: category === BuildingType.Pasture ? pastureCapForLevel(realm.base.level) : undefined,
      tier: buildingTypeTier(store, realm.game_id, realm.entity_id, category),
      cost,
      rise: buildingCostRise(safeInteger(realm.entity_id), category, store),
      effect,
      standing: buildingStanding(realm, category),
      wheat: { change, after: wheat === undefined ? undefined : wheat + change },
    });
  }
  return options;
};

const buildingStanding = (realm: NativeRows["Structure"], category: BuildingType): BuildOption["standing"] => {
  const minimum = buildingOpensAtLevel(category);
  return realm.base.level < minimum ? { level: minimum } : "open";
};

export const storageAdded = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  category: BuildingType,
): number | undefined => {
  const added = new ResourceManager(store, safeInteger(realm.entity_id)).storageOfOneMore(category, realm.base.level);
  return added === undefined ? undefined : Number(added) / RESOURCE_PRECISION;
};

const readBuildingEffect = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  category: BuildingType,
  tick: number,
): BuildEffect => {
  const held = storeHolds(category);
  if (held) return { kind: "stores", holds: held.filter(isProduct), adds: storageAdded(store, realm, category) };
  if (storeMadeBy(category) === undefined) {
    const line = placeGainLine(readPlaceRules(store, realm), category);
    return line === undefined ? { kind: "none" } : { kind: "raises", line };
  }
  const resource = getProducedResource(category);
  if (!isProduct(resource)) throw new Error(`Building ${category} makes nothing a Frontier realm stores`);
  const perSecond = buildingRate(store, realm, resource, tick);
  const storage = storageAdded(store, realm, category);
  return {
    kind: "produces",
    resource,
    ...(storage ? { storage } : {}),
    perHour: perSecond === undefined ? undefined : perSecond * 3600,
  };
};

/** A farm adds its wheat; nothing a building produces consumes any (armies pay theirs when they deploy). */
const wheatChange = (effect: BuildEffect): number =>
  effect.kind === "produces" && effect.resource === ResourcesIds.Wheat ? (effect.perHour ?? 0) : 0;
