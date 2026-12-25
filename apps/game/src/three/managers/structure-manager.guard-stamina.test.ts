// @vitest-environment jsdom
// @vitest-environment jsdom
import { setBlockTimestampSource } from "@bibliothecadao/eternum";
import { StructureType, TileOccupier, TroopType, orderAspect, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { Matrix4, Object3D, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import rowFixture from "../../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { getGameModeConfig } from "@/config/game-modes";
import { MODE_MODEL_PATHS } from "../constants/mode-model-paths";
import { GAME_FAMILIES } from "../../../../../config/source/common/native-preset-modes";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";
import type { StructurePlate } from "../map-plates/map-plate-model";
import { CameraView } from "../scenes/camera-view";
import {
  SITE_LANDMARK_MODEL_INDEX,
  frontierSiteComposition,
  ruinVariantModelIndex,
} from "../structures/frontier-beast";
import { ruinVariantForHex } from "../structures/ruin-kit";
import { SettlementModel } from "../structures/settlement-model";
import { SitesGoingDown } from "../structures/sites-going-down";
import { createAsyncPassFence, createCoalescedAsyncUpdateRunner } from "./manager-update-convergence";
import { FXManager, type TroopNumberPlace } from "./fx-manager";
import { StructureManager } from "./structure-manager";
import { GroundLights } from "../terrain/ground-lights";
import { STRUCTURE_GROUND_LIGHTS } from "../structures/structure-ground-lights";
import { campBeside, placeSite, SITE, SITE_TILE } from "@/ui/features/frontier/sites/site-fixture";
import { WorldSpatialProjection } from "@bibliothecadao/eternum/game-sync";
import type { SiteKind } from "@bibliothecadao/eternum";

const REALM = 7;

afterEach(() => {
  setBlockTimestampSource(null);
  useAccountStore.getState().setGameplayAccount(null, null);
  useChainTimeStore.setState({ nowMs: null });
});

/** The chain's time at a second, as a confirmed head binds it: the stamina clock and the app's clock agree. */
const chainAt = (seconds: number) => {
  setBlockTimestampSource(() => seconds);
  useChainTimeStore.setState({ nowMs: seconds * 1000 });
};

const realmWithGuard = (tier: "T2" | "T3", stamina: { amount: number; settledAt: number }) => {
  const { store, row } = frontierDay();
  store.applyFacts([
    { model: "Structure", key: "0x7", value: { ...row, base: { ...row.base, troop_max_guard_count: 1 } } },
    {
      model: "Guard",
      key: "0x9a0",
      value: {
        game_id: 1,
        structure_id: REALM,
        slot: 0,
        troops: {
          ...rowFixture.expected.value.troops,
          tier,
          count: String(300n * RESOURCE_PRECISION_BIGINT),
          stamina: { Inline: { amount: String(stamina.amount), settled_at: String(stamina.settledAt), remainder: 0 } },
        },
        destroyed_tick: 0,
        oaths: 0,
      },
    },
  ] as never);
  return store;
};

/**
 * The structure manager with the realm labelled on the map, as a visible pass leaves it: its facts cached with its
 * guard's count (and no stamina), its plate drawn. Only what the plate refresh reads is set.
 */
const managerOver = (store: ReturnType<typeof realmWithGuard>, tier: number) => {
  const plates: StructurePlate[] = [];
  const manager = Object.assign(Object.create(StructureManager.prototype), {
    store,
    realmBaneSlots: [],
    isDestroyed: false,
    currentCameraView: CameraView.Medium,
    compactLabelIds: new Set([REALM]),
    metrics: { structureInfoCacheHits: 0, structureInfoCacheMisses: 0, compactLabelsShown: 1 },
    fxManager: new FXManager(),
    guardsAwaitingBlows: new Map(),
    worldSpatialProjection: { getStructure: () => ({ entityId: REALM }) },
    sitesOfLastFights: new Map(),
    structureInfoCache: new Map([
      [
        REALM,
        {
          entityId: REALM,
          structureName: "Niziz",
          structureType: StructureType.Realm,
          level: 0,
          hasWonder: false,
          mineKind: undefined,
          isMine: false,
          isAlly: false,
          owner: { address: 9n, ownerName: "Tamsin", guildName: "" },
          guardArmies: [{ slot: 0, category: "Knight", tier, count: 300 }],
          incomingTroopArrivals: [],
        },
      ],
    ]),
    resolveStructureCompactLabelPosition: () => new Vector3(),
    plates: { setLabel: vi.fn(({ plate }: { plate: StructurePlate }) => plates.push(plate)), removeLabel: vi.fn() },
  }) as { refreshLivePlates(): void };
  /** The guard's stamina on the plate the refresh last said. */
  const said = () => {
    manager.refreshLivePlates();
    return plates.at(-1)!.guards![0].stamina;
  };
  return { said, plates };
};

describe("a structure's guard stamina on its map plate, as the chain's time runs on", () => {
  const { stamina_gain_per_tick: gain, stamina_explore_stamina_cost: perExplore } =
    release.definition.rules.troop_stamina_config;
  const tick = Number(release.definition.rules.tick_config.armies_tick_in_seconds);

  it("regenerates a Frontier guard each armies tick and caps it at its game's maximum, with no tier bonus", () => {
    const store = realmWithGuard("T3", { amount: 60, settledAt: 2 * tick });
    const { said } = managerOver(store, 3);
    chainAt(3 * tick - 1);
    expect(said()).toEqual({ current: 60, max: 150, perExplore });
    chainAt(3 * tick);
    expect(said()).toEqual({ current: 60 + gain, max: 150, perExplore });
    chainAt((2 + 150) * tick);
    expect(said()).toEqual({ current: 150, max: 150, perExplore });
  });
});

it("presents a beaten Veil boss's Outpost, its clearing player's, from its occupier after the structure and guard are gone", () => {
  const { store, site } = campBeside("VeilBoss");
  store.applyFacts([
    {
      model: "ExpeditionSite",
      key: "0x72",
      value: { ...site, clear: { explorer_id: 201n, home_id: 7n, reward: null } },
    },
    { model: "Structure", key: "0x71", value: null },
    { model: "Guard", key: "0x73", value: null },
    {
      model: "TileOccupancy",
      key: "0x7710",
      value: { game_id: 1, ...SITE_TILE, entity_id: SITE, category: TileOccupier.SupplyPost, is_structure: true },
    },
  ] as never);
  const projection = new WorldSpatialProjection({ store });
  projection.start();
  expect(projection.getStructure(SITE)).toMatchObject({
    clearedSite: true,
    hexCoords: SITE_TILE,
    occupierType: TileOccupier.SupplyPost,
  });
  const manager = Object.assign(Object.create(StructureManager.prototype), {
    store,
    realmBaneSlots: [],
    worldSpatialProjection: projection,
    structureInfoCache: new Map(),
    sitesOfLastFights: new Map(),
    unpresentableStructures: new Set(),
    metrics: { structureInfoCacheHits: 0, structureInfoCacheMisses: 0 },
    updateTimedLabelTracking: vi.fn(),
  }) as StructureManager;
  expect(manager.getStructureMarkerFacts(SITE)).toEqual({
    isAlly: false,
    isMine: false,
    ownerAddress: 0x111n,
    structureType: StructureType.VeilBoss,
    hasWonder: false,
    aspect: null,
  });
  projection.dispose();
});

describe("Frontier camp and Outpost models", () => {
  const mode = getGameModeConfig(GAME_FAMILIES.frontier);

  const makeModel = (settlement = false) => {
    const matrices: Matrix4[] = [];
    return Object.assign(settlement ? Object.create(SettlementModel.prototype) : {}, {
      kind: settlement ? "realm" : "village",
      height: settlement ? 0.9 : 0.73,
      matrices,
      setMatrixAt: vi.fn((_index: number, matrix: Matrix4) => {
        matrices.push(matrix.clone());
      }),
      setCount: vi.fn(),
      setOrderAt: vi.fn(),
      setRelationshipAt: vi.fn(),
      setWonderEntityAt: vi.fn(),
    });
  };

  const placementOf = (matrix: Matrix4) => {
    const position = new Vector3().setFromMatrixPosition(matrix);
    const scale = new Vector3().setFromMatrixScale(matrix);
    return {
      x: Number(position.x.toFixed(4)),
      y: Number(position.y.toFixed(4)),
      z: Number(position.z.toFixed(4)),
      scale: Number(scale.x.toFixed(4)),
    };
  };

  const bindManager = (modelsByType: Map<StructureType, Map<number, ReturnType<typeof makeModel>>>) => {
    const dummy = new Object3D();
    const manager = Object.assign(Object.create(StructureManager.prototype), {
      mode,
      structureModelPaths: MODE_MODEL_PATHS[mode.id].structureModelPaths,
      structureModels: modelsByType,
      structureInstanceBindings: new Map(),
      structureInstanceSlots: new Map(),
      structureInstanceFreeSlots: new Map(),
      structureModelDrawCounts: new Map(),
      sitesLeaving: new Set(),
      sitesGoingDown: new SitesGoingDown({ lay: () => null, fade: () => {} }),
      dummy,
      scratchPosition: new Vector3(),
      resolveVisibleStructureRotationY: () => 0,
      syncVisibleStructurePresentation: vi.fn(),
      lightGroundAround: vi.fn(),
    }) as {
      dummy: Object3D;
      getStructureModelIndices(structure: unknown): number[];
      addVisibleStructureInstance(structure: unknown, retain: Set<number>, dirty: Set<unknown>): void;
    };
    return manager;
  };

  it("composes a guarded camp from its camp model and its rigged beast guard at the composed offset", () => {
    const campModel = makeModel();
    const composition = frontierSiteComposition(StructureType.Camp);
    const mounted: Array<{ position: Vector3; rotationY: number; catalogScale: number; species: string }> = [];
    const manager = Object.assign(
      bindManager(new Map([[StructureType.Camp, new Map([[SITE_LANDMARK_MODEL_INDEX, campModel]])]])),
      {
        beastLayerOf: () => 0,
        riggedBeasts: {
          mount: (_id: number, placement: (typeof mounted)[number]) =>
            mounted.push({ ...placement, position: placement.position.clone() }),
        },
      },
    );
    const structure = {
      entityId: SITE,
      structureName: "Galecrag",
      hexCoords: { col: 0, row: 0 },
      stage: 0,
      level: 0,
      isMine: false,
      isAlly: false,
      owner: { address: 0n, ownerName: "", guildName: "" },
      structureType: StructureType.Camp,
      hasWonder: false,
      frontierBeast: { beast: "ettin" as const, name: "Ettin", scale: 0.85 },
    };
    expect(manager.getStructureModelIndices(structure)).toEqual([SITE_LANDMARK_MODEL_INDEX]);
    manager.addVisibleStructureInstance(structure, new Set(), new Set());
    expect(campModel.matrices).toHaveLength(1);
    expect(placementOf(campModel.matrices[0])).toEqual({
      x: 0,
      y: 0,
      z: composition.baseZ,
      scale: composition.baseScale,
    });
    expect(mounted).toEqual([
      {
        species: "ettin",
        position: new Vector3(0, composition.beastY, composition.beastZ),
        rotationY: 0,
        catalogScale: 0.85,
        layer: 0,
      },
    ]);
    expect(manager.dummy.position.toArray()).toEqual([0, 0, 0]);
    expect(manager.dummy.scale.toArray()).toEqual([1, 1, 1]);
  });

  it("selects a deterministic seeded ruin variant per hex and preserves it after clearing", () => {
    const manager = bindManager(new Map());
    const coords = { col: 14, row: -9 };
    const expectedIndex = ruinVariantModelIndex(ruinVariantForHex(coords.col, coords.row));
    const guardedRigged = {
      entityId: SITE,
      structureName: "Fallen Hold",
      hexCoords: coords,
      stage: 0,
      level: 0,
      isMine: false,
      isAlly: false,
      owner: { address: 0n, ownerName: "", guildName: "" },
      structureType: StructureType.Ruin,
      hasWonder: false,
      frontierBeast: { beast: "wyvern" as const, name: "Wyvern", scale: 1.35 },
    };
    const cleared = { ...guardedRigged, frontierBeast: undefined };
    expect(manager.getStructureModelIndices(guardedRigged)).toEqual([expectedIndex]);
    expect(manager.getStructureModelIndices(cleared)).toEqual([expectedIndex]);
  });

  it("prewarms the explore sites' models and the beasts' attack effects, loading no beast before one is seen", async () => {
    const ensured: Array<[StructureType, number]> = [];
    const prewarmEffects = vi.fn(async () => {});
    const manager = Object.assign(Object.create(StructureManager.prototype), {
      isDestroyed: false,
      structureModelPaths: MODE_MODEL_PATHS[mode.id].structureModelPaths,
      structureModels: new Map(),
      ensureStructureModel: vi.fn(async (type: StructureType, index: number) => {
        ensured.push([type, index]);
      }),
      riggedBeasts: { prewarmEffects },
    }) as { prewarmExploreModels(): Promise<void> };

    await manager.prewarmExploreModels();

    expect(ensured).toContainEqual([StructureType.Camp, SITE_LANDMARK_MODEL_INDEX]);
    expect(ensured).toContainEqual([StructureType.VeilBoss, SITE_LANDMARK_MODEL_INDEX]);
    expect(new Set(ensured.map(([type]) => type))).toEqual(
      new Set([StructureType.Camp, StructureType.Rift, StructureType.Ruin, StructureType.VeilBoss]),
    );
    expect(prewarmEffects).toHaveBeenCalledTimes(1);
  });

  it("keeps a rigged beast mounted across a guard-row refresh so an active attack is not cut off", () => {
    const ruinModel = Object.assign(makeModel(), { removeInstance: vi.fn() });
    const expectedIndex = ruinVariantModelIndex(ruinVariantForHex(0, 0));
    const mount = vi.fn();
    const unmount = vi.fn();
    const fighter = vi.fn();
    const manager = Object.assign(bindManager(new Map([[StructureType.Ruin, new Map([[expectedIndex, ruinModel]])]])), {
      shouldDiscardVisibleStructurePass: () => false,
      hasCosmeticSkin: () => false,
      beastLayerOf: () => 0,
      applyPendingModelBounds: vi.fn(),
      finalizeVisibleStructurePass: vi.fn(),
      riggedBeasts: { mount, unmount, fighter },
    }) as unknown as {
      commitVisibleStructureDiff(
        snapshot: Record<string, never>,
        diff: { visibleIds: number[]; leaving: number[]; entering: unknown[] },
      ): boolean;
      combatFighter(entityId: number, foe: Vector3, fallsInFight: boolean): unknown;
    };

    const guardedWyvern = {
      entityId: SITE,
      structureName: "Sunken Keep",
      hexCoords: { col: 0, row: 0 },
      stage: 0,
      level: 0,
      isMine: false,
      isAlly: false,
      owner: { address: 0n, ownerName: "", guildName: "" },
      structureType: StructureType.Ruin,
      hasWonder: false,
      frontierBeast: { beast: "wyvern" as const, name: "Wyvern", scale: 1.35 },
    };

    manager.commitVisibleStructureDiff({}, { visibleIds: [SITE], leaving: [], entering: [guardedWyvern] });
    manager.combatFighter(SITE, new Vector3(2, 0, 1), false);
    manager.commitVisibleStructureDiff({}, { visibleIds: [SITE], leaving: [SITE], entering: [guardedWyvern] });

    expect(unmount).not.toHaveBeenCalled();
    expect(mount).toHaveBeenCalledTimes(2);
    expect(fighter).toHaveBeenCalledWith(SITE, new Vector3(2, 0, 1), false);

    const clearedRuin = { ...guardedWyvern, frontierBeast: undefined };
    manager.commitVisibleStructureDiff({}, { visibleIds: [SITE], leaving: [SITE], entering: [clearedRuin] });

    expect(unmount).toHaveBeenCalledTimes(1);
    expect(unmount).toHaveBeenCalledWith(SITE);
  });

  it("stands resting beasts on camp and ruin sites facing the camera and hands their fights to the rigged layer", () => {
    const campModel = Object.assign(makeModel(), { removeInstance: vi.fn() });
    const ruinModel = Object.assign(makeModel(), { removeInstance: vi.fn() });
    const riggedMount = vi.fn();
    const fighter = vi.fn();
    const base = bindManager(
      new Map([
        [StructureType.Camp, new Map([[SITE_LANDMARK_MODEL_INDEX, campModel]])],
        [StructureType.Ruin, new Map([[ruinVariantModelIndex(ruinVariantForHex(13, 19)), ruinModel]])],
      ]),
    );
    const manager = Object.assign(base, {
      resolveVisibleStructureRotationY: StructureManager.prototype["resolveVisibleStructureRotationY"],
      syncVisibleStructurePresentation: (_structure: unknown, rotationY: number) => {
        base.dummy.position.set(0, 0, 0);
        base.dummy.rotation.set(0, rotationY, 0);
        base.dummy.scale.set(1, 1, 1);
        base.dummy.updateMatrix();
      },
      shouldDiscardVisibleStructurePass: () => false,
      hasCosmeticSkin: () => false,
      beastLayerOf: () => 0,
      applyPendingModelBounds: vi.fn(),
      finalizeVisibleStructurePass: vi.fn(),
      riggedBeasts: { mount: riggedMount, unmount: vi.fn(), fighter },
    }) as unknown as {
      commitVisibleStructureDiff(
        snapshot: Record<string, never>,
        diff: { visibleIds: number[]; leaving: number[]; entering: unknown[] },
      ): boolean;
      combatFighter(entityId: number, foe: Vector3, fallsInFight: boolean): unknown;
    };

    const guardedCamp = {
      entityId: SITE,
      structureName: "Ettin Camp",
      hexCoords: { col: 7, row: 11 },
      stage: 0,
      level: 0,
      isMine: false,
      isAlly: false,
      owner: { address: 0n, ownerName: "", guildName: "" },
      structureType: StructureType.Camp,
      hasWonder: false,
      frontierBeast: { beast: "ettin" as const, name: "Ettin", scale: 1.25 },
    };
    const guardedRuin = {
      ...guardedCamp,
      entityId: SITE + 1,
      structureName: "Wyvern Ruin",
      hexCoords: { col: 13, row: 19 },
      structureType: StructureType.Ruin,
      frontierBeast: { beast: "wyvern" as const, name: "Wyvern", scale: 1.35 },
    };

    manager.commitVisibleStructureDiff(
      {},
      { visibleIds: [SITE, SITE + 1], leaving: [], entering: [guardedCamp, guardedRuin] },
    );
    expect(riggedMount).toHaveBeenCalledWith(SITE, expect.objectContaining({ species: "ettin", rotationY: 0 }));
    expect(riggedMount).toHaveBeenCalledWith(SITE + 1, expect.objectContaining({ species: "wyvern", rotationY: 0 }));

    const attacker = new Vector3(-3, 0, 0);
    manager.combatFighter(SITE, attacker, true);
    expect(fighter).toHaveBeenCalledWith(SITE, attacker, true);
  });

  it("draws the beast of a site its own step uncovered and cleared for its fight alone, once its model is loaded", () => {
    const { store, site } = campBeside();
    placeSite(store);
    store.applyFacts([
      {
        model: "ExpeditionSite",
        key: "0x72",
        value: { ...site, clear: { explorer_id: 201n, home_id: 7n, reward: null } },
      },
      { model: "Structure", key: "0x71", value: null },
      { model: "Guard", key: "0x73", value: null },
    ] as never);
    const projection = new WorldSpatialProjection({ store });
    projection.start();
    const beast = { strike: vi.fn() };
    const mounted = new Set<number>();
    const loaded = new Set<string>();
    const riggedBeasts = {
      hasSpecies: (species: string) => loaded.has(species),
      ensureSpecies: vi.fn(async (species: string) => void loaded.add(species)),
      mount: vi.fn((entityId: number) => void mounted.add(entityId)),
      unmount: vi.fn((entityId: number) => void mounted.delete(entityId)),
      fighter: vi.fn((entityId: number) => (mounted.has(entityId) ? beast : undefined)),
    };
    const manager = Object.assign(bindManager(new Map()), {
      store,
      worldSpatialProjection: projection,
      scratchCompactLabelPosition: new Vector3(),
      beastLayerOf: () => 0,
      riggedBeasts,
    }) as unknown as Pick<StructureManager, "combatFighter">;
    const army = new Vector3(-3, 0, 0);

    expect(manager.combatFighter(SITE, army, false, TroopType.Knight)).toBeUndefined();
    expect(manager.combatFighter(SITE, army, true, TroopType.Knight)).toBeUndefined();
    expect(riggedBeasts.ensureSpecies).toHaveBeenCalledOnce();
    expect(manager.combatFighter(SITE, army, true, TroopType.Knight)).toBe(beast);
    expect(riggedBeasts.fighter).toHaveBeenLastCalledWith(SITE, army, true);
    expect(riggedBeasts.mount).toHaveBeenCalledOnce();
    expect([...mounted]).toEqual([]);
    projection.dispose();
  });

  it("swaps a standing Veil boss live to the Outpost flying its holder's Order banner in their Aspect to every viewer", async () => {
    const { store } = campBeside("VeilBoss");
    placeSite(store, SITE, "VeilBoss");
    const projection = new WorldSpatialProjection({ store });
    projection.start();
    const baseHome = store.require("Structure", { game_id: 1, entity_id: REALM });
    store.applyFacts([
      { model: "Structure", key: "0x7", value: { ...baseHome, metadata: { ...baseHome.metadata, order: 1 } } },
    ] as never);
    const home = store.require("Structure", { game_id: 1, entity_id: REALM });
    useAccountStore.getState().setGameplayAccount({ address: `0x${home.owner.toString(16)}` } as never, null);

    const makeTrackedModel = (settlement = false) => {
      const model = makeModel(settlement);
      let count = 0;
      const removeInstance = vi.fn();
      model.setCount = vi.fn((next: number) => {
        count = next;
      });
      return Object.assign(model, {
        removeInstance,
        getCount: () => count,
      });
    };

    const outpost = makeTrackedModel(true);
    const mountedBeasts = new Set<number>();
    const mount = vi.fn((entityId: number) => mountedBeasts.add(entityId));
    const unmount = vi.fn((entityId: number) => mountedBeasts.delete(entityId));
    const initialRenderable = projection.getStructure(SITE)!;
    const manager = Object.assign(
      bindManager(new Map([[StructureType.VeilBoss, new Map([[SITE_LANDMARK_MODEL_INDEX, outpost]])]])),
      {
        store,
        isDestroyed: false,
        currentChunk: "0,0",
        worldSpatialProjection: projection,
        storeUnsubscribes: [] as (() => void)[],
        cosmeticStructureModels: new Map(),
        structureInfoCache: new Map(),
        sitesOfLastFights: new Map(),
        unpresentableStructures: new Set(),
        battleDirectionsByStructure: new Map(),
        incomingTroopArrivalsByStructure: new Map(),
        previousVisibleIds: new Set<number>(),
        visibleStructureCount: 0,
        visibleStructurePassFence: createAsyncPassFence(),
        pendingVisibleStructureWorkLane: "visible",
        shouldRefreshExistingStructures: false,
        pendingVisibleStructureRefreshIds: new Set<number>(),
        isUpdatingVisibleStructures: false,
        visibleStructureWindow: {
          chunkKey: "0,0",
          bounds: {
            alt: false,
            minCol: SITE_TILE.col - 2,
            maxCol: SITE_TILE.col + 2,
            minRow: SITE_TILE.row - 2,
            maxRow: SITE_TILE.row + 2,
          },
          structures: new Map([[SITE, initialRenderable]]),
        },
        metrics: {
          structureInfoCacheHits: 0,
          structureInfoCacheMisses: 0,
          compactLabelsShown: 0,
          visibleStructureChangeSetUpdates: 0,
        },
        updateTimedLabelTracking: vi.fn(),
        compactLabelIds: new Set<number>(),
        beastLayerOf: () => 0,
        applyPendingModelBounds: vi.fn(),
        finalizeVisibleStructurePass: vi.fn(),
        refreshStructurePlate: vi.fn(),
        removeStructurePresentation: vi.fn(),
        riggedBeasts: {
          hasSpecies: () => true,
          ensureSpecies: vi.fn(async () => {}),
          forEachMountedEntityId: (cb: (entityId: number) => void) => mountedBeasts.forEach(cb),
          mount,
          unmount,
          fighter: vi.fn(),
        },
      },
    );
    const liveManager = manager as unknown as {
      runVisibleStructuresUpdate: () => Promise<void>;
      flushPendingVisibleStructureRefresh(): Promise<boolean>;
      handleStructureProjectionChanges(changes: unknown): void;
      subscribeToStructurePresentationComponents(): void;
      requestVisibleStructuresRefresh(options?: { refreshExisting?: boolean }): Promise<void>;
      resolveStructureInfoByEntityId(id: number): Record<string, unknown> | undefined;
      getStructureModelIndices(structure: unknown): number[];
      storeUnsubscribes: (() => void)[];
      structureInfoCache: Map<number, unknown>;
    };
    liveManager.runVisibleStructuresUpdate = createCoalescedAsyncUpdateRunner(() =>
      liveManager.flushPendingVisibleStructureRefresh(),
    );
    const refreshSpy = vi.spyOn(liveManager, "requestVisibleStructuresRefresh");
    const unsubscribeProjection = projection.subscribeStructures((changes) =>
      liveManager.handleStructureProjectionChanges(changes),
    );
    liveManager.subscribeToStructurePresentationComponents();

    await liveManager.requestVisibleStructuresRefresh();
    expect(mount).toHaveBeenCalledTimes(1);
    expect(mount.mock.calls[0][0]).toBe(SITE);
    expect(outpost.getCount()).toBe(0);

    refreshSpy.mockClear();
    store.applyFacts([
      {
        model: "ExpeditionSite",
        key: "0x72",
        value: {
          ...store.require("ExpeditionSite", { game_id: 1, entity_id: SITE }),
          clear: { explorer_id: 201n, home_id: 7n, reward: null },
        },
      },
      { model: "Structure", key: "0x71", value: null },
      { model: "Guard", key: "0x73", value: null },
      {
        model: "TileOccupancy",
        key: "0x7101",
        value: { game_id: 1, ...SITE_TILE, entity_id: SITE, category: TileOccupier.SupplyPost, is_structure: true },
      },
    ] as never);
    projection.flush();

    expect(refreshSpy).toHaveBeenCalled();
    await Promise.all(refreshSpy.mock.results.map((result) => result.value));

    const post = liveManager.resolveStructureInfoByEntityId(SITE)!;
    expect(post).toMatchObject({
      entityId: SITE,
      structureType: StructureType.VeilBoss,
      supplyPost: true,
      isMine: true,
      realmOrder: home.metadata.order,
      owner: { address: home.owner },
    });
    expect(liveManager.getStructureModelIndices(post)).toEqual([SITE_LANDMARK_MODEL_INDEX]);
    expect(unmount).toHaveBeenCalledWith(SITE);
    expect(mountedBeasts.size).toBe(0);
    expect(outpost.getCount()).toBe(1);
    expect(placementOf(outpost.matrices[0]).scale).toBe(1);
    expect(outpost.setOrderAt).toHaveBeenLastCalledWith(0, 1, orderAspect(1));
    expect(outpost.setRelationshipAt).not.toHaveBeenCalled();

    useAccountStore.getState().setGameplayAccount({ address: "0x9999" } as never, null);
    liveManager.structureInfoCache.clear();
    await liveManager.requestVisibleStructuresRefresh({ refreshExisting: true });
    expect(outpost.setOrderAt).toHaveBeenLastCalledWith(0, 1, orderAspect(1));
    expect(outpost.setRelationshipAt).not.toHaveBeenCalled();

    unsubscribeProjection();
    for (const unsubscribe of liveManager.storeUnsubscribes) unsubscribe();
    projection.dispose();
  });
});

it("keeps a camp as it stood while its beast fights its last fight, and lets go of it as that fight is over, its fire going out", () => {
  vi.useFakeTimers();
  const { store, site } = campBeside();
  placeSite(store);
  const projection = new WorldSpatialProjection({ store });
  projection.start();
  const beast = { fall: vi.fn() };
  const unmount = vi.fn();
  const removed = vi.fn();
  const lights = new GroundLights();
  lights.set(`structure:${SITE}`, 0, 0, STRUCTURE_GROUND_LIGHTS[StructureType.Camp]!);
  const firelight = () => (lights.follow(0, 0), lights.read(0, 0).r);
  const burning = firelight();
  const manager = Object.assign(Object.create(StructureManager.prototype), {
    store,
    worldSpatialProjection: projection,
    structureInfoCache: new Map([[SITE, { entityId: SITE, structureType: StructureType.Camp }]]),
    sitesOfLastFights: new Map(),
    unpresentableStructures: new Set(),
    removeStructurePresentation: removed,
    structureInstanceBindings: new Map(),
    requestVisibleStructuresRefreshForEntities: () => {},
    hexagonScene: { getGroundLights: () => lights },
    riggedBeasts: { fighter: () => beast, unmount },
  }) as Pick<StructureManager, "combatFighter"> & {
    invalidateStructureInfo(id: number): void;
    resolveStructureInfoByEntityId(id: number): { structureType: StructureType } | undefined;
  };
  const fighter = manager.combatFighter(SITE, new Vector3(-3, 0, 0), true)!;
  store.applyFacts([
    {
      model: "ExpeditionSite",
      key: "0x72",
      value: { ...site, clear: { explorer_id: 201n, home_id: 7n, reward: null } },
    },
    { model: "Structure", key: "0x71", value: null },
    { model: "Guard", key: "0x73", value: null },
  ] as never);
  projection.flush();
  manager.invalidateStructureInfo(SITE);
  expect(manager.resolveStructureInfoByEntityId(SITE)?.structureType).toBe(StructureType.Camp);
  expect(unmount).not.toHaveBeenCalled();

  fighter.fall({ rate: 2, from: 0 });
  expect(beast.fall).toHaveBeenCalledWith({ rate: 2, from: 0 });
  vi.advanceTimersByTime(2_000);
  expect(unmount).not.toHaveBeenCalled();
  lights.burnDown(0.25);
  expect(firelight()).toBe(burning);
  fighter.fightOver!();
  expect(manager.resolveStructureInfoByEntityId(SITE)).toBeUndefined();
  expect(unmount).toHaveBeenCalledWith(SITE);
  expect(removed).toHaveBeenCalledWith(SITE);
  lights.burnDown(0.25);
  expect(firelight() / burning).toBeCloseTo(0.5, 1);
  lights.burnDown(0.25);
  expect(firelight()).toBe(0);
  projection.dispose();
  vi.useRealTimers();
});

it("draws nothing on a cleared site: no model and no plate, and takes away the plate it had", () => {
  const { store, site } = campBeside();
  store.applyFacts([
    {
      model: "ExpeditionSite",
      key: "0x72",
      value: { ...site, clear: { explorer_id: 201n, home_id: 7n, reward: null } },
    },
    { model: "Structure", key: "0x71", value: null },
    { model: "Guard", key: "0x73", value: null },
  ]);
  const projection = new WorldSpatialProjection({ store });
  projection.start();
  const plates = { setLabel: vi.fn(), removeLabel: vi.fn() };
  const manager = Object.assign(Object.create(StructureManager.prototype), {
    store,
    realmBaneSlots: [],
    worldSpatialProjection: projection,
    structureInfoCache: new Map(),
    sitesOfLastFights: new Map(),
    unpresentableStructures: new Set(),
    metrics: { structureInfoCacheHits: 0, structureInfoCacheMisses: 0, compactLabelsShown: 0 },
    updateTimedLabelTracking: vi.fn(),
    compactLabelIds: new Set([SITE]),
    currentCameraView: CameraView.Medium,
    resolveStructureCompactLabelPosition: () => new Vector3(),
    requestVisibleStructuresRefreshForEntities: vi.fn(),
    structureInstanceBindings: new Map(),
    plates,
    structuresWithActiveTimedLabels: new Set(),
    incomingTroopArrivalsByStructure: new Map(),
    battleDirectionsByStructure: new Map(),
  }) as { refreshStructurePresentation(entityId: number): void; compactLabelIds: Set<number> };
  chainAt(400);
  manager.refreshStructurePresentation(SITE);
  expect(
    (manager as unknown as { resolveStructureInfoByEntityId(id: number): unknown }).resolveStructureInfoByEntityId(
      SITE,
    ),
  ).toBeUndefined();
  expect(plates.setLabel).not.toHaveBeenCalled();
  expect(plates.removeLabel).toHaveBeenCalledWith(SITE);
  expect(manager.compactLabelIds.has(SITE)).toBe(false);
  projection.dispose();
});

it("tells the map's labels where an Outpost stands, which has no label of its own", () => {
  const plates = { setLabel: vi.fn(), removeLabel: vi.fn(), setPlaceWithoutLabel: vi.fn() };
  const manager = Object.assign(Object.create(StructureManager.prototype), {
    plates,
    realmBaneSlots: [],
    compactLabelIds: new Set<number>(),
    currentCameraView: CameraView.Medium,
  }) as { updateStructureCompactLabel(structure: object, position: Vector3): void };
  const at = new Vector3(3, 2, 1);
  manager.updateStructureCompactLabel({ entityId: SITE, supplyPost: true, structureType: StructureType.VeilBoss }, at);
  expect(plates.setLabel).not.toHaveBeenCalled();
  expect(plates.setPlaceWithoutLabel).toHaveBeenCalledWith(SITE, at);
});

// Owner, 30 October 2026: "we can drop the stamina bar for enemies in frontier". A site's guards never move or explore.
describe("a Frontier site's guards on its map plate", () => {
  const SITE_TYPES = {
    Ruin: StructureType.Ruin,
    Camp: StructureType.Camp,
    Beasts: StructureType.Beasts,
    Rift: StructureType.Rift,
    VeilBoss: StructureType.VeilBoss,
    DeepShadow: StructureType.DeepShadow,
  } satisfies Record<SiteKind, StructureType>;

  /** The site's guard on the plate the manager's refresh says, with the site's real guard row in the store. */
  const guardOnPlate = (kind: SiteKind, siteKind: SiteKind | undefined) => {
    const { store } = campBeside(kind);
    const plates: StructurePlate[] = [];
    const manager = Object.assign(Object.create(StructureManager.prototype), {
      store,
      realmBaneSlots: [],
      isDestroyed: false,
      currentCameraView: CameraView.Medium,
      compactLabelIds: new Set([SITE]),
      metrics: { structureInfoCacheHits: 0, structureInfoCacheMisses: 0, compactLabelsShown: 1 },
      fxManager: new FXManager(),
      guardsAwaitingBlows: new Map(),
      worldSpatialProjection: { getStructure: () => ({ entityId: SITE }) },
      sitesOfLastFights: new Map(),
      structureInfoCache: new Map([
        [
          SITE,
          {
            entityId: SITE,
            structureName: "Titangate",
            structureType: SITE_TYPES[kind],
            siteKind,
            isMine: false,
            isAlly: false,
            owner: { address: 0n, ownerName: "", guildName: "" },
            guardArmies: [{ slot: 0, category: "Knight", tier: 1, count: 1_100 }],
            incomingTroopArrivals: [],
          },
        ],
      ]),
      resolveStructureCompactLabelPosition: () => new Vector3(),
      plates: { setLabel: vi.fn(({ plate }: { plate: StructurePlate }) => plates.push(plate)), removeLabel: vi.fn() },
    }) as { refreshLivePlates(): void };
    chainAt(400);
    manager.refreshLivePlates();
    return plates.at(-1)!.guards![0];
  };

  it.each(Object.keys(SITE_TYPES) as SiteKind[])(
    "tells no stamina on a standing %s's guard, only its count",
    (kind) => {
      expect(guardOnPlate(kind, kind)).toEqual({
        type: kind === "Rift" ? "archer" : "knight",
        tier: null,
        count: kind === "Beasts" ? 1_000 : 1_100,
      });
    },
  );

  it("reads the same guard's stamina for a structure that is not a standing site", () => {
    expect(guardOnPlate("Camp", undefined).stamina).toMatchObject({
      current: 0,
      max: release.definition.rules.troop_stamina_config.stamina_knight_max,
    });
  });
});

it("shows a place's guards as they stood until each blow lands: a beaten slot stays beaten, two fights step down in turn", () => {
  chainAt(400);
  const fxManager = new FXManager();
  const place: TroopNumberPlace = { mine: false, at: new Vector3() };
  const guard = (slot: number, count: number) => ({ slot, category: "Knight", tier: 1, count });
  let live = [guard(0, 0), guard(1, 1_700)];
  const plates: StructurePlate[] = [];
  const realm = {
    entityId: REALM,
    structureName: "Niziz",
    structureType: StructureType.Realm,
    level: 0,
    hasWonder: false,
    isMine: false,
    isAlly: false,
    incomingTroopArrivals: [],
    owner: { address: 9n, ownerName: "Tamsin", guildName: "" },
  };
  const manager = Object.assign(Object.create(StructureManager.prototype), {
    fxManager,
    guardsAwaitingBlows: new Map(),
    currentCameraView: CameraView.Medium,
    compactLabelIds: new Set([REALM]),
    placeRealmBane: vi.fn(),
    isUnderBane: () => false,
    withLiveGuards: () => ({ ...realm, guardArmies: live }),
    resolveStructureInfoByEntityId: () => realm,
    resolveStructureCompactLabelPosition: () => new Vector3(),
    plates: { setLabel: ({ plate }: { plate: StructurePlate }) => plates.push(plate) },
  }) as Pick<StructureManager, "refreshPlate">;
  const counts = () => {
    manager.refreshPlate(REALM);
    return plates.at(-1)!.guards!.map(({ count }) => count);
  };
  const first = fxManager.fightTells(REALM, { before: 1_700, after: 1_622 }, place);
  expect(counts()).toEqual([1_700]);
  const second = fxManager.fightTells(REALM, { before: 1_622, after: 0 }, place);
  live = [guard(0, 0), guard(1, 0)];
  expect(counts()).toEqual([1_700]);
  first.blow(new Vector3());
  expect(counts()).toEqual([1_622]);
  second.blow(new Vector3());
  expect(counts()).toEqual([]);
  fxManager.destroy();
});
