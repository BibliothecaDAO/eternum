// @vitest-environment jsdom
import { Euler, Vector3 } from "three";
import { afterEach, expect, it, vi } from "vitest";
import { ASPECT_HEX } from "@/tokens";
import { aspects, catalogOrder, StructureType, TroopTier, TroopType } from "@bibliothecadao/types";
import { configManager } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { ModelType } from "@/three/types/army";
import type { TroopShieldEmblem } from "@/three/characters/clip-troops/troop-heraldry";
import { ArmyManager } from "./army-manager";

const originalOverlay = useUIStore.getState().showBlankOverlay;
afterEach(() => useUIStore.setState({ showBlankOverlay: originalOverlay }));

function writeRealm(store: NativeFactStore, order: number, homeAspect?: number) {
  store.applyFacts([
    {
      model: "Structure",
      key: "0x7",
      value: {
        game_id: 1,
        entity_id: 7,
        owner: "0x111",
        base: {
          category: StructureType.Realm,
          level: 0,
          created_at: "0x1",
          troop_max_guard_count: 0,
          troop_max_explorer_count: 3,
          starting_troops_granted: false,
        },
        resources_packed: "0x0",
        metadata: {
          realm_id: 1,
          village_realm: 0,
          mine_kind: 0,
          deepest_depth: 0,
          has_wonder: false,
          order,
        },
      },
    },
    {
      model: "HomeAspect",
      key: "0xa5",
      value: homeAspect !== undefined ? { game_id: 1, home: 7, aspect: homeAspect } : null,
    },
  ] as never);
}

it("routes T1 land troops to ClipTroopArmyLayer with live Aspect/Order heraldry from NativeFactStore and prewarms templates", async () => {
  const store = new NativeFactStore();
  configManager.setActiveGame(1);
  writeRealm(store, 0);

  const position = new Vector3();
  let model = ModelType.Archer2;
  let inFrustum = true;
  const presented: { entityId: number }[][] = [];
  const clipPresented: { entityId: number; motion: string; color: string; shieldEmblem?: TroopShieldEmblem }[][] = [];
  let pace: "walk" | "run" | undefined;
  const prewarmTemplates = vi.fn(async () => {});
  const contentLadder = { armyModels: true, proceduralCharacters: false, clipTroops: true };
  const armyRecord: {
    entityId: number;
    category: TroopType;
    tier: TroopTier;
    color: string;
    owningStructureId: number;
  } = {
    entityId: 42,
    category: TroopType.Knight,
    tier: TroopTier.T1,
    color: "#ffffff",
    owningStructureId: 7,
  };
  const manager = Object.assign(Object.create(ArmyManager.prototype), {
    store,
    contentLadder,
    armyPresentations: new Map([[42, armyRecord]]),
    visibleArmyOrder: [42],
    proceduralArmyPresentationBuffer: [],
    clipTroopPresentationBuffer: [],
    clipTroopPresentations: new Map(),
    clipTroopArmyLayer: {
      sync: (values: (typeof clipPresented)[number]) => {
        clipPresented.push(values.map((value) => ({ ...value })));
      },
      hasActor: () => false,
      update: vi.fn(),
      prewarmTemplates,
    },
    proceduralArmyPresentations: new Map(),
    desiredProceduralArmyEntityIds: new Set(),
    readyProceduralArmyEntityIds: new Set(),
    activeProceduralArmyEntityIds: new Set(),
    proceduralArmyCharacterLayer: {
      sync: (values: (typeof presented)[number]) => {
        presented.push(values.map((value) => ({ ...value })));
      },
      hasActor: () => false,
    },
    armyModel: {
      getInstanceData: () => ({ position }),
      getAssignedModelType: () => model,
      getEntityPace: () => pace,
      updateMovements: vi.fn(),
      flushInstanceUploads: vi.fn(),
    },
    fxManager: { update: vi.fn() },
    pathRenderer: { update: vi.fn() },
    requestMovingArmyShadowRefresh: vi.fn(),
    labelPool: { flushBatch: vi.fn() },
    slotAuditFrameCounter: 0,
    toNumericId: (id: number) => id,
    flushVisibleArmyPresentation: vi.fn(),
    updateVisibleArmyPresentation: vi.fn(),
    syncArmyBoundsForMovementState: vi.fn(),
  });
  const visibility = {
    cameraPosition: position,
    maxDistance: 100,
    visibilityManager: { isPointVisible: () => inFrustum },
  };
  const tick = (deltaTime = 0, paused = true) => manager.update(deltaTime, visibility, paused);

  useUIStore.setState({ showBlankOverlay: true });
  model = ModelType.Knight1;
  tick();
  expect(presented.at(-1)).toEqual([]);
  expect(clipPresented.at(-1)).toEqual([]);

  useUIStore.setState({ showBlankOverlay: false });
  model = ModelType.Archer2;
  tick();
  expect(presented.at(-1)).toEqual([]);

  model = ModelType.Knight1;
  inFrustum = false;
  tick();
  expect(clipPresented.at(-1)).toEqual([]);

  inFrustum = true;
  tick(0.05, false);
  expect(presented.at(-1)).toEqual([]);
  expect(clipPresented.at(-1)).toEqual([
    expect.objectContaining({ entityId: 42, motion: "idle", color: "#ffffff", shieldEmblem: undefined }),
  ]);

  const insight = aspects[3]!;
  writeRealm(store, 0, insight.id);
  pace = "run";
  tick(0.05, false);
  expect(clipPresented.at(-1)).toEqual([
    expect.objectContaining({
      entityId: 42,
      motion: "run",
      color: ASPECT_HEX[insight.id],
      shieldEmblem: { kind: "aspect", aspect: insight.id },
    }),
  ]);

  const giants = catalogOrder(1);
  writeRealm(store, giants.orderId);
  tick(0.05, false);
  expect(clipPresented.at(-1)).toEqual([
    expect.objectContaining({
      entityId: 42,
      color: ASPECT_HEX[giants.aspect!],
      shieldEmblem: { kind: "order", orderId: giants.orderId },
    }),
  ]);

  const reflection = catalogOrder(7);
  writeRealm(store, reflection.orderId, insight.id);
  tick(0.05, false);
  expect(clipPresented.at(-1)).toEqual([
    expect.objectContaining({
      entityId: 42,
      color: ASPECT_HEX[insight.id],
      shieldEmblem: { kind: "order", orderId: reflection.orderId },
    }),
  ]);

  writeRealm(store, 0);
  armyRecord.color = "#22aa44";
  tick(0.05, false);
  expect(clipPresented.at(-1)).toEqual([
    expect.objectContaining({ entityId: 42, color: "#22aa44", shieldEmblem: undefined }),
  ]);

  model = ModelType.ShipKnight1;
  tick(0.05, false);
  expect(clipPresented.at(-1)).toEqual([]);

  contentLadder.proceduralCharacters = true;
  writeRealm(store, 0, insight.id);
  tick(0.05, false);
  expect(presented.at(-1)).toEqual([
    expect.objectContaining({ entityId: 42, isNaval: true, primaryColor: ASPECT_HEX[insight.id] }),
  ]);

  model = ModelType.Archer2;
  armyRecord.tier = TroopTier.T2;
  tick(0.05, false);
  expect(presented.at(-1)).toEqual([
    expect.objectContaining({ entityId: 42, isNaval: false, primaryColor: ASPECT_HEX[insight.id] }),
  ]);

  contentLadder.proceduralCharacters = false;
  armyRecord.tier = TroopTier.T1;

  await manager.prewarmExploreModels();
  expect(prewarmTemplates).toHaveBeenCalledTimes(1);

  useUIStore.setState({ showBlankOverlay: true });
  model = ModelType.Knight1;
  tick();
  expect(clipPresented.at(-1)).toEqual([]);
});

