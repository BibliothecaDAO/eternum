import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BuildingType, ResourcesIds } from "@bibliothecadao/types";
// The package index first, so the config singleton the utils read through it is evaluated before any cost is read.
import { configManager, getBalance, getBuildingCosts, setBuildingCount } from "..";

const REALM = 7;
const INCREASE_BPS = 2_500;
const BASE = 60;

// construction.cairo pay_building_costs, with `count` read after the new building is erected.
const chainCost = (base: number, countAfterErecting: number) => {
  const scale = countAfterErecting - 1;
  return base + scale * scale * ((base * INCREASE_BPS) / 10_000);
};

// Only the rows the cost reads: the realm's building counts, and the board rules when the game has a board.
const storeWith = (category: BuildingType, standing: number, board: boolean) => {
  const [packed_counts_1, packed_counts_2, packed_counts_3] = setBuildingCount(category, [0n, 0n, 0n], standing);
  const rows: Record<string, unknown> = {
    Structure: { entity_id: BigInt(REALM) },
    StructureBuildings: { packed_counts_1, packed_counts_2, packed_counts_3 },
    ...(board ? { BoardRules: {}, RealmKnowledge: { learned: 0n } } : {}),
  };
  return { get: (model: string) => rows[model] } as never;
};

const nextCost = (category: BuildingType, standing: number, board = false) =>
  getBuildingCosts(REALM, storeWith(category, standing, board), category, false)![0].amount;

beforeEach(() => {
  vi.spyOn(configManager, "isCommandEnabled").mockReturnValue(false);
});
afterEach(() => vi.restoreAllMocks());

it("charges the next building what the chain charges, for 0, 1 and 2 already standing", () => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  vi.spyOn(configManager, "getBuildingBaseCostPercentIncrease").mockReturnValue(INCREASE_BPS);
  vi.spyOn(configManager, "getBuildingCosts").mockReturnValue([{ resource: ResourcesIds.Wood, amount: BASE }]);

  expect([0, 1, 2].map((standing) => nextCost(BuildingType.ResourceWood, standing))).toEqual([
    chainCost(BASE, 1),
    chainCost(BASE, 2),
    chainCost(BASE, 3),
  ]);
  expect(nextCost(BuildingType.ResourceWood, 0)).toBe(BASE);
});

it("leaves the castle out of the workshops counted, with and without a realm board, as the chain does", () => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  vi.spyOn(configManager, "getBuildingBaseCostPercentIncrease").mockReturnValue(INCREASE_BPS);
  vi.spyOn(configManager, "getBuildingCosts").mockReturnValue([{ resource: ResourcesIds.Wood, amount: BASE }]);

  expect(nextCost(BuildingType.ResourceLabor, 1, true)).toBe(chainCost(BASE, 2 - 1));
  expect(nextCost(BuildingType.ResourceLabor, 2, true)).toBe(chainCost(BASE, 3 - 1));
  expect(nextCost(BuildingType.ResourceLabor, 2)).toBe(chainCost(BASE, 3 - 1));
});

it("counts a raised mine as a copy for the next one, where the game raises buildings", () => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  vi.spyOn(configManager, "getBuildingBaseCostPercentIncrease").mockReturnValue(INCREASE_BPS);
  vi.spyOn(configManager, "getBuildingCosts").mockReturnValue([{ resource: ResourcesIds.Labor, amount: BASE }]);
  const ironwood = storeWith(BuildingType.ResourceIronwood, 2, false);
  const next = () => getBuildingCosts(REALM, ironwood, BuildingType.ResourceWood, true)![0].amount;

  expect(next()).toBe(chainCost(BASE, 1));
  vi.spyOn(configManager, "isCommandEnabled").mockImplementation((command) => command === "RaiseBuilding");
  expect(next()).toBe(chainCost(BASE, 3));
});

it("charges a board building only its surcharged base: tiers are bought once for the type", () => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  vi.spyOn(configManager, "getBuildingBaseCostPercentIncrease").mockReturnValue(INCREASE_BPS);
  vi.spyOn(configManager, "getBuildingCosts").mockReturnValue([{ resource: ResourcesIds.Labor, amount: 100 }]);
  const base = storeWith(BuildingType.ResourceWheat, 2, true) as { get: (model: string) => unknown };
  const legendaryFarms = { get: (model: string) => (model === "RealmKnowledge" ? { learned: 4n } : base.get(model)) };
  expect(getBuildingCosts(REALM, legendaryFarms as never, BuildingType.ResourceWheat, true)).toEqual([
    { resource: ResourcesIds.Labor, amount: chainCost(100, 3) },
  ]);
});

it("knows no cost without a structure, or before the structure's fact is synchronized: never a synthetic count", () => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  vi.spyOn(configManager, "getBuildingBaseCostPercentIncrease").mockReturnValue(INCREASE_BPS);
  vi.spyOn(configManager, "getBuildingCosts").mockReturnValue([{ resource: ResourcesIds.Wood, amount: BASE }]);
  const synced = storeWith(BuildingType.ResourceWood, 2, false);
  const unsynced = {
    get: (model: string) =>
      model === "Structure" ? undefined : (synced as { get: (m: string) => unknown }).get(model),
  };

  expect(getBuildingCosts(undefined, synced, BuildingType.ResourceWood, false)).toBeUndefined();
  expect(getBuildingCosts(REALM, unsynced as never, BuildingType.ResourceWood, false)).toBeUndefined();
  expect(getBuildingCosts(REALM, synced, BuildingType.ResourceWood, false)).toEqual([
    { resource: ResourcesIds.Wood, amount: chainCost(BASE, 3) },
  ]);
});

it("reads no balance for no entity: unknown, and never a lookup of entity 0", () => {
  const untouched = new Proxy(
    {},
    {
      get: () => {
        throw new Error("read the store");
      },
    },
  ) as never;
  expect(getBalance(undefined, ResourcesIds.Wood, 100, untouched)).toEqual({
    balance: undefined,
    resourceId: ResourcesIds.Wood,
  });
});
