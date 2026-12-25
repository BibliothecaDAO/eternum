// @vitest-environment jsdom
import { Euler, Vector3 } from "three";
import { afterEach, expect, it, vi } from "vitest";
import { ASPECT_HEX } from "@/tokens";
import {
  ASPECT_KNIGHT_SKINS,
  aspects,
  catalogOrder,
  StructureType,
  type TroopSkin,
  TroopTier,
  TroopType,
} from "@bibliothecadao/types";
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
  let model = ModelType.ShipArcher2;
  let inFrustum = true;
  const clipPresented: {
    entityId: number;
    motion: string;
    color: string;
    shieldEmblem?: TroopShieldEmblem;
    skin?: TroopSkin;
  }[][] = [];
  let moving = false;
  const prewarmTemplates = vi.fn(async () => {});
  const contentLadder = { armyModels: true, clipTroops: true };
  const armyRecord: {
    entityId: number;
    category: TroopType;
    tier: TroopTier;
    color: string;
    owner: { address: bigint };
    owningStructureId: number;
  } = {
    entityId: 42,
    category: TroopType.Knight,
    tier: TroopTier.T1,
    color: "#ffffff",
    owner: { address: 0x99n },
    owningStructureId: 7,
  };
  const manager = Object.assign(Object.create(ArmyManager.prototype), {
    store,
    contentLadder,
    armyPresentations: new Map([[42, armyRecord]]),
    visibleArmyOrder: [42],
    clipTroopPresentationBuffer: [],
    clipTroopPresentations: new Map(),
    clipTroopArmyLayer: {
      stepsFromRest: () => new Map(),
      armiesHeldByFights: () => new Set(),
      sync: (values: (typeof clipPresented)[number]) => {
        clipPresented.push(values.map((value) => ({ ...value })));
      },
      hasActor: () => false,
      update: vi.fn(),
      prewarmTemplates,
    },
    desiredClipTroopEntityIds: new Set(),
    readyClipTroopEntityIds: new Set(),
    activeClipTroopEntityIds: new Set(),
    armyModel: {
      getInstanceData: () => ({ position }),
      getAssignedModelType: () => model,
      getEntityMotion: () => (moving ? "run" : "idle"),
      getEntityGroundSpeed: () => (moving ? 2 : undefined),
      updateMovements: vi.fn(),
      flushInstanceUploads: vi.fn(),
      standMarksWith: () => {},
    },
    fxManager: { update: vi.fn() },
    pathRenderer: { update: vi.fn() },
    requestMovingArmyShadowRefresh: vi.fn(),
    labelPool: { flushBatch: vi.fn() },
    slotAuditFrameCounter: 0,
    platesAway: [],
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
  model = ModelType.Knight;
  tick();
  expect(clipPresented.at(-1)).toEqual([]);

  useUIStore.setState({ showBlankOverlay: false });
  model = ModelType.ShipArcher2;
  armyRecord.tier = TroopTier.T2;
  tick();
  expect(clipPresented.at(-1)).toEqual([]);

  model = ModelType.Knight;
  armyRecord.tier = TroopTier.T1;
  inFrustum = false;
  tick();
  expect(clipPresented.at(-1)).toEqual([]);

  inFrustum = true;
  tick(0.05, false);
  expect(clipPresented.at(-1)).toEqual([
    expect.objectContaining({ entityId: 42, motion: "idle", color: "#ffffff", shieldEmblem: undefined }),
  ]);

  const insight = aspects[3]!;
  writeRealm(store, 0, insight.id);
  moving = true;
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

  const held = { account: 0x99n, skin: ASPECT_KNIGHT_SKINS[insight.id].skin };
  store.applyFacts([{ model: "AccountSkin", key: "0x5c1", value: { ...held, account: "0x99", held: true } }]);
  tick(0.05, false);
  expect(clipPresented.at(-1)).toEqual([
    expect.objectContaining({
      entityId: 42,
      color: ASPECT_HEX[insight.id],
      skin: ASPECT_KNIGHT_SKINS[insight.id],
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

  await manager.prewarmExploreModels();
  expect(prewarmTemplates).toHaveBeenCalledTimes(1);

  useUIStore.setState({ showBlankOverlay: true });
  model = ModelType.Knight;
  tick();
  expect(clipPresented.at(-1)).toEqual([]);
});

it("turns an army toward its foe when its fight begins, and preserves existing heading across refreshArmyInstance", () => {
  const setEntityFacing = vi.fn();
  const updateInstance = vi.fn();
  const fighter = vi.fn(() => ({ faces: () => {} }));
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
      setEntityRing: vi.fn(),
      getInstanceData: vi.fn(() => ({ rotation: preservedRotation })),
      assignModelToEntity: vi.fn(),
      assignCosmeticToEntity: vi.fn(),
      clearCosmeticForEntity: vi.fn(),
      updateInstance,
      isEntityMoving: () => false,
      getEntityWorldPosition: () => undefined,
    },
    clipTroopArmyLayer: { fighter },
    resolveArmyPlacement: () => new Vector3(1, 0, 2),
    resolveArmyHeraldry: () => ({ clothColor: "#22aa44", shieldEmblem: undefined }),
    syncArmyAuxiliaryPresentation: vi.fn(),
  }) as ArmyManager;

  const fighters = [manager.combatFighter(42, target, false), manager.combatFighter(77, origin, true)];
  expect(setEntityFacing).not.toHaveBeenCalled();
  fighters.forEach((each) => each!.faces());
  expect(setEntityFacing).toHaveBeenNthCalledWith(1, 42, target);
  expect(setEntityFacing).toHaveBeenNthCalledWith(2, 77, origin);
  expect(fighter.mock.calls).toEqual([
    [42, target, false],
    [77, origin, true],
  ]);

  (
    manager as unknown as { refreshArmyInstance(army: unknown, slot: number, modelType: ModelType): void }
  ).refreshArmyInstance(armyRecord, 0, ModelType.Knight);
  expect(updateInstance).toHaveBeenCalledTimes(1);
  expect(updateInstance.mock.calls[0][4]).toBe(preservedRotation);
});