it("turns both attacker and defender toward each other in playCombatClips and preserves existing heading across refreshArmyInstance", () => {
  const setEntityFacing = vi.fn();
  const updateInstance = vi.fn();
  const strike = vi.fn();
  const takeBlow = vi.fn();
  const preservedRotation = new Euler(0, 1.35, 0);
  const origin = new Vector3(1, 0, 2);
  const target = new Vector3(5, 0, 2);
  const armyRecord = {
    entityId: 42,
    hexCoords: { getContract: () => ({ x: 10, y: 12 }), getNormalized: () => ({ x: 10, y: 12 }) },
    owner: { address: 0x111n },
    category: TroopType.Knight,
    tier: TroopTier.T1,
    color: "#22aa44",
    isMine: true,
    isAlly: false,
    troopCount: 100,
    currentStamina: 50,
    maxStamina: 100,
    matrixIndex: 0,
  };
  const manager = Object.assign(Object.create(ArmyManager.prototype), {
    scale: new Vector3(1, 1, 1),
    armyPresentations: new Map(),
    armyModel: {
      setEntityFacing,
      getInstanceData: vi.fn(() => ({ rotation: preservedRotation })),
      assignModelToEntity: vi.fn(),
      assignCosmeticToEntity: vi.fn(),
      clearCosmeticForEntity: vi.fn(),
      updateInstance,
      isEntityMoving: () => false,
      getEntityWorldPosition: () => undefined,
    },
    clipTroopArmyLayer: { strike, takeBlow },
    resolveArmyPlacement: () => new Vector3(1, 0, 2),
    resolveArmyHeraldry: () => ({ clothColor: "#22aa44", shieldEmblem: undefined }),
    syncArmyAuxiliaryPresentation: vi.fn(),
  }) as ArmyManager;

  manager.playCombatClips(42, 77, origin, target);
  expect(setEntityFacing).toHaveBeenNthCalledWith(1, 42, target);
  expect(setEntityFacing).toHaveBeenNthCalledWith(2, 77, origin);
  expect(strike).toHaveBeenCalledWith(42, target);
  expect(takeBlow).toHaveBeenCalledWith(77, origin);

  (
    manager as unknown as { refreshArmyInstance(army: unknown, slot: number, modelType: ModelType): void }
  ).refreshArmyInstance(armyRecord, 0, ModelType.Knight1);
  expect(updateInstance).toHaveBeenCalledTimes(1);
  expect(updateInstance.mock.calls[0][4]).toBe(preservedRotation);
});
