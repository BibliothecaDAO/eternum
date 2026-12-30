import { buildablePlotCount, computeExploreFoodCosts, getBuildingCosts } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { BUILDINGS_CENTER, buildingOpensAtLevel, BuildingType, ResourcesIds } from "@bibliothecadao/types";

import { realmWait } from "@/ui/design-system/kit/reasons";
import type { WheatNeed } from "@/ui/design-system/kit/words";
import { readDeployPlan } from "../deploy/deploy-plan";
import { realmStock } from "../hud/army-order";
import { ARMY_MODELS, type DockArmy, readDockArmies } from "../hud/dock-armies";
import { buildingsMake, standingBuildings } from "../production/store-makers";
import { REALM_STORE_MODELS } from "../realm-stores";

export const FARM = BuildingType.ResourceWheat;

const A_FEW = 1 / 4;
const STANDING = { alongside: 0, reveals: 0 } as const;

interface WheatFacts {
  store: NativeFactStore;
  realm: NativeRows["Structure"];
  clock: { now: number; defaultTick: number };
}

export const WHEAT_NEED_MODELS = [...ARMY_MODELS, ...REALM_STORE_MODELS] as const;

export const readWheatNeed = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  clock: WheatFacts["clock"],
): WheatNeed | undefined => {
  const facts = { store, realm, clock };
  const armies = readDockArmies(store, safeInteger(realm.entity_id), clock.defaultTick);
  const isMidDay = armies.length > 0;
  const level = isMidDay ? wheatForTheArmies(facts, armies) : wheatForTheReady(facts);
  const farm = level && readFarmStanding(facts);
  if (!level || !farm) return undefined;
  return level === "low" && isMidDay && farm.kind !== "payable" ? undefined : { level, farm };
};

const wheatForTheArmies = (
  { store, realm, clock }: WheatFacts,
  armies: readonly DockArmy[],
): WheatNeed["level"] | undefined => {
  const wheat = realmStock(store, safeInteger(realm.entity_id), ResourcesIds.Wheat, clock.defaultTick).held;
  if (wheat === undefined) return undefined;
  const tiles = armies.map(({ troopsFact }) => computeExploreFoodCosts(troopsFact).wheatPayAmount);
  if (tiles.every((tile) => tile > wheat)) return "out";
  const fullBars = armies.map(({ stamina }, at) =>
    stamina === undefined ? 0 : tiles[at]! * Math.floor(stamina.max / stamina.perExplore),
  );
  return fullBars.some((bar) => bar > wheat) ? "low" : undefined;
};

const wheatForTheReady = ({ store, realm, clock }: WheatFacts): WheatNeed["level"] | undefined => {
  const troops = readDeployPlan(store, realm, clock)?.troops;
  if (!troops) return undefined;
  const ready = Math.min(troops.atHome, troops.cap);
  const sent = troops.raise.paysFor(STANDING);
  if (sent === 0) return "out";
  return sent < ready * A_FEW ? "low" : undefined;
};

const readFarmStanding = ({ store, realm, clock }: WheatFacts): WheatNeed["farm"] | undefined => {
  const realmId = safeInteger(realm.entity_id);
  const costs = getBuildingCosts(realmId, store, FARM);
  if (costs === undefined) return undefined;
  const isOpen = realm.base.level >= buildingOpensAtLevel(FARM) && hasFreePlot(store, realm);
  const short = costs
    .map(({ resource, amount }) => ({ stock: realmStock(store, realmId, resource, clock.defaultTick), amount }))
    .filter(({ stock, amount }) => (stock.held ?? 0) < amount);
  if (isOpen && short.length === 0) return { kind: "payable" };
  const count = standingBuildings(store, realmId, FARM);
  if (count > 0) {
    const perSecond = buildingsMake(store, realm, FARM, clock.now)?.perSecond;
    return perSecond === undefined ? undefined : { kind: "standing", count, perSecond };
  }
  const waits = short.map(({ stock, amount }) => realmWait(stock, amount));
  if (!isOpen || !waits.every((wait) => typeof wait === "number")) return undefined;
  return { kind: "waiting", seconds: Math.max(...waits) };
};

const hasFreePlot = (store: NativeFactStore, realm: NativeRows["Structure"]): boolean => {
  const built = [...store.inGame("Building", realm.game_id)].filter(
    ({ structure_id, inner_col, inner_row }) =>
      structure_id === realm.entity_id && !(inner_col === BUILDINGS_CENTER[0] && inner_row === BUILDINGS_CENTER[1]),
  );
  return built.length < buildablePlotCount(realm.base.level);
};
