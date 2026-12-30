import {
  BiomeType,
  Direction,
  ETHEREAL_STRIDE,
  getLayerNeighborHexes,
  getDirectionBetweenAdjacentHexes,
  getHexDistance,
  getHexesWithinRadius,
  getNeighborHexes,
  type HexEntityInfo,
  type HexPosition,
  StructureType,
  TileOccupier,
  TroopType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArmyActionManager } from "./army-action-manager";
import { configManager } from "./config-manager";
import { StaminaManager } from "./stamina-manager";
import { ActionPaths, ActionType } from "../utils/action-paths";
import { deepCenter } from "../utils/deep-geometry";
import { GAME_FAMILIES } from "../../../../config/source/common/native-preset-modes";
import { nativeBlitzMapConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeCommandBits } from "../../../../contracts/l3/world-native/schema/commands.gen";

const TEST_ENTITY_ID = 1;
const TEST_FELT_CENTER = 100;

function setNestedMapValue<T>(map: Map<number, Map<number, T>>, col: number, row: number, value: T): void {
  if (!map.has(col)) {
    map.set(col, new Map<number, T>());
  }
  map.get(col)?.set(row, value);
}

function toNormalizedNeighborSet(feltOrigin: HexPosition): Set<string> {
  return new Set(
    getNeighborHexes(feltOrigin.col, feltOrigin.row).map(
      (neighbor) => `${neighbor.col - TEST_FELT_CENTER},${neighbor.row - TEST_FELT_CENTER}`,
    ),
  );
}

function toTileEntityKey(alt: boolean, col: number, row: number): string {
  return `${alt ? 1 : 0}:${col}:${row}`;
}

function buildTileOptData(input: {
  col: number;
  row: number;
  biome: number;
  occupierType: number;
  occupierId: number;
  alt?: boolean;
}): { data: bigint; occupancy: { entity_id: number; category: number; is_structure: boolean } } {
  return {
    data: BigInt(input.biome) << 41n,
    occupancy: {
      entity_id: input.occupierId,
      category: input.occupierType,
      is_structure: false,
    },
  };
}

function createTestSetup(
  systemCalls: Record<string, unknown> = {},
  enabled: Partial<Record<string, boolean>> = {},
  rows: Record<string, unknown> = {},
) {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(TEST_FELT_CENTER);
  vi.spyOn(configManager, "attacksOnlyUnownedStructures").mockReturnValue(false);
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  vi.spyOn(configManager, "isCommandEnabled").mockImplementation((command) => enabled[command] !== false);
  const oldFeltStart = { col: TEST_FELT_CENTER, row: TEST_FELT_CENTER };
  const exploredHexes = new Map<number, Map<number, BiomeType>>();

  const allExploredNeighbors = [...getNeighborHexes(oldFeltStart.col, oldFeltStart.row)];

  for (const neighbor of allExploredNeighbors) {
    setNestedMapValue(exploredHexes, neighbor.col - TEST_FELT_CENTER, neighbor.row - TEST_FELT_CENTER, 1 as BiomeType);
  }

  const components = {
    AspectHyperstructure: [],
    ExplorerTroops: new Map([
      [
        TEST_ENTITY_ID.toString(),
        {
          game_id: 1,
          explorer_id: BigInt(TEST_ENTITY_ID),
          owner: 77,
          troops: {
            category: TroopType.Knight,
            count: RESOURCE_PRECISION_BIGINT,
          },
        },
      ],
    ]),
    Positions: new Map([[TEST_ENTITY_ID.toString(), { alt: false, x: oldFeltStart.col, y: oldFeltStart.row }]]),
    TileOpt: new Map(),
  } as any;

  const read = (model: string, keys: { explorer_id?: number; alt?: boolean; col?: number; row?: number }) => {
    if (model in rows) return rows[model];
    if (model === "SliceRules") return { day_unit_seconds: 0 };
    if (model === "ExplorerTroops") return components.ExplorerTroops.get(String(keys.explorer_id));
    const tile = components.TileOpt.get(toTileEntityKey(keys.alt!, keys.col!, keys.row!));
    if (model === "TileOpt") return tile && { data: tile.data };
    if (model === "TileOccupancy") return tile?.occupancy;
    return undefined;
  };
  const manager = new ArmyActionManager(
    {
      get: read,
      require: read,
      requireOrAbsent: (model: string, keys: never) => ({ known: read(model, keys) }),
      *inGame(model: string) {
        if (model === "AspectHyperstructure") yield* components.AspectHyperstructure;
        if (model === "DeepDay" && rows.DeepDay) yield rows.DeepDay;
        if (model !== "TileOccupancy") return;
        for (const [key, tile] of components.TileOpt as Map<string, { occupancy: Record<string, unknown> }>) {
          const [alt, col, row] = key.split(":").map(Number);
          yield { game_id: 1, alt: alt === 1, col, row, ...tile.occupancy };
        }
      },
      entityOccupancy: (_game: number, entity: number) => {
        const p = components.Positions.get(String(entity));
        return p && { col: p.x, row: p.y, alt: p.alt };
      },
    } as any,
    systemCalls as any,
    TEST_ENTITY_ID as any,
  );
  vi.spyOn(manager, "getFood").mockReturnValue({ wheat: 999, fish: 999 });

  return {
    manager,
    components,
    oldFeltStart,
    exploredHexes,
    structureHexes: new Map<number, Map<number, HexEntityInfo>>(),
    armyHexes: new Map<number, Map<number, HexEntityInfo>>(),
  };
}

