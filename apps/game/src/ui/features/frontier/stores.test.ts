import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { outputResearchOf } from "@bibliothecadao/eternum";
import {
  FRONTIER_BUILDING_TYPES,
  getProducedResource,
  ResourcesIds,
  TROOP_TYPES,
  TroopType,
} from "@bibliothecadao/types";
import { expect, it } from "vitest";

import {
  FRONTIER_STORES,
  FRONTIER_TROOPS,
  isTroopStore,
  MADE_STORES,
  STORE_KINDS,
  storeBuilding,
  storeMadeBy,
} from "./stores";
import { resourcePriceKind } from "@/ui/design-system/kit/price-faces";

it("holds each made store to the building the game says makes it", () => {
  expect(MADE_STORES.map((kind) => [kind, getProducedResource(storeBuilding(kind))])).toEqual(
    MADE_STORES.map((kind) => [kind, FRONTIER_STORES[kind].resource]),
  );
});

it("gives every Frontier building that makes a stored resource its store, so none is left without a card", () => {
  const makers = FRONTIER_BUILDING_TYPES.filter(
    (category) => outputResearchOf(category) !== undefined && getProducedResource(category) !== undefined,
  );
  expect(makers.length).toBeGreaterThan(0);
  for (const category of makers) expect(storeMadeBy(category), `building ${category}`).toBeDefined();
  expect(FRONTIER_STORES.troops.resource).toBe(ResourcesIds.Knight);
});

it("paints every Frontier troop store from the canonical TroopType unit-icon table and never the generic helmet", () => {
  const troopKinds = STORE_KINDS.filter(isTroopStore);
  const coveredTypes = new Set<TroopType>();
  for (const kind of troopKinds) {
    const entry = FRONTIER_STORES[kind];
    expect("troop" in entry).toBe(true);
    if (!("troop" in entry)) continue;
    coveredTypes.add(entry.troop);
    expect(entry.icon).toBe(troopTypeMeaning(entry.troop));
    expect(entry.icon).not.toBe("troops");
  }
  for (const type of Object.values(TroopType)) {
    expect(coveredTypes.has(type)).toBe(true);
  }
});

it("draws a realm price in whichever store the preset asks, wheat as well as labor and essence, and refuses a resource no store holds", () => {
  expect(
    [ResourcesIds.Labor, ResourcesIds.Essence, ResourcesIds.Wheat, ResourcesIds.Wood, ResourcesIds.Knight].map(
      resourcePriceKind,
    ),
  ).toEqual(["labor", "essence", "wheat", "wood", "troops"]);
  expect(() => resourcePriceKind(ResourcesIds.Lords)).toThrow("has no face");
});

it("holds every troop type once in the one Frontier troop order", () => {
  expect([...FRONTIER_TROOPS].sort()).toEqual([...TROOP_TYPES].sort());
});
