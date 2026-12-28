import { afterEach, describe, expect, it, vi } from "vitest";
import { configManager, OccupiedSpaceError, TileManager } from "../index";
import { NativeFactStore } from "../client/native-fact-store";
import { nativeResearchConstants as research } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { BUILDINGS_CENTER, BuildingType, type GameplayAccount, type SystemCalls } from "@bibliothecadao/types";

type NativeCommand = Parameters<typeof configManager.isCommandEnabled>[0];

afterEach(() => vi.restoreAllMocks());

const setup = ({ occupied = false, commands = ["CreateBuilding"] as NativeCommand[] } = {}) => {
  vi.spyOn(configManager, "isCommandEnabled").mockImplementation((command) => commands.includes(command));
  const place_buildings = vi.fn().mockResolvedValue({ transaction_hash: "0x2" });
  const create_building = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
  const store = {
    require: () => ({ entity_id: 1 }),
    get: () => (occupied ? { category: BuildingType.ResourceWheat } : undefined),
  } as unknown as NativeFactStore;
  const manager = TileManager.forStructure(store, { create_building, place_buildings } as unknown as SystemCalls, 1);
  const place = () =>
    manager.placeBuildings(
      { address: "0xabc" } as GameplayAccount,
      1,
      BuildingType.ResourceWheat,
      [{ col: BUILDINGS_CENTER[0] + 1, row: BUILDINGS_CENTER[1] }],
      0,
    );
  return { create_building, place_buildings, place, manager };
};

it("orders one place where the game takes a list of places", async () => {
  const { create_building, place_buildings, place } = setup({ commands: ["PlaceBuildings"] });
  await expect(place()).resolves.toEqual({ transaction_hash: "0x2" });
  expect(place_buildings).toHaveBeenCalledWith({
    signer: { address: "0xabc" },
    entity_id: 1,
    building_category: BuildingType.ResourceWheat,
    places: [{ alt: false, x: BUILDINGS_CENTER[0] + 1, y: BUILDINGS_CENTER[1] }],
  });
  expect(create_building).not.toHaveBeenCalled();
});

it("orders several places in one list where the game takes a list of places", async () => {
  const { place_buildings, manager } = setup({ commands: ["PlaceBuildings"] });
  const hexes = [
    { col: 11, row: 10 },
    { col: 9, row: 10 },
  ];
  await manager.placeBuildings({ address: "0xabc" } as GameplayAccount, 1, BuildingType.ResourceWheat, hexes, 0);
  expect(place_buildings).toHaveBeenCalledWith(
    expect.objectContaining({
      places: [
        { alt: false, x: 11, y: 10 },
        { alt: false, x: 9, y: 10 },
      ],
    }),
  );
});

describe("building occupancy errors", () => {
  it("tags native occupied tiles without submitting", async () => {
    const { create_building, place } = setup({ occupied: true });
    await expect(place()).rejects.toBeInstanceOf(OccupiedSpaceError);
    expect(create_building).not.toHaveBeenCalled();
  });
  it("tags the occupied-space rejection at the provider boundary", async () => {
    const { create_building, place } = setup();
    create_building.mockRejectedValueOnce(new Error("execution reverted: space is occupied"));
    await expect(place()).rejects.toMatchObject({
      _tag: "OccupiedSpaceError",
      message: "This tile is occupied. Try another.",
    });
  });
  it("preserves unrelated failures and successful transaction results", async () => {
    const { create_building, place } = setup();
    const error = new Error("insufficient resource balance");
    create_building.mockRejectedValueOnce(error);
    await expect(place()).rejects.toBe(error);
    await expect(place()).resolves.toEqual({ transaction_hash: "0x1" });
  });
});

it("draws Farms, Workshops and Barracks at their research's level", () => {
  for (const [category, row] of [
    [research.FARM, research.FIELDS_RESEARCH],
    [research.WORKSHOP, research.TOOLS_RESEARCH],
    [research.BARRACKS, research.CONSCRIPTION_RESEARCH],
  ] as const) {
    for (let tier = 0; tier <= 5; tier++) {
      const store = {
        require: () => ({ entity_id: 1 }),
        get: (model: string, key: { inner_col?: number; inner_row?: number }) =>
          model === "Building" && key.inner_col === BUILDINGS_CENTER[0] && key.inner_row === BUILDINGS_CENTER[1]
            ? { inner_col: key.inner_col, inner_row: key.inner_row, category, paused: false }
            : undefined,
        requireOrAbsent: (_model: string, key: { row: number }) => ({ known: { level: key.row === row ? tier : 0 } }),
      } as unknown as NativeFactStore;
      const manager = TileManager.forStructure(store, {} as SystemCalls, 1);
      expect(manager.existingBuildings()).toEqual([expect.objectContaining({ category, tier: Math.max(1, tier) })]);
    }
  }
});

it("lists a realm's buildings before the game is fully loaded, each as authored until its turned side arrives", () => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  const plot = { game_id: 1, structure_id: "1", inner_col: 11, inner_row: 10 };
  const store = new NativeFactStore();
  const row = { ...plot, category: BuildingType.ResourceWheat, paused: false, labor_paid: "0" };
  store.applyFacts([{ model: "Building", key: "0xb1", value: row }] as never);
  vi.spyOn(store, "require").mockReturnValue({ entity_id: 1n } as never);
  const manager = TileManager.forStructure(store, {} as SystemCalls, 1);
  const facings = () => manager.existingBuildings().map(({ col, facing }) => ({ col, facing }));
  expect(facings()).toEqual([{ col: 11, facing: 0 }]);
  store.applyFacts([{ model: "BuildingFacing", key: "0xf1", value: { ...plot, facing: 4 } }] as never);
  expect(facings()).toEqual([{ col: 11, facing: 4 }]);
});

it("builds a Scout producer on the side asked, without buying Scouting research", async () => {
  const { manager, create_building } = setup();
  await manager.placeBuildings(
    { address: "0xabc" } as GameplayAccount,
    1,
    BuildingType.ScoutsLodge,
    [{ col: 11, row: 10 }],
    5,
  );
  expect(create_building).toHaveBeenCalledWith({
    signer: { address: "0xabc" },
    entity_id: 1,
    directions: expect.any(Array),
    building_category: BuildingType.ScoutsLodge,
    facing: 5,
  });
});