describe("ArmyActionManager.findActionPaths origin precedence", () => {
  beforeEach(() => {
    vi.spyOn(configManager, "getMapCenter").mockReturnValue(TEST_FELT_CENTER);
    vi.spyOn(configManager, "getMinTravelStaminaCost").mockReturnValue(1);
    vi.spyOn(configManager, "getTravelStaminaCost").mockReturnValue(1);
    vi.spyOn(configManager, "getExploreStaminaCost").mockReturnValue(1);
    vi.spyOn(configManager, "getCombatConfig").mockReturnValue({
      stamina_attack_req: 5,
    } as any);
    vi.spyOn(configManager, "getTravelFoodCostConfig").mockReturnValue({
      travelWheatBurnAmount: 0,
      travelFishBurnAmount: 0,
      exploreWheatBurnAmount: 0,
      exploreFishBurnAmount: 0,
    } as any);
    vi.spyOn(StaminaManager.prototype, "getStamina").mockReturnValue({
      amount: 1n,
      settled_at: 0,
      remainder: 0,
    } as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("anchors first-hop highlights to the TileOccupancy — the same coord the submit freshness guard checks", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    const highlightedHexes = new Set(
      actionPaths.getHighlightDescriptors().map((action) => `${action.hex.col},${action.hex.row}`),
    );

    expect(highlightedHexes).toEqual(toNormalizedNeighborSet(oldFeltStart));
  });

  it("offers no move or explore onto a tile anything else holds, and no route across one, as the contract refuses both", () => {
    let terrainReads = 0;
    const { manager, components, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup(
      {},
      {},
      {
        get TileOpt() {
          terrainReads++;
          return undefined;
        },
      },
    );
    // The indexes this plan is handed leave these out; the tile's own occupancy holds them.
    const [hyperstructureHex, openHex, ruinHex] = getNeighborHexes(oldFeltStart.col, oldFeltStart.row);
    const beastsHex = getNeighborHexes(openHex.col, openHex.row).find(
      (hex) => getHexDistance(hex, oldFeltStart) === 2,
    )!;
    setNestedMapValue(
      exploredHexes,
      beastsHex.col - TEST_FELT_CENTER,
      beastsHex.row - TEST_FELT_CENTER,
      1 as BiomeType,
    );
    exploredHexes.get(ruinHex.col - TEST_FELT_CENTER)?.delete(ruinHex.row - TEST_FELT_CENTER);
    for (const [hex, occupierType, biome] of [
      [hyperstructureHex, TileOccupier.Hyperstructure, 1],
      [ruinHex, TileOccupier.Ruin, 0],
      [beastsHex, TileOccupier.Beasts, 1],
    ] as const) {
      components.TileOpt.set(
        toTileEntityKey(false, hex.col, hex.row),
        buildTileOptData({ ...hex, biome, occupierType, occupierId: 900 + occupierType }),
      );
    }

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(terrainReads).toBe(0);
    expect(ActionPaths.getActionType(actionPaths.get(ActionPaths.posKey(openHex)) ?? [])).toBe(ActionType.Move);
    for (const hex of [hyperstructureHex, ruinHex, beastsHex]) {
      expect(actionPaths.get(ActionPaths.posKey(hex))).toBeUndefined();
      expect(actionPaths.getRefusals().get(ActionPaths.posKey(hex))).toEqual({ reason: "occupied" });
    }
  });

  it("offers no explore past its region in an expedition game, where the contract refuses the step", () => {
    const expedition = {
      SliceRules: { day_unit_seconds: 14_400, command_mask: 0n },
      GameRegistry: { start_main_at: 0, end_at: 1_000_000, scheduled_end_at: 1_000_000, seed: 1n },
      SettlementRules: { spacing: 40 },
      ArmyProgress: { oaths: 0 },
    };
    const { manager, components, structureHexes, armyHexes } = createTestSetup({}, {}, expedition);
    const edge = { col: 80, row: 100 };
    components.Positions.set(TEST_ENTITY_ID.toString(), { alt: false, x: edge.col, y: edge.row });

    const paths = manager.findActionPaths(structureHexes, armyHexes, new Map(), 0, 0x123n as any);

    const [outside, inside] = getNeighborHexes(edge.col, edge.row).reduce<[string[], string[]]>(
      ([out, kept], hex) =>
        hex.col < edge.col ? [[...out, ActionPaths.posKey(hex)], kept] : [out, [...kept, ActionPaths.posKey(hex)]],
      [[], []],
    );
    expect(outside.length).toBeGreaterThan(0);
    for (const key of outside) expect(paths.get(key)).toBeUndefined();
    for (const key of inside) expect(ActionPaths.getActionType(paths.get(key) ?? [])).toBe(ActionType.Explore);
  });

  it.each([
    { shadow: "stands", beaten: false, order: ActionType.Attack },
    { shadow: "is beaten", beaten: true, order: ActionType.EnterDepth },
  ])("offers $order at the Spire to the Deep while its Shadow $shadow, as the contract does", ({ beaten, order }) => {
    const spacing = 40;
    const spire = { col: (3 - 1) * spacing + spacing / 2, row: 2 * spacing + spacing / 2 };
    const { manager, components, structureHexes, armyHexes, exploredHexes } = createTestSetup(
      {},
      {},
      {
        SliceRules: { day_unit_seconds: 14_400, command_mask: 0n },
        GameRegistry: { start_main_at: 0, end_at: 1_000_000, scheduled_end_at: 1_000_000, seed: 1n },
        SettlementRules: { spacing },
        ArmyProgress: { oaths: 0 },
        Structure: { game_id: 1, entity_id: 77n, owner: 1n, base: { category: StructureType.Realm } },
        RealmResearch: { level: 9 },
        DeepRules: { ring_spacing: 4, growth: 1, edge_rings: 2 },
        HomeAspect: { aspect: 3 },
        DeepShadow: { site_id: 900n, beaten },
      },
    );
    const [beside] = getNeighborHexes(spire.col, spire.row);
    components.Positions.set(TEST_ENTITY_ID.toString(), { alt: false, x: beside.col, y: beside.row });
    if (!beaten)
      setNestedMapValue(structureHexes, spire.col - TEST_FELT_CENTER, spire.row - TEST_FELT_CENTER, {
        id: 900,
        owner: 0n,
      } as HexEntityInfo);
    vi.spyOn(StaminaManager.prototype, "getStamina").mockReturnValue({ amount: 100n, settled_at: 0, remainder: 0 });

    const paths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(ActionPaths.getActionType(paths.get(ActionPaths.posKey(spire)) ?? [])).toBe(order);
  });

  it("offers no step past the edge of the Blitz map, where the contract refuses it", () => {
    const { manager, components, structureHexes, armyHexes } = createTestSetup(
      {},
      {},
      {
        GameRegistry: { family: GAME_FAMILIES.blitz },
        SliceRules: { map_center_offset: 2_147_483_546, command_mask: 0n, day_unit_seconds: 0 },
        ArmyProgress: { oaths: 0 },
      },
    );
    const edge = { col: 100 + nativeBlitzMapConstants.EDGE_STEPS, row: 100 };
    components.Positions.set(TEST_ENTITY_ID.toString(), { alt: false, x: edge.col, y: edge.row });

    const paths = manager.findActionPaths(structureHexes, armyHexes, new Map(), 0, 0x123n as any);

    const offered = getNeighborHexes(edge.col, edge.row).filter((hex) => paths.get(ActionPaths.posKey(hex)));
    expect(offered.map((hex) => getHexDistance(hex, { col: 100, row: 100 })).toSorted()).toEqual([
      nativeBlitzMapConstants.EDGE_STEPS - 1,
      nativeBlitzMapConstants.EDGE_STEPS,
      nativeBlitzMapConstants.EDGE_STEPS,
    ]);
  });

  it("offers no move onto a cleared camp's supply post, as the contract keeps its hex held", () => {
    const { manager, components, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const [postHex, openHex] = getNeighborHexes(oldFeltStart.col, oldFeltStart.row);
    components.TileOpt.set(
      toTileEntityKey(false, postHex.col, postHex.row),
      buildTileOptData({ ...postHex, biome: 1, occupierType: TileOccupier.SupplyPost, occupierId: 947 }),
    );

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(ActionPaths.getActionType(actionPaths.get(ActionPaths.posKey(openHex)) ?? [])).toBe(ActionType.Move);
    expect(actionPaths.get(ActionPaths.posKey(postHex))).toBeUndefined();
    expect(actionPaths.getRefusals().get(ActionPaths.posKey(postHex))).toEqual({ reason: "occupied" });
  });

  it("routes around a Deep site corner on the straight line to a hex beyond it, one step longer", () => {
    vi.spyOn(StaminaManager.prototype, "getStamina").mockReturnValue({
      amount: 10n,
      settled_at: 0,
      remainder: 0,
    } as any);
    const { manager, components, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const corner = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0]!;
    const direction = getDirectionBetweenAdjacentHexes(oldFeltStart, corner)!;
    const beyond = getNeighborHexes(corner.col, corner.row).find(
      (hex) => getDirectionBetweenAdjacentHexes(corner, hex) === direction,
    )!;
    for (const hex of getHexesWithinRadius(oldFeltStart.col, oldFeltStart.row, 2))
      setNestedMapValue(exploredHexes, hex.col - TEST_FELT_CENTER, hex.row - TEST_FELT_CENTER, 1 as BiomeType);
    components.TileOpt.set(
      toTileEntityKey(false, corner.col, corner.row),
      buildTileOptData({ ...corner, biome: 1, occupierType: TileOccupier.DeepSite, occupierId: 806 }),
    );

    const paths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(paths.getRefusals().get(ActionPaths.posKey(corner))).toEqual({ reason: "occupied" });
    const route = paths.get(ActionPaths.posKey(beyond))!.map(({ hex }) => ActionPaths.posKey(hex));
    expect(route).toHaveLength(4);
    expect(route.at(-1)).toBe(ActionPaths.posKey(beyond));
    expect(route).not.toContain(ActionPaths.posKey(corner));
  });

  it("uses ethereal stride on the ethereal layer", () => {
    const { manager, components, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    components.Positions.get(TEST_ENTITY_ID.toString()).alt = true;
    const paths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);
    const step = getLayerNeighborHexes(oldFeltStart.col, oldFeltStart.row, true)[1];
    expect(ActionPaths.getActionType(paths.get(ActionPaths.posKey(step)) ?? [])).toBe(ActionType.Explore);
    expect(step.row - oldFeltStart.row).toBe(ETHEREAL_STRIDE);
    const surfaceStep = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[1];
    expect(paths.get(ActionPaths.posKey(surfaceStep))).toBeUndefined();
  });

  it("uses ethereal attack distance for mines and armies", () => {
    const { manager, components, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    components.Positions.get(TEST_ENTITY_ID.toString()).alt = true;
    const mineHex = { col: oldFeltStart.col + ETHEREAL_STRIDE, row: oldFeltStart.row };
    const tooFar = { col: mineHex.col + 1, row: mineHex.row };
    setNestedMapValue(structureHexes, mineHex.col - TEST_FELT_CENTER, mineHex.row - TEST_FELT_CENTER, {
      id: 21,
      owner: 0x999n,
    } as HexEntityInfo);
    setNestedMapValue(armyHexes, tooFar.col - TEST_FELT_CENTER, tooFar.row - TEST_FELT_CENTER, {
      id: 22,
      owner: 0x999n,
    } as HexEntityInfo);
    vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({ amount: 5n, settled_at: 0, remainder: 0 } as any);
    const paths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);
    expect(ActionPaths.getActionType(paths.get(ActionPaths.posKey(mineHex)) ?? [])).toBe(ActionType.Attack);
    expect(paths.get(ActionPaths.posKey(tooFar))).toBeUndefined();
  });

  it("omits adjacent enemy structure attack paths when attack stamina is below the required threshold", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const targetHex = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];

    setNestedMapValue(structureHexes, targetHex.col - TEST_FELT_CENTER, targetHex.row - TEST_FELT_CENTER, {
      owner: 0x999n,
    } as HexEntityInfo);
    vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({
      amount: 4n,
      settled_at: 0,
      remainder: 0,
    } as any);

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(actionPaths.get(ActionPaths.posKey(targetHex))).toBeUndefined();
    // The map names why: the attack's stamina.
    expect(actionPaths.getRefusals().get(ActionPaths.posKey(targetHex))).toEqual({ reason: "stamina", need: 5 });
  });

  it("keeps adjacent enemy structure attack paths when attack stamina meets the required threshold", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const targetHex = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];

    setNestedMapValue(structureHexes, targetHex.col - TEST_FELT_CENTER, targetHex.row - TEST_FELT_CENTER, {
      owner: 0x999n,
    } as HexEntityInfo);
    vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({
      amount: 5n,
      settled_at: 0,
      remainder: 0,
    } as any);

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(ActionPaths.getActionType(actionPaths.get(ActionPaths.posKey(targetHex)) ?? [])).toBe(ActionType.Attack);
  });

  it("offers no attack on another player's structure where the game allows only unowned targets, and keeps a site", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const [owned, site] = getNeighborHexes(oldFeltStart.col, oldFeltStart.row);
    setNestedMapValue(structureHexes, owned.col - TEST_FELT_CENTER, owned.row - TEST_FELT_CENTER, {
      owner: 0x999n,
    } as HexEntityInfo);
    setNestedMapValue(structureHexes, site.col - TEST_FELT_CENTER, site.row - TEST_FELT_CENTER, {
      owner: 0n,
    } as HexEntityInfo);
    vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({
      amount: 150n,
      settled_at: 0,
      remainder: 0,
    } as any);
    vi.spyOn(configManager, "attacksOnlyUnownedStructures").mockReturnValue(true);

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(actionPaths.get(ActionPaths.posKey(owned))).toBeUndefined();
    expect(actionPaths.getRefusals().get(ActionPaths.posKey(owned))).toEqual({ reason: "off-limits" });
    expect(ActionPaths.getActionType(actionPaths.get(ActionPaths.posKey(site))!)).toBe(ActionType.Attack);
    expect(actionPaths.getRefusals().has(ActionPaths.posKey(site))).toBe(false);
  });

  it("offers no attack on another player's army where the game leaves Battle out, and still one on a structure", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup({}, { Battle: false });
    const [adjacentArmy, site] = getNeighborHexes(oldFeltStart.col, oldFeltStart.row);
    setNestedMapValue(armyHexes, adjacentArmy.col - TEST_FELT_CENTER, adjacentArmy.row - TEST_FELT_CENTER, {
      owner: 0x999n,
    } as HexEntityInfo);
    setNestedMapValue(structureHexes, site.col - TEST_FELT_CENTER, site.row - TEST_FELT_CENTER, {
      owner: 0n,
    } as HexEntityInfo);
    vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({
      amount: 150n,
      settled_at: 0,
      remainder: 0,
    } as any);

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(actionPaths.get(ActionPaths.posKey(adjacentArmy))).toBeUndefined();
    expect(actionPaths.getRefusals().get(ActionPaths.posKey(adjacentArmy))).toEqual({ reason: "no-attack" });
    expect(ActionPaths.getActionType(actionPaths.get(ActionPaths.posKey(site))!)).toBe(ActionType.Attack);
  });

  it("offers an attack on an adjacent rival army and refuses a same-Aspect ally", () => {
    const commandMask = BigInt(nativeCommandBits.Battle) | BigInt(nativeCommandBits.BattleGuard);
    const aspects = new Map<number, number>([
      [77, 1],
      [88, 2],
      [99, 1],
    ]);
    const { manager, components, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup(
      {},
      { Battle: true, BattleGuard: true },
      { SliceRules: { day_unit_seconds: 0, command_mask: commandMask } },
    );
    components.ExplorerTroops.set("55", {
      owner: 88,
      troops: { category: TroopType.Knight, count: RESOURCE_PRECISION_BIGINT },
    });
    components.ExplorerTroops.set("56", {
      owner: 99,
      troops: { category: TroopType.Knight, count: RESOURCE_PRECISION_BIGINT },
    });
    const store = (manager as any).store;
    const baseGet = store.get;
    const readWithAspects = (model: string, keys: { home?: number | bigint }) =>
      model === "HomeAspect"
        ? aspects.has(Number(keys.home))
          ? { aspect: aspects.get(Number(keys.home)) }
          : undefined
        : baseGet(model, keys);
    store.get = readWithAspects;
    store.require = readWithAspects;
    const [rivalHex, allyHex] = getNeighborHexes(oldFeltStart.col, oldFeltStart.row);
    setNestedMapValue(armyHexes, rivalHex.col - TEST_FELT_CENTER, rivalHex.row - TEST_FELT_CENTER, {
      id: 55,
      owner: 0x888n,
    } as HexEntityInfo);
    setNestedMapValue(armyHexes, allyHex.col - TEST_FELT_CENTER, allyHex.row - TEST_FELT_CENTER, {
      id: 56,
      owner: 0x999n,
    } as HexEntityInfo);
    vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({
      amount: 150n,
      settled_at: 0,
      remainder: 0,
    } as any);

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(ActionPaths.getActionType(actionPaths.get(ActionPaths.posKey(rivalHex))!)).toBe(ActionType.Attack);
    expect(actionPaths.get(ActionPaths.posKey(allyHex))).toBeUndefined();
    expect(actionPaths.getRefusals().get(ActionPaths.posKey(allyHex))).toEqual({ reason: "allied" });
  });

  it.each([true, false])(
    "goes around an army to the tile beyond it, in the Deep (%s) as on every other map",
    (deep) => {
      vi.spyOn(StaminaManager.prototype, "getStamina").mockReturnValue({
        amount: 10n,
        settled_at: 0,
        remainder: 0,
      } as any);
      const spacing = 200;
      const slice = { SliceRules: { day_unit_seconds: 0, command_mask: 0n } };
      const rows = deep
        ? {
            ...slice,
            DeepRules: { ring_spacing: 6, growth: [100, 200], edge_rings: 1 },
            DeepDay: { day: 0n, size: 1 },
            SettlementRules: { spacing },
          }
        : slice;
      const { manager, components, structureHexes, armyHexes, exploredHexes } = createTestSetup({}, {}, rows);
      const start = deep ? deepCenter(spacing) : { col: TEST_FELT_CENTER, row: TEST_FELT_CENTER };
      components.Positions.set(TEST_ENTITY_ID.toString(), { alt: false, x: start.col, y: start.row });
      for (const hex of getHexesWithinRadius(start.col, start.row, 2))
        setNestedMapValue(exploredHexes, hex.col - TEST_FELT_CENTER, hex.row - TEST_FELT_CENTER, 1 as BiomeType);
      const army = getNeighborHexes(start.col, start.row)[0]!;
      const direction = getDirectionBetweenAdjacentHexes(start, army)!;
      const beyond = getNeighborHexes(army.col, army.row).find(
        (hex) => getDirectionBetweenAdjacentHexes(army, hex) === direction,
      )!;
      setNestedMapValue(armyHexes, army.col - TEST_FELT_CENTER, army.row - TEST_FELT_CENTER, {
        id: 55,
        owner: 0x999n,
      } as HexEntityInfo);

      const paths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

      const route = paths.get(ActionPaths.posKey(beyond))!.map(({ hex }) => ActionPaths.posKey(hex));
      expect(route).toHaveLength(4);
      expect(route).not.toContain(ActionPaths.posKey(army));
      expect(ActionPaths.getActionType(paths.get(ActionPaths.posKey(army)) ?? [])).not.toBe(ActionType.Move);
    },
  );

  it.each([23, 24])(
    "offers no path or refusal outside size one from distance %i, then reaches it after growth",
    (distance) => {
      const spacing = 200;
      const center = deepCenter(spacing);
      const day = { day: 0n, size: 1 };
      const { manager, components, structureHexes, armyHexes, exploredHexes } = createTestSetup(
        {},
        {},
        {
          SliceRules: { day_unit_seconds: 0, command_mask: 0n },
          SettlementRules: { spacing },
          DeepRules: { ring_spacing: 6, growth: [100, 200], edge_rings: 1 },
          DeepDay: day,
        },
      );
      const start = { col: center.col + distance, row: center.row };
      const outside = { col: center.col + 25, row: center.row };
      components.Positions.set(TEST_ENTITY_ID.toString(), { alt: false, x: start.col, y: start.row });
      for (const hex of getHexesWithinRadius(start.col, start.row, 2)) {
        setNestedMapValue(exploredHexes, hex.col - TEST_FELT_CENTER, hex.row - TEST_FELT_CENTER, 1 as BiomeType);
      }
      vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({
        amount: 100n,
        settled_at: 0,
        remainder: 0,
      } as any);
      const target = ActionPaths.posKey(outside);
      const paths = () => manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);
      const before = paths();
      expect(before.get(target)).toBeUndefined();
      expect(before.getRefusals().has(target)).toBe(false);
      day.size = 2;
      expect(ActionPaths.getActionType(paths().get(target)!)).toBe(ActionType.Move);
    },
  );

  it("adds no attack path two tiles away, not even for a archer army", () => {
    const { manager, components, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const adjacentKeys = new Set(
      getNeighborHexes(oldFeltStart.col, oldFeltStart.row).map((hex) => ActionPaths.posKey(hex)),
    );
    const targetHex = getHexesWithinRadius(oldFeltStart.col, oldFeltStart.row, 2).find(
      (hex) => !adjacentKeys.has(ActionPaths.posKey(hex)),
    )!;

    components.ExplorerTroops.get(TEST_ENTITY_ID.toString())!.troops.category = TroopType.Archer;
    setNestedMapValue(armyHexes, targetHex.col - TEST_FELT_CENTER, targetHex.row - TEST_FELT_CENTER, {
      owner: 0x999n,
    } as HexEntityInfo);
    vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({
      amount: 5n,
      settled_at: 0,
      remainder: 0,
    } as any);

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(actionPaths.get(ActionPaths.posKey(targetHex))).toBeUndefined();
  });

  it("says a structure off limits beside the army is off limits, not out of reach", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const [targetHex] = getNeighborHexes(oldFeltStart.col, oldFeltStart.row);
    setNestedMapValue(structureHexes, targetHex.col - TEST_FELT_CENTER, targetHex.row - TEST_FELT_CENTER, {
      owner: 0x999n,
    } as HexEntityInfo);
    vi.spyOn(configManager, "attacksOnlyUnownedStructures").mockReturnValue(true);
    vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({ amount: 50n, settled_at: 0, remainder: 0 } as any);

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(actionPaths.get(ActionPaths.posKey(targetHex))).toBeUndefined();
    expect(actionPaths.getRefusals().get(ActionPaths.posKey(targetHex))).toEqual({ reason: "off-limits" });
  });

  it("says an own holding next to the army takes no transfer where the game allows none", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    vi.spyOn(configManager, "helpTransfers").mockReturnValue([]);
    const holding = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];
    setNestedMapValue(structureHexes, holding.col - TEST_FELT_CENTER, holding.row - TEST_FELT_CENTER, {
      owner: 0x123n,
    } as HexEntityInfo);

    const actionPaths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    expect(actionPaths.get(ActionPaths.posKey(holding))).toBeUndefined();
    expect(actionPaths.getRefusals().get(ActionPaths.posKey(holding))).toEqual({ reason: "no-transfer" });
  });

  it("says a structure or an army beyond the army's step is too far, and nothing of the army's own tile", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const far = { col: oldFeltStart.col + 4, row: oldFeltStart.row };
    const index = (map: Map<number, Map<number, HexEntityInfo>>, hex: HexPosition, owner: bigint) =>
      setNestedMapValue(map, hex.col - TEST_FELT_CENTER, hex.row - TEST_FELT_CENTER, { owner } as HexEntityInfo);
    index(structureHexes, far, 0x999n);
    index(armyHexes, { col: far.col, row: far.row + 2 }, 0x999n);
    index(armyHexes, oldFeltStart, 0x123n);

    const refusals = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any).getRefusals();

    for (const hex of [far, { col: far.col, row: far.row + 2 }]) {
      expect(refusals.get(ActionPaths.posKey(hex))).toEqual({ reason: "too-far" });
    }
    expect(refusals.has(ActionPaths.posKey(oldFeltStart))).toBe(false);
  });
});

