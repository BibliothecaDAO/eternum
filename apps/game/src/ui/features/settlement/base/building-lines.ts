import type { Reason } from "@/ui/design-system/kit/reasons";
import { realmShortfall } from "@/ui/design-system/kit/reasons";
import type { Price } from "@/ui/design-system/kit/price-faces";
import { realmPerHour } from "@/ui/features/frontier/hud/army-order";
import { storePriceKind } from "@/ui/features/frontier/stores";
import { buildingOutput } from "@/ui/shared/lib/building-output";
import { knownAmount } from "@/ui/utils/utils";
import {
  buildingLine,
  castleForBuilding,
  configManager,
  getBalance,
  getBuiltCopies,
  raisedBuilding,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { BLITZ_MINE_TROOPS, buildingName, type BuildingType, resourceName } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

type Realm = NativeRows["Structure"];

export type LineLevel = { building: BuildingType; copies: number; perSecond: number };

export type Raise = { to: BuildingType; prices: (Price & { short: boolean })[]; short?: Reason };

export const castleItWaitsFor = (realm: Realm, building: BuildingType): number | undefined => {
  const castle = castleForBuilding(building);
  return realm.base.level < castle ? castle : undefined;
};

export const readLine = (store: NativeFactStore, realm: Realm, first: BuildingType): LineLevel[] =>
  buildingLine(first).map((building) => {
    const copies = getBuiltCopies(safeInteger(realm.entity_id), building, store);
    return { building, copies, perSecond: copies * buildingOutput(store, realm, building, null).total };
  });

export const lineName = (first: BuildingType): string => {
  const troop = BLITZ_MINE_TROOPS[first];
  return troop ? words.buildingLine.mines(resourceName(troop, false)) : buildingName(first, false);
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
  const prices = configManager.getBuildingCosts(to, false)!.map(({ resource, amount }) => ({
    resource,
    of: storePriceKind(resource),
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
