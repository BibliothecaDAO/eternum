import type { Reason } from "@/ui/design-system/kit/reasons";
import { realmShortfall } from "@/ui/design-system/kit/reasons";
import type { Price } from "@/ui/design-system/kit/price-faces";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { realmPerHour } from "@/ui/features/frontier/hud/army-order";
import { resourcePriceKind } from "@/ui/design-system/kit/price-faces";
import { buildingOutput } from "@/ui/shared/lib/building-output";
import { knownAmount } from "@/ui/utils/utils";
import {
  buildingLine,
  castleForBuilding,
  configManager,
  getBalance,
  getBuiltCopies,
  ResourceManager,
  raisedBuilding,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  BLITZ_BUILDING_TYPES,
  BLITZ_MINE_TROOPS,
  buildingName,
  type BuildingType,
  getProducedResource,
  rankName,
  type RealmLevels,
  resourceName,
  type ResourcesIds,
} from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

type Realm = NativeRows["Structure"];

export type LineLevel = { building: BuildingType; copies: number; perSecond: number; order?: { left: number } };

const isOrdered = (troop: ResourcesIds): boolean => (configManager.getRecipeInputs(troop, false) ?? []).length > 0;

export type Raise = { to: BuildingType; prices: (Price & { short: boolean })[]; short?: Reason };

export const castleItWaitsFor = (realm: Realm, building: BuildingType): number | undefined => {
  const castle = castleForBuilding(building);
  return realm.base.level < castle ? castle : undefined;
};

export const closedLevelRefusal = (realm: Realm, building: BuildingType): Refusal | undefined => {
  const castle = castleItWaitsFor(realm, building);
  return castle === undefined ? undefined : { reason: { kind: "failed", line: words.requiresRank(rankName(castle)) } };
};

export const readLine = (store: NativeFactStore, realm: Realm, first: BuildingType, tick: number): LineLevel[] =>
  buildingLine(first).map((building) => {
    const realmId = safeInteger(realm.entity_id);
    const copies = getBuiltCopies(realmId, building, store);
    const made = getProducedResource(building)!;
    const perSecond = copies * buildingOutput(store, realm, building, null).total;
    if (!isOrdered(made)) return { building, copies, perSecond };
    const left = new ResourceManager(store, realmId).productionData(made, tick)?.outputRemaining ?? 0;
    return { building, copies, perSecond: left > 0 ? perSecond : 0, order: { left } };
  });

export const lineName = (first: BuildingType): string => {
  const troop = BLITZ_MINE_TROOPS[first];
  if (troop) return words.buildingLine.mines(resourceName(troop, false));
  if (buildingLine(first).length > 1) return words.buildingLine.army(resourceName(getProducedResource(first), false));
  return buildingName(first, false);
};

const topLevel = (): number => Math.max(...BLITZ_BUILDING_TYPES.map((first) => buildingLine(first).length));

const levelOf = (line: readonly BuildingType[], index: number): number => topLevel() - (line.length - 1 - index);

const opened = (castle: RealmLevels, lines: readonly BuildingType[]): number[] => [
  ...new Set(
    lines.flatMap((first) => {
      const line = buildingLine(first);
      return line.flatMap((building, index) => (castleForBuilding(building) === castle ? [levelOf(line, index)] : []));
    }),
  ),
];

export const castleOpens = (castle: RealmLevels): string | undefined => {
  const mines = opened(
    castle,
    BLITZ_BUILDING_TYPES.filter((first) => BLITZ_MINE_TROOPS[first] !== undefined),
  );
  const armies = opened(
    castle,
    BLITZ_BUILDING_TYPES.filter((first) => BLITZ_MINE_TROOPS[first] === undefined),
  );
  if (mines.length > 0 && armies.length > 0 && mines.join() === armies.join()) return words.buildingLine.opens(mines);
  if (mines.length > 0) return words.buildingLine.opensMines(mines);
  if (armies.length > 0) return words.buildingLine.opensArmies(armies);
  return undefined;
};

export const readRaise = (
  store: NativeFactStore,
  realm: Realm,
  { building, copies }: LineLevel,
  tick: number,
): Raise | undefined => {
  const to = raisedBuilding(building);
  if (to === undefined || copies === 0 || castleItWaitsFor(realm, to) !== undefined) return undefined;
  const realmId = safeInteger(realm.entity_id);
  const held = (resource: number) => knownAmount(getBalance(realmId, resource, tick, store, realm.game_id).balance);
  const prices = configManager.getBuildingCosts(to)!.map(({ resource, amount }) => ({
    resource,
    of: resourcePriceKind(resource),
    amount,
    short: (held(resource) ?? 0) < amount,
  }));
  const missing = prices.find(({ short }) => short);
  return {
    to,
    prices: prices.map(({ of, amount, short }) => ({ of, amount, short })),
    short:
      missing &&
      realmShortfall(
        missing.of,
        held(missing.resource),
        missing.amount,
        realmPerHour(store, realmId, missing.resource, tick),
      ),
  };
};