describe("ArmyActionManager food checks", () => {
  beforeEach(() => {
    vi.spyOn(configManager, "getCombatConfig").mockReturnValue({ stamina_attack_req: 5 } as any);
    vi.spyOn(configManager, "getTravelStaminaCost").mockReturnValue(1);
    vi.spyOn(configManager, "getExploreStaminaCost").mockReturnValue(1);
    vi.spyOn(configManager, "getMinTravelStaminaCost").mockReturnValue(1);
    vi.spyOn(configManager, "getTravelFoodCostConfig").mockReturnValue({
      travelWheatBurnAmount: 30,
      travelFishBurnAmount: 0,
      exploreWheatBurnAmount: 100,
      exploreFishBurnAmount: 0,
    } as any);
    vi.spyOn(StaminaManager.prototype, "getStamina").mockReturnValue({
      amount: 50n,
      settled_at: 0,
      remainder: 0,
    } as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Raising troops spends the realm's wheat; an army whose owner cannot feed the step has it refused on chain.
  it("refuses an explore and limits travel to the steps the owner's wheat pays for", () => {
    const { manager } = createTestSetup();
    vi.mocked(manager.getFood).mockReturnValue({ wheat: 99, fish: 0 });
    expect(manager.canExplore(0)).toBe(false);
    expect(manager.maxTravelSteps(0)).toBe(3);

    vi.mocked(manager.getFood).mockReturnValue({ wheat: 100, fish: 0 });
    expect(manager.canExplore(0)).toBe(true);
  });

  it("says why an unexplored neighbour offers no explore: the owner's wheat, or else the army's stamina", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const fog = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];
    exploredHexes.get(fog.col - TEST_FELT_CENTER)!.delete(fog.row - TEST_FELT_CENTER);
    const refusal = () =>
      manager
        .findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any)
        .getRefusals()
        .get(ActionPaths.posKey(fog));

    vi.mocked(manager.getFood).mockReturnValue({ wheat: 99, fish: 0 });
    expect(refusal()).toEqual({ reason: "food", of: "wheat", need: 100 });

    vi.mocked(manager.getFood).mockReturnValue({ wheat: 999, fish: 0 });
    vi.mocked(StaminaManager.prototype.getStamina).mockReturnValue({ amount: 0n, settled_at: 0, remainder: 0 } as any);
    expect(refusal()).toEqual({ reason: "stamina", need: 1 });
  });

  it("says the fish a step needs where the march is paid in fish, whatever wheat the owner holds", () => {
    vi.spyOn(configManager, "getTravelFoodCostConfig").mockReturnValue({
      travelWheatBurnAmount: 0,
      travelFishBurnAmount: 30,
      exploreWheatBurnAmount: 0,
      exploreFishBurnAmount: 100,
    } as ReturnType<typeof configManager.getTravelFoodCostConfig>);
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const [fog, known] = getNeighborHexes(oldFeltStart.col, oldFeltStart.row);
    exploredHexes.get(fog.col - TEST_FELT_CENTER)!.delete(fog.row - TEST_FELT_CENTER);
    vi.mocked(manager.getFood).mockReturnValue({ wheat: 999, fish: 29 });

    const refusals = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any).getRefusals();

    expect(refusals.get(ActionPaths.posKey(fog))).toEqual({ reason: "food", of: "fish", need: 100 });
    expect(refusals.get(ActionPaths.posKey(known))).toEqual({ reason: "food", of: "fish", need: 30 });
  });

  it("names the smallest stamina a route two tiles off needs, and nothing for a tile some route reaches", () => {
    vi.spyOn(configManager, "getTravelStaminaCost").mockReturnValue(30);
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    const near = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];
    const far = getNeighborHexes(near.col, near.row).find(
      (hex) =>
        !getNeighborHexes(oldFeltStart.col, oldFeltStart.row).some((n) => n.col === hex.col && n.row === hex.row),
    )!;
    setNestedMapValue(exploredHexes, far.col - TEST_FELT_CENTER, far.row - TEST_FELT_CENTER, 1 as BiomeType);

    const paths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    // 50 stamina: one 30-stamina step, not two.
    expect(ActionPaths.getActionType(paths.get(ActionPaths.posKey(near))!)).toBe(ActionType.Move);
    expect(paths.getRefusals().has(ActionPaths.posKey(near))).toBe(false);
    expect(paths.getRefusals().get(ActionPaths.posKey(far))).toEqual({ reason: "stamina", need: 60 });
  });

  it("says the second step of a route is out of food where the owner's wheat pays for one step only", () => {
    const { manager, structureHexes, armyHexes, exploredHexes, oldFeltStart } = createTestSetup();
    vi.mocked(manager.getFood).mockReturnValue({ wheat: 59, fish: 0 });
    const near = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];
    const far = getNeighborHexes(near.col, near.row).find(
      (hex) =>
        !getNeighborHexes(oldFeltStart.col, oldFeltStart.row).some((n) => n.col === hex.col && n.row === hex.row),
    )!;
    setNestedMapValue(exploredHexes, far.col - TEST_FELT_CENTER, far.row - TEST_FELT_CENTER, 1 as BiomeType);

    const paths = manager.findActionPaths(structureHexes, armyHexes, exploredHexes, 0, 0x123n as any);

    // 59 wheat at 30 a step pays for one step; the 50 stamina would pay for fifty.
    expect(ActionPaths.getActionType(paths.get(ActionPaths.posKey(near))!)).toBe(ActionType.Move);
    expect(paths.getRefusals().get(ActionPaths.posKey(far))).toEqual({ reason: "food", of: "wheat", need: 60 });
  });
});

describe("ArmyActionManager.moveArmy explore position-freshness guard", () => {
  it("rejects explore when path[0] differs from TileOccupancy", async () => {
    const systemCalls = {
      explorer_explore: vi.fn().mockResolvedValue({}),
      explorer_travel: vi.fn().mockResolvedValue({}),
    };
    const { manager, oldFeltStart } = createTestSetup(systemCalls);
    // Pick two adjacent neighbor hexes that both differ from oldFeltStart.
    // path[0] claims the army is at a neighbor (not the oldFeltStart that
    // TileOccupancy reports), so the freshness guard must reject.
    const neighbor1 = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];
    const neighbor2 = getNeighborHexes(neighbor1.col, neighbor1.row).find(
      (n) => n.col !== oldFeltStart.col || n.row !== oldFeltStart.row,
    )!;
    expect(neighbor2).toBeDefined();

    const actionPath = [
      { hex: { col: neighbor1.col, row: neighbor1.row }, actionType: ActionType.Explore },
      { hex: { col: neighbor2.col, row: neighbor2.row }, actionType: ActionType.Explore },
    ];

    const signer = { address: "0x123" } as any;

    await expect(manager.moveArmy(signer, actionPath as any, false)).rejects.toThrow(/drifted|position/i);
  });

  it("allows explore when path[0] matches TileOccupancy", async () => {
    const systemCalls = {
      explorer_explore: vi.fn().mockResolvedValue({ transaction_hash: "0x123" }),
      explorer_travel: vi.fn().mockResolvedValue({}),
    };
    const { manager, oldFeltStart } = createTestSetup(systemCalls);
    const neighbor = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];

    const actionPath = [
      { hex: { col: oldFeltStart.col, row: oldFeltStart.row }, actionType: ActionType.Explore },
      { hex: { col: neighbor.col, row: neighbor.row }, actionType: ActionType.Explore },
    ];

    const signer = { address: "0x123" } as any;

    await expect(manager.moveArmy(signer, actionPath as any, false)).resolves.toEqual({ transaction_hash: "0x123" });
  });

  it("rejects explore when an obsolete provisional coord reports the destination", async () => {
    const systemCalls = {
      explorer_explore: vi.fn().mockResolvedValue({}),
      explorer_travel: vi.fn().mockResolvedValue({}),
    };
    const { manager, oldFeltStart } = createTestSetup(systemCalls);
    // The path starts at a neighbor while ExplorerTroops still reports
    // oldFeltStart. Destination matching is not freshness evidence: movement
    // now starts only from the authoritative source coordinate.
    const neighbor = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];

    const actionPath = [
      { hex: { col: neighbor.col, row: neighbor.row }, actionType: ActionType.Explore },
      { hex: { col: oldFeltStart.col, row: oldFeltStart.row }, actionType: ActionType.Explore },
    ];

    const signer = { address: "0x123" } as any;

    await expect(manager.moveArmy(signer, actionPath as any, false)).rejects.toThrow(/drifted|position/i);
  });
});

describe("ArmyActionManager ethereal submissions", () => {
  it.each([
    [false, 100],
    [true, 100],
    [true, 101],
  ] as const)("packs the layer and follows contract row parity (alt=%s, row=%s)", async (alt, row) => {
    const explorer_explore = vi.fn().mockResolvedValue({});
    const { manager, components, oldFeltStart } = createTestSetup({ explorer_explore });
    oldFeltStart.row = row;
    Object.assign(components.Positions.get(TEST_ENTITY_ID.toString()), { alt, y: row });
    const stride = alt ? ETHEREAL_STRIDE : 1;
    const destination = {
      col: oldFeltStart.col + (row % 2 === 0 ? stride : 0),
      row: row + stride,
      direction: Direction.NORTH_EAST,
    };
    await manager.moveArmy(
      {} as any,
      [
        { hex: oldFeltStart, actionType: ActionType.Move },
        { hex: destination, actionType: ActionType.Explore },
      ],
      false,
    );
    expect(explorer_explore).toHaveBeenCalledWith(
      expect.objectContaining({
        directions: [destination.direction],
      }),
    );
  });

  it("rejects a stale surface path after the army crosses", async () => {
    const explorer_travel = vi.fn();
    const { manager, components, oldFeltStart } = createTestSetup({ explorer_travel });
    components.Positions.get(TEST_ENTITY_ID.toString()).alt = true;
    const destination = getNeighborHexes(oldFeltStart.col, oldFeltStart.row)[0];
    await expect(
      manager.moveArmy(
        {} as any,
        [
          { hex: oldFeltStart, actionType: ActionType.Move },
          { hex: destination, actionType: ActionType.Move },
        ],
        true,
      ),
    ).rejects.toThrow("Invalid travel direction");
  });
});
