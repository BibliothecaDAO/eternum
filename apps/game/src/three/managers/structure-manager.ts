import { GUARD_MODELS } from "@bibliothecadao/eternum/game-client";
import { publishMapSelection } from "@/observability/map-selection";
import type { BeastLayer } from "../structures/beast-layer-material";
import { nextFrameOrTimeout } from "@/utils/frame-or-timeout";
import { realmModelIndex } from "../structures/realm-design";
import { ruinVariantForHex } from "../structures/ruin-kit";
import { MineKinds, structureName, troopTierIndex, type AspectId } from "@bibliothecadao/types";
import {
  BOON_MODELS,
  configManager,
  expeditionDepth,
  readExpeditionRules,
  realmAspect,
  realmOrderAspect,
  realmWornSkinFamily,
  siteDisplayName,
  siteKindOf,
  campMight,
  underBane,
  type SiteKind,
} from "@bibliothecadao/eternum";
import { BaneRing, REALM_BANE_DIAMETER } from "./bane-ring";
import {
  campModelIndex,
  FRONTIER_BEASTS,
  SITE_LANDMARK_MODEL_INDEX,
  frontierSiteComposition,
  ruinVariantModelIndex,
  type FrontierBeast,
  type FrontierSpecies,
} from "../structures/frontier-beast";
import { RiggedBeastLayer, riggedBeastHeight } from "../structures/rigged-beasts";
import { projectionChangesForLayer } from "@bibliothecadao/eternum/game-sync";
import { activeMapLayer } from "@/three/map-layer";
import { markShadowCastersChanged } from "@/three/shadow-refresh-policy";
import { watchPlayerNames } from "@/hooks/use-player-profile";
import { getPlayerDisplayName } from "@/services/identity/player-profiles";
import { RewardTileModel } from "../rewards/reward-tile-model";
import { resolveRewardNightAmount } from "../rewards/reward-lighting";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { resolveStructureRotationY } from "../structures/structure-orientation";
import { type Fighter } from "../combat/fight-choreography";
import { SettlementModel } from "../structures/settlement-model";
import { FadingFloors } from "../structures/fading-floors";
import { GroundLids } from "../structures/ground-lids";
import { SitesGoingDown } from "../structures/sites-going-down";
import { createStructureModel, type StructureModel } from "../structures/structure-model-factory";
import { resolveSettlementRelationship } from "../structures/settlement-appearance";
import { onSidesChanged, watchedSide } from "@/utils/entity-ownership";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { getGameModeConfig } from "@/config/game-modes";
import type { GameModeConfig } from "@/config/game-modes";
import InstancedModel, { LAND_NAME } from "@/three/managers/instanced-model";
import type { PipelineCompiler } from "@/three/pipeline-compiler";
import { CameraView, HexagonScene } from "@/three/scenes/hexagon-scene";
import { resolveWorldmapContentLadder, type WorldmapContentLadder } from "@/three/scenes/worldmap-content-ladder";
import { FLAT_TERRAIN_SURFACE, placePositionOnTerrain, type TerrainSurface } from "@/three/terrain/terrain-surface";
import { gltfLoader, isAddressEqualToAccount } from "@/three/utils/utils";
import { FELT_CENTER } from "@/ui/config";
import { getGuardStaminaSnapshot } from "@/ui/features/military/utils/guard-stamina";
import { safeInteger, type GameClientSetup as SetupResult } from "@bibliothecadao/eternum/game-client";
import {
  divideByPrecision,
  getBlockTimestamp,
  getGuardsByStructure,
  getStructureInfoFromTileOccupier,
  getStructureName,
  unpackBuildingCounts,
  type GuardArmy,
  type IncomingTroopArrival,
} from "@bibliothecadao/eternum";
import type {
  StructureSpatialProjectionChange,
  StructureSpatialRenderable,
  WorldSpatialBounds,
  WorldSpatialProjection,
} from "@bibliothecadao/eternum/game-sync";
import { BuildingType, ID, StructureType, TileOccupier, type TroopType } from "@bibliothecadao/types";
import { STRUCTURE_GROUND_LIGHTS } from "../structures/structure-ground-lights";
import { Box3, type Matrix4, Object3D, Scene, Sphere, Vector3 } from "three";
import { findCosmeticById, resolveStructureCosmetic } from "../cosmetics";
import { resolveAllSkinGltfs } from "../cosmetics/skin-asset-source";
import type { StructureInfo } from "../types";
import type { AnimationVisibilityContext } from "../types/animation";
import type { RenderChunkSize } from "../types/common";
import {
  getHexForWorldPosition,
  getWorldPositionForHex,
  getWorldPositionForHexCoordsInto,
  hashCoordinates,
} from "../utils";
import { CentralizedVisibilityManager } from "../utils/centralized-visibility-manager";
import { getRenderBounds, parseChunkKey, readChunkKey } from "../utils/chunk-geometry";
import { getBattleTimerLeft } from "../utils/combat-directions";
import { presentedMineKind, readStandingFrontierBeast, siteFrontierBeast } from "@bibliothecadao/eternum";
import { presentOrSkip } from "@/utils/presentation-miss";
import type { FoughtTroops, FXManager, TroopNumberPlace } from "./fx-manager";
import {
  bindManagerChunkRuntimeState,
  recoverManagerChunkRuntimeAfterStall,
  type ManagerChunkUpdateOptions,
  type RecoverManagerChunkRuntimeAfterStallInput,
  runManagerChunkUpdateRuntime,
} from "./manager-chunk-runtime";
import {
  createAsyncPassFence,
  createCoalescedAsyncUpdateRunner,
  isCommittedManagerChunk,
  MANAGER_UNCOMMITTED_CHUNK,
  shouldAcceptManagerChunkRequest,
  shouldRunManagerChunkUpdate,
} from "./manager-update-convergence";
import type { MapPlateScope } from "../map-plates/map-plate-layer";
import { buildStructurePlate, guardsToTell, tellsGuardStamina } from "../map-plates/map-plate-model";
import { readPlateReward } from "../map-plates/plate-reward";
import { cleanupVisibleStructurePass } from "./structure-visible-pass-cleanup";
import {
  applyVisibleStructurePresentation,
  PLATE_CLEARANCE,
  STRUCTURE_SURFACE_LIFT,
} from "./structure-visible-presentation";
import {
  commitManagerVisibilityDiff,
  commitManagerVisibilityDiffSliced,
  createManagerVisibilityDiff,
  type ManagerVisibilityDiff,
} from "./manager-visibility-diff";
import { buildStructureModelPreloadPlan, type StructureModelPreloadPlan } from "./structure-model-preload-plan";
import {
  resolveStructureIncomingTroopArrivals,
  resolveTimedStructureLabelState,
  shouldTrackTimedStructureLabel,
} from "./structure-label-state";
import { normalizeStructureEntityId as normalizeEntityId } from "./structure-entity-id";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { recordGameEntryDuration } from "@/ui/layouts/game-entry-timeline";
import {
  scheduleFrameBudgetWork,
  type FrameBudgetWorkLane,
  type FrameBudgetWorkScheduler,
} from "../frame-budget-work-queue";

import { setCampWind } from "../structures/camp-materials";
import { HyperstructureModel } from "../structures/hyperstructure-model";
import { warnIfModelLoadStalls } from "../utils/model-load-watch";
import { TROOP_NUMBER_HEIGHT } from "../constants/army-constants";
import { MODE_MODEL_PATHS } from "../constants/mode-model-paths";

// Fixed buffer capacity per structure model — buffers never grow (StructureModel
// refuses overflow loudly), so this is sized to the worst-case count of one
// structure type in a render area, not a growth seed.
// Fixed per model (buffers never grow, see StructureModel). Sized from the game cap: 96 players times the
// largest per-player structure class (six Eternum villages) plus the reserved sites, matching the army capacity.
const STRUCTURE_INSTANCE_CAPACITY = 1024;
// A full window refresh is sliced into tasks of this size so it never owns a whole frame.
const FULL_REFRESH_SLICE_BUDGET_MS = 6;

interface ChunkBounds {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

// Chunk authority can move by one stride while the camera moves by one hex at a boundary.
// Structures are sparse, so keep the neighboring presentation window live to avoid edge flicker.
function expandBoundsForStructurePresentation(bounds: ChunkBounds, chunkStride: number): ChunkBounds {
  const overlap = Math.max(0, Math.floor(chunkStride));

  return {
    minCol: bounds.minCol - overlap,
    maxCol: bounds.maxCol + overlap,
    minRow: bounds.minRow - overlap,
    maxRow: bounds.maxRow + overlap,
  };
}

interface VisibleStructurePassSnapshot {
  chunkKey: string;
  passFenceSnapshot: {
    version: number;
  };
  transitionToken?: number;
}

interface StructureInstanceBinding {
  instanceIndex: number;
  model: StructureModel;
  stood: Matrix4;
  worldX: number;
  worldZ: number;
}

const isBoundStructureInstance = (binding: StructureInstanceBinding | undefined): binding is StructureInstanceBinding =>
  binding !== undefined;

interface VisibleStructureRefreshOptions {
  refreshEntityIds?: Iterable<ID>;
  refreshExisting?: boolean;
  transitionToken?: number;
  workLane?: FrameBudgetWorkLane;
}

// Structures inside the committed chunk's presentation bounds. Seeded by one bounds query per
// chunk change and kept current from the projection change set, so a change batch never re-queries.
interface VisibleStructureWindow {
  chunkKey: string;
  /** Contract-space bounds, matching the projection's coordinates. */
  bounds: WorldSpatialBounds;
  structures: Map<ID, StructureSpatialRenderable>;
}

/** Scratch state shared by every slice of one visible pass. */
interface VisibleStructurePassScratch {
  dirtyModels: Set<StructureModel>;
  retainedRiggedBeastIds: Set<ID>;
}

function isWithinBounds(hexCoords: { col: number; row: number }, bounds: WorldSpatialBounds): boolean {
  return (
    hexCoords.col >= bounds.minCol &&
    hexCoords.col <= bounds.maxCol &&
    hexCoords.row >= bounds.minRow &&
    hexCoords.row <= bounds.maxRow
  );
}

const isClearedSite = ({ clearedSite, occupierType }: StructureSpatialRenderable): boolean =>
  clearedSite === true && occupierType !== TileOccupier.SupplyPost;

const REALM_BANE_CAPACITY = 64;
const NO_REALM_BANE: ID = -1;

interface GuardsAwaitingBlow {
  fought: FoughtTroops;
  guards: GuardArmy[];
}

const guardsAfterBlow = ({ fought, guards }: GuardsAwaitingBlow): GuardArmy[] => {
  const struck = guards.findLast(({ count }) => count === fought.before);
  return guards.map((guard) => (guard === struck ? { ...guard, count: fought.after } : guard));
};

export class StructureManager {
  private scene: Scene;
  private readonly realmBanes = new BaneRing("realm-bane-ring", REALM_BANE_CAPACITY);
  private readonly realmBaneSlots: ID[] = [];
  private readonly scratchBanePosition = new Vector3();
  private structureModels: Map<StructureType, Map<number, StructureModel>> = new Map();
  private structureModelPromises: Map<string, Promise<StructureModel>> = new Map();
  private structureModelPaths: Record<string, string[]>;
  // Cosmetic skin models keyed by cosmeticId
  private cosmeticStructureModels: Map<string, StructureModel[]> = new Map();
  private cosmeticStructureModelPromises: Map<string, Promise<StructureModel[]>> = new Map();
  private isUpdatingVisibleStructures = false;
  private readonly runVisibleStructuresUpdate: () => Promise<void>;
  // Cosmetic entity ID maps keyed by cosmeticId
  private structureInstanceBindings: Map<ID, StructureInstanceBinding[]> = new Map();
  private structureInstanceSlots: Map<StructureModel, Array<ID | undefined>> = new Map();
  private structureInstanceFreeSlots: Map<StructureModel, number> = new Map();
  private hasWarnedStructureCapacityOverflow = false;
  private structureModelDrawCounts: Map<StructureModel, number> = new Map();
  private readonly sitesLeaving = new Set<ID>();
  private readonly fadingFloors = new FadingFloors();
  private readonly groundLids = new GroundLids(() => this.resolveTerrainSurface());
  private readonly sitesGoingDown = new SitesGoingDown(this.fadingFloors);
  private dummy: Object3D = new Object3D();
  private currentChunk: string = MANAGER_UNCOMMITTED_CHUNK;
  private renderChunkSize: RenderChunkSize;
  private currentCameraView: CameraView;
  private hexagonScene?: HexagonScene;
  private store?: NativeFactStore;
  private mode: GameModeConfig;
  private chunkSwitchPromise: Promise<void> | null = null; // Track ongoing chunk switches
  private latestTransitionToken = 0;
  private transitionChunkByToken: Map<number, string> = new Map();
  private timedLabelInterval: NodeJS.Timeout | null = null; // Timer for updating battle and arrival countdowns
  private structuresWithActiveTimedLabels: Set<ID> = new Set(); // Track structures with active timed labels for O(1) lookup
  private unsubscribeAccountStore?: () => void;
  private unsubscribePlayers?: () => void;
  private readonly unsubscribeProjection: () => void;
  private readonly storeUnsubscribes: Array<() => void> = [];
  private readonly incomingTroopArrivalsByStructure = new Map<ID, IncomingTroopArrival[]>();
  private readonly battleDirectionsByStructure = new Map<
    ID,
    { attackedFromDegrees?: number; attackedTowardDegrees?: number }
  >();
  private readonly riggedBeasts: RiggedBeastLayer;
  // Scratch vectors for performVisibleStructuresUpdate to avoid allocations
  private readonly scratchPosition: Vector3 = new Vector3();
  private readonly scratchCompactLabelPosition: Vector3 = new Vector3();
  private animationCullDistance = 140;
  private animationCameraPosition: Vector3 = new Vector3();
  private animationVisibilityContext?: AnimationVisibilityContext;
  private plates: MapPlateScope;
  // Ids the manager has asked the compact renderer to show; the label tier gate is re-evaluated against it.
  private readonly compactLabelIds = new Set<ID>();
  private visibilityManager?: CentralizedVisibilityManager;
  private currentChunkBounds?: { box: Box3; sphere: Sphere };
  private chunkAssetPrewarmPromises: Map<string, Promise<void>> = new Map();
  private chunkStride: number;
  private hasPendingModelBounds = false;
  private readonly visibleStructurePassFence = createAsyncPassFence();
  private pendingVisibleStructureWorkLane: FrameBudgetWorkLane = "visible";
  private shouldRefreshExistingStructures = false;
  private pendingVisibleStructureRefreshIds = new Set<ID>();
  private pendingVisibleStructureTransitionToken?: number;
  private previousVisibleIds: Set<ID> = new Set(); // Committed visible ownership; also drives point cleanup.
  private visibleStructureWindow?: VisibleStructureWindow;
  private readonly structureInfoCache = new Map<ID, StructureInfo>();
  private readonly sitesOfLastFights = new Map<ID, StructureInfo>();
  private readonly guardsAwaitingBlows = new Map<ID, GuardsAwaitingBlow>();
  private readonly unpresentableStructures = new Set<ID>();
  private isDestroyed = false;

  private readonly worldSpatialProjection: WorldSpatialProjection;

  constructor(
    scene: Scene,
    renderChunkSize: { width: number; height: number },
    worldSpatialProjection: WorldSpatialProjection,
    plates: MapPlateScope,
    hexagonScene: HexagonScene,
    private readonly fxManager: FXManager,
    gameContext?: SetupResult,
    visibilityManager?: CentralizedVisibilityManager,
    chunkStride?: number,
    private readonly chunkWorkScheduler?: FrameBudgetWorkScheduler,
    private readonly compilePipelines?: PipelineCompiler,
  ) {
    this.scene = scene;
    scene.add(this.realmBanes.mesh);
    void compilePipelines?.(this.realmBanes.mesh, scene);
    scene.add(this.fadingFloors.mesh);
    void compilePipelines?.(this.fadingFloors.mesh, scene);
    scene.add(this.groundLids.mesh);
    void compilePipelines?.(this.groundLids.mesh, scene);
    this.worldSpatialProjection = worldSpatialProjection;
    this.runVisibleStructuresUpdate = createCoalescedAsyncUpdateRunner(() =>
      this.flushPendingVisibleStructureRefresh(),
    );
    this.renderChunkSize = renderChunkSize;
    this.hexagonScene = hexagonScene;
    this.currentCameraView = hexagonScene.getCurrentCameraView();
    this.riggedBeasts = new RiggedBeastLayer(scene, {
      camera: hexagonScene.getCamera(),
      compilePipelines,
      shadowsEnabled: hexagonScene.getShadowsEnabled(),
      onSinks: (position) => this.coverMistAroundTile(position),
    });
    this.store = gameContext?.store as NativeFactStore | undefined;
    this.visibilityManager = visibilityManager;
    this.mode = getGameModeConfig();
    this.structureModelPaths = MODE_MODEL_PATHS[this.mode.id].structureModelPaths;
    // Keep chunk stride aligned with the world chunk size so visibility/fetch math matches.
    this.chunkStride = Math.max(1, chunkStride ?? Math.floor(this.renderChunkSize.width / 2));
    this.unsubscribeProjection = worldSpatialProjection.subscribeStructures((changes) => {
      this.handleStructureProjectionChanges(projectionChangesForLayer(changes, activeMapLayer()));
    });
    this.subscribeToStructurePresentationComponents();

    hexagonScene.addCameraViewListener(this.handleCameraViewChange);

    this.unsubscribeAccountStore = useAccountStore.subscribe(() => {
      // isMine is folded into every cached record.
      this.structureInfoCache.clear();
      this.requestVisibleStructuresRefresh({ refreshExisting: true });
    });
    // Owner names are folded into every cached record; a profile landing after the label re-resolves them.
    this.unsubscribePlayers =
      this.store &&
      watchPlayerNames(() => {
        this.structureInfoCache.clear();
        this.requestVisibleStructuresRefresh({ refreshExisting: true });
      });

    this.plates = plates;
    publishMapSelection({ drawnRealmSkin: (entityId) => this.drawnRealmSkin(entityId) });

    // Arrival countdowns and battle cooldowns tick on the plates once a second.
    this.startTimedLabelUpdates();
  }

  private removeStructurePresentation(entityId: ID): void {
    this.structuresWithActiveTimedLabels.delete(entityId);
    this.incomingTroopArrivalsByStructure.delete(entityId);
    this.battleDirectionsByStructure.delete(entityId);
    this.removeStructureCompactLabel(entityId);
  }

  private handleStructureProjectionChanges(changes: readonly StructureSpatialProjectionChange[]): void {
    changes.forEach(({ previous, current }) => {
      this.invalidateStructureInfo(previous?.entityId);
      this.invalidateStructureInfo(current?.entityId);
      if (previous && !current) {
        this.removeStructurePresentation(previous.entityId);
      }
    });

    const refreshEntityIds = this.applyStructureChangesToVisibleWindow(changes);
    if (refreshEntityIds.size > 0) {
      void this.requestVisibleStructuresRefresh({ refreshEntityIds });
    }
  }

  /** Returns the entity ids whose window membership or record changed, so the pass re-adds only those. */
  private applyStructureChangesToVisibleWindow(changes: readonly StructureSpatialProjectionChange[]): Set<ID> {
    const touchedEntityIds = new Set<ID>();
    const structureWindow = this.visibleStructureWindow;
    if (!structureWindow) return touchedEntityIds;

    changes.forEach(({ previous, current }) => {
      const entityId = normalizeEntityId(current?.entityId ?? previous?.entityId);
      if (entityId === undefined) return;

      const wasVisible = structureWindow.structures.has(entityId);
      const visibleRenderable =
        current && isWithinBounds(current.hexCoords, structureWindow.bounds) ? current : undefined;
      if (visibleRenderable) {
        structureWindow.structures.set(entityId, visibleRenderable);
      } else {
        structureWindow.structures.delete(entityId);
      }
      if (wasVisible || visibleRenderable) touchedEntityIds.add(entityId);
    });
    return touchedEntityIds;
  }

  private subscribeToStructurePresentationComponents(): void {
    if (!this.store) return;
    // Whose a structure is may read otherwise (the seats arrive, the viewer starts watching): every plate says it again.
    const refreshPlates = () => {
      for (const entityId of this.compactLabelIds) {
        const structure = this.resolveStructureInfoByEntityId(entityId);
        if (structure) this.refreshStructurePlate(structure);
      }
    };
    this.storeUnsubscribes.push(onSidesChanged(refreshPlates));
    this.storeUnsubscribes.push(
      this.store.subscribe((changes) => {
        const touched = new Set<number>();
        const refreshAll =
          changes.length === 0 ||
          changes.some(
            (change) =>
              change.model === "AccountSkin" ||
              (change.model !== "Guard" &&
                change.model !== "Structure" &&
                change.model !== "ExpeditionSite" &&
                GUARD_MODELS.some((model) => model === change.model)),
          );
        for (const change of changes) {
          if (change.model === "Guard") {
            const guard = change.current ?? change.previous;
            if (!guard || guard.game_id !== configManager.getActiveGameId()) continue;
            const structureId = safeInteger(guard.structure_id);
            this.playStructureGuardDifferenceFx(
              structureId,
              this.resolveGuardArmies(change.previous ? [change.previous] : []),
              this.resolveGuardArmies(change.current ? [change.current] : []),
            );
            touched.add(structureId);
          } else if (
            change.model === "Structure" ||
            change.model === "ExpeditionSite" ||
            change.model === "StructureBuildings" ||
            change.model === "RealmSkin"
          ) {
            const row = change.current ?? change.previous;
            if (row?.game_id === configManager.getActiveGameId()) touched.add(safeInteger(row.entity_id));
          } else if (change.model === "HomeAspect") {
            const row = change.current ?? change.previous;
            if (row?.game_id === configManager.getActiveGameId()) touched.add(safeInteger(row.home));
          }
        }
        if (changes.some((change) => BOON_MODELS.some((model) => model === change.model))) this.refreshRealmBanes();
        if (refreshAll) {
          this.structureInfoCache.clear();
          this.requestVisibleStructuresRefresh({ refreshExisting: true });
        } else {
          touched.forEach((id) => this.refreshStructurePresentation(id));
        }
      }),
    );
  }

  private refreshStructurePresentation(entityId: ID): void {
    this.invalidateStructureInfo(entityId);
    const structure = this.resolveStructureInfoByEntityId(entityId);
    if (structure) {
      this.refreshStructurePlate(structure);
    } else {
      this.hexagonScene?.getGroundLights()?.goOut(groundLightKey(entityId));
      if (this.structureInstanceBindings.has(entityId)) this.sitesLeaving.add(entityId);
      this.removeStructurePresentation(entityId);
    }
    this.requestVisibleStructuresRefreshForEntities([entityId]);
  }

  /** The cached facts a strategic marker needs; read-through the same per-entity cache as the visible pass. */
  public getStructureMarkerFacts(entityId: ID):
    | {
        isAlly: boolean;
        isMine: boolean;
        ownerAddress: bigint;
        structureType: StructureType;
        hasWonder: boolean;
        aspect: AspectId | null;
      }
    | undefined {
    const structure = this.resolveStructureInfoByEntityId(entityId);
    if (!structure) return undefined;
    return {
      isAlly: structure.isAlly,
      isMine: structure.isMine,
      ownerAddress: structure.owner.address,
      structureType: structure.structureType,
      hasWonder: structure.hasWonder,
      aspect: realmOrderAspect(structure.realmOrder, structure.realmAspect),
    };
  }

  private resolveStructureInfoByEntityId(entityId: ID): StructureInfo | undefined {
    const renderable = this.worldSpatialProjection.getStructure(entityId);
    return renderable ? this.resolveStructureInfo(renderable) : undefined;
  }

  private resolveStructureInfo(renderable: StructureSpatialRenderable): StructureInfo | undefined {
    const held = this.sitesOfLastFights.get(renderable.entityId);
    if (held) return held;
    if (isClearedSite(renderable)) return undefined;

    const cached = this.structureInfoCache.get(renderable.entityId);
    if (cached) {
      return cached;
    }

    // A structure the client could not present stays out, reported once, until its facts change.
    if (this.unpresentableStructures.has(renderable.entityId)) return undefined;
    // A structure the client cannot present is left out, loudly, and the rest of the world still draws.
    const structure = presentOrSkip(
      "Structure",
      safeInteger(renderable.entityId),
      () => this.buildStructureInfo(renderable),
      () => this.unpresentableStructures.add(renderable.entityId),
    );
    if (structure) {
      this.structureInfoCache.set(renderable.entityId, structure);
      // battleTimerLeft and incomingTroopArrivals are time-derived; the timed label loop keeps them
      // current for tracked ids, so a cached record with an active timer must be tracked.
      this.updateTimedLabelTracking(renderable.entityId, structure.battleCooldownEnd, structure.incomingTroopArrivals);
    }
    return structure;
  }

  private buildSupplyPostInfo(renderable: StructureSpatialRenderable): StructureInfo {
    const gameId = configManager.getActiveGameId();
    const site = this.store?.get("ExpeditionSite", { game_id: gameId, entity_id: renderable.entityId });
    const home = site?.clear
      ? this.store?.get("Structure", { game_id: gameId, entity_id: safeInteger(site.clear.home_id) })
      : undefined;
    return {
      ...this.buildSiteInfo(renderable, StructureType.VeilBoss, home?.owner ?? 0n),
      realmOrder: home?.metadata.order,
      realmAspect: home && this.store ? realmAspect(this.store, home) : null,
      supplyPost: true,
    };
  }

  private buildSiteInfo(
    renderable: StructureSpatialRenderable,
    structureType: StructureType,
    ownerAddress: bigint,
  ): StructureInfo {
    return {
      entityId: renderable.entityId,
      structureName: siteDisplayName(renderable.entityId),
      hexCoords: {
        col: renderable.hexCoords.col - FELT_CENTER(),
        row: renderable.hexCoords.row - FELT_CENTER(),
      },
      stage: 0,
      level: 0,
      isMine: ownerAddress !== 0n && isAddressEqualToAccount(ownerAddress),
      isAlly: false,
      owner: { address: ownerAddress, ownerName: "", guildName: "" },
      structureType,
      hasWonder: false,
    };
  }

  private invalidateStructureInfo(entityId: ID | null | undefined): void {
    const normalizedEntityId = normalizeEntityId(entityId);
    if (normalizedEntityId === undefined) return;
    this.structureInfoCache.delete(normalizedEntityId);
    this.unpresentableStructures.delete(normalizedEntityId);
  }

  private buildStructureInfo(renderable: StructureSpatialRenderable): StructureInfo | undefined {
    if (renderable.occupierType === TileOccupier.SupplyPost) return this.buildSupplyPostInfo(renderable);
    const renderInfo = getStructureInfoFromTileOccupier(renderable.occupierType);
    if (!renderInfo) return undefined;

    const structureComponent = this.store?.get("Structure", {
      game_id: configManager.getActiveGameId(),
      entity_id: renderable.entityId,
    });
    if (!structureComponent) return undefined;
    const guards = this.readGuards(renderable.entityId);
    if (!guards) return undefined;
    const ownerAddress = structureComponent.owner;
    const ownerName = this.resolveLiveStructureOwnerName(ownerAddress, "");
    const cosmetic = this.resolveStructureCosmeticSelection({
      owner: ownerAddress,
      structureType: renderInfo.type,
      stage: renderInfo.stage,
    });
    const battleCooldownEnd = Math.max(0, ...guards.map((guard) => guard.troops.battle_cooldown_end));
    const battleDirections = this.battleDirectionsByStructure.get(renderable.entityId);
    const resolvedRealmAspect =
      renderInfo.type === StructureType.Realm && this.store ? realmAspect(this.store, structureComponent) : null;

    return {
      entityId: renderable.entityId,
      structureName:
        structureComponent && this.store
          ? getStructureName(structureComponent, this.store).name
          : renderInfo.type === StructureType.Realm || renderInfo.type === StructureType.Hyperstructure
            ? structureName(renderInfo.type)
            : siteDisplayName(renderable.entityId),
      hexCoords: {
        col: renderable.hexCoords.col - FELT_CENTER(),
        row: renderable.hexCoords.row - FELT_CENTER(),
      },
      stage: renderInfo.stage,
      level: renderInfo.level,
      isMine: isAddressEqualToAccount(ownerAddress),
      isAlly: false,
      owner: { address: ownerAddress, ownerName, guildName: "" },
      structureType: renderInfo.type,
      mineKind: structureComponent ? presentedMineKind(structureComponent) : undefined,
      hasWonder: renderInfo.hasWonder,
      frontierBeast: this.store
        ? readStandingFrontierBeast(this.store, configManager.getActiveGameId(), renderable.entityId)
        : undefined,
      realmOrder: renderInfo.type === StructureType.Realm ? structureComponent?.metadata.order : undefined,
      realmAspect: renderInfo.type === StructureType.Realm ? resolvedRealmAspect : undefined,
      realmSkin:
        renderInfo.type === StructureType.Realm && this.store
          ? realmWornSkinFamily(this.store, structureComponent, resolvedRealmAspect)
          : undefined,
      cosmeticId: cosmetic.skin.cosmeticId,
      cosmeticAssetPaths: cosmetic.skin.assetPaths,
      usesFallbackCosmeticSkin: cosmetic.skin.isFallback,
      siteKind: this.resolveSiteKind(renderable.entityId, renderInfo.type),
      campMight: this.resolveCampMight(renderable.entityId),
      guardArmies: guardsToTell(this.resolveGuardArmies(guards), configManager.hasGuardSlots()),
      activeProductions: this.resolveActiveProductions(renderable.entityId),
      incomingTroopArrivals: this.incomingTroopArrivalsByStructure.get(renderable.entityId),
      attackedFromDegrees: battleDirections?.attackedFromDegrees,
      attackedTowardDegrees: battleDirections?.attackedTowardDegrees,
      battleCooldownEnd,
      battleTimerLeft: getBattleTimerLeft(battleCooldownEnd),
    };
  }

  /** The kind of a guarded Frontier site still standing; undefined for every other structure. */
  private resolveSiteKind(entityId: ID, structureType: StructureType): SiteKind | undefined {
    const site = this.store?.get("ExpeditionSite", { game_id: configManager.getActiveGameId(), entity_id: entityId });
    return site && !site.clear ? siteKindOf(structureType) : undefined;
  }

  private resolveCampMight(entityId: ID): number | undefined {
    const site = this.store?.get("ExpeditionSite", { game_id: configManager.getActiveGameId(), entity_id: entityId });
    return site?.category === StructureType.Camp && this.store ? campMight(this.store, site) : undefined;
  }

  private resolveActiveProductions(entityId: ID): Array<{ buildingCount: number; buildingType: BuildingType }> {
    if (!this.store) return [];
    const buildings = this.store.get("StructureBuildings", {
      game_id: configManager.getActiveGameId(),
      entity_id: entityId,
    });
    if (!buildings) return [];

    const counts = unpackBuildingCounts([
      BigInt(buildings.packed_counts_1 ?? 0),
      BigInt(buildings.packed_counts_2 ?? 0),
      BigInt(buildings.packed_counts_3 ?? 0),
    ]);
    return counts.flatMap((buildingCount, index) =>
      buildingCount > 0 ? [{ buildingCount, buildingType: (index + 1) as BuildingType }] : [],
    );
  }

  private readGuards(entityId: ID): ReturnType<typeof getGuardsByStructure> {
    if (!this.store) return undefined;
    const structure = this.store.get("Structure", { game_id: configManager.getActiveGameId(), entity_id: entityId });
    return structure && getGuardsByStructure(structure, this.store);
  }

  private resolveGuardArmies(
    guards: readonly { slot: number; troops: Pick<NativeRows["Guard"]["troops"], "category" | "tier" | "count"> }[],
  ): GuardArmy[] {
    return guards.map(({ slot, troops }) => ({
      slot,
      category: troops.category,
      tier: troopTierIndex(troops.tier) + 1,
      count: divideByPrecision(Number(troops.count)),
    }));
  }

  private withGuardsAsFought(structure: StructureInfo): StructureInfo {
    const live = this.withLiveGuards(structure);
    const fought = this.fxManager.troopsBeforeBlow(structure.entityId);
    if (!fought) {
      this.guardsAwaitingBlows.delete(structure.entityId);
      return live;
    }
    const held = this.guardsAwaitingBlows.get(structure.entityId) ?? { fought, guards: live.guardArmies ?? [] };
    const guards = held.fought === fought ? held.guards : guardsAfterBlow(held);
    this.guardsAwaitingBlows.set(structure.entityId, { fought, guards });
    return { ...live, guardArmies: guards };
  }

  /** Live strength and stamina follow the chain clock through the shared guard reader. */
  private withLiveGuards(structure: StructureInfo): StructureInfo {
    if (!this.store) return structure;
    const guards = this.readGuards(structure.entityId);
    if (!guards) return { ...structure, guardArmies: undefined };
    const armies = guardsToTell(this.resolveGuardArmies(guards), configManager.hasGuardSlots());
    if (!tellsGuardStamina(structure)) return { ...structure, guardArmies: armies };
    const now = getBlockTimestamp().currentDefaultTick;
    const bySlot = new Map(
      guards.map(({ slot, troops }) => {
        const stamina = getGuardStaminaSnapshot(troops, now);
        return [slot, stamina && { ...stamina, perExplore: configManager.getExploreStaminaCost(troops.category, 0) }];
      }),
    );
    return {
      ...structure,
      guardArmies: armies?.map((guard) => {
        const stamina = bySlot.get(guard.slot);
        return stamina && stamina.max > 0
          ? {
              ...guard,
              stamina: {
                current: stamina.current,
                max: stamina.max,
                perExplore: stamina.perExplore,
              },
            }
          : guard;
      }),
    };
  }

  private handleCameraViewChange = (view: CameraView) => {
    if (this.currentCameraView === view) {
      this.updateShadowFlags();
      return;
    }

    this.currentCameraView = view;
    this.updateShadowFlags();
    this.applyContentLadder();
  };

  /** The band → content table is the single gate; it is read from the current view, never copied. */
  private get contentLadder(): WorldmapContentLadder {
    return resolveWorldmapContentLadder(this.currentCameraView);
  }

  private applyContentLadder(): void {
    const ladder = this.contentLadder;
    this.setStructureModelsVisible(ladder.structureModels);
    if (!ladder.labels) {
      this.clearStructureCompactLabels();
    } else {
      this.syncVisibleStructureTextLabels();
    }
  }

  private setStructureModelsVisible(visible: boolean): void {
    this.forEachStructureModel((model) => {
      model.group.visible = visible;
    });
    this.riggedBeasts?.setVisible(visible);
  }

  private forEachStructureModel(callback: (model: StructureModel) => void): void {
    this.structureModels.forEach((models) => models.forEach(callback));
    this.cosmeticStructureModels.forEach((models) => models.forEach(callback));
  }

  private syncVisibleStructureTextLabels(): void {
    const structureWindow = this.visibleStructureWindow;
    if (!structureWindow) return;

    for (const renderable of structureWindow.structures.values()) {
      const structure = this.resolveStructureInfo(renderable);
      if (structure) this.syncStructureCompactLabel(structure);
    }
  }

  /** Re-applies the label gate to one committed-visible structure, touching the renderer only on a flip. */
  private syncStructureCompactLabel(structure: StructureInfo): void {
    if (!this.previousVisibleIds.has(structure.entityId)) return;
    // Every structure wears its label (its token, its plate on hover or selection) wherever the band draws labels.
    if (this.contentLadder.labels === this.compactLabelIds.has(structure.entityId)) return;

    this.updateStructureCompactLabel(structure, this.resolveStructureCompactLabelPosition(structure));
  }

  private resolveStructureCompactLabelPosition(structure: StructureInfo): Vector3 {
    const position = this.scratchCompactLabelPosition;
    getWorldPositionForHexCoordsInto(structure.hexCoords.col, structure.hexCoords.row, position);
    placePositionOnTerrain(position, this.resolveTerrainSurface());
    position.y += STRUCTURE_SURFACE_LIFT + this.resolveStructureModelHeight(structure) + PLATE_CLEARANCE;
    return position;
  }

  private resolveTerrainSurface(): TerrainSurface {
    return this.hexagonScene?.getTerrainSurface() ?? FLAT_TERRAIN_SURFACE;
  }

  private updateShadowFlags(): void {
    const enableCasting = this.hexagonScene?.getShadowsEnabled() ?? true;
    const enableContactShadows = !enableCasting;

    this.forEachStructureModel((model) => {
      const meshes = model instanceof RewardTileModel ? model.renderMeshes : model.instancedMeshes;
      meshes.forEach((mesh) => {
        if (mesh.name === LAND_NAME) {
          mesh.castShadow = false;
          return;
        }
        mesh.castShadow = enableCasting;
      });
      model.setContactShadowsEnabled(enableContactShadows);
    });
    this.riggedBeasts?.setShadowsEnabled(enableCasting);
  }

  public resetLayer(): void {
    this.visibleStructurePassFence.invalidate();
    const dirtyModels = new Set<StructureModel>();
    const mountedIds = new Set<ID>(this.structureInstanceBindings.keys());
    this.riggedBeasts?.forEachMountedEntityId((entityId) => mountedIds.add(entityId));
    for (const entityId of mountedIds) {
      this.removeVisibleStructureInstance(entityId, dirtyModels);
      this.removeStructurePresentation(entityId);
    }
    this.riggedBeasts?.clear();
    this.sitesGoingDown.finish();
    this.updateVisibleStructureModelCounts(dirtyModels);
    this.previousVisibleIds.clear();
    this.structureInfoCache.clear();
    this.chunkAssetPrewarmPromises.clear();
    this.visibleStructureWindow = undefined;
    this.pendingVisibleStructureRefreshIds.clear();
    this.pendingVisibleStructureTransitionToken = undefined;
    this.shouldRefreshExistingStructures = true;
    this.hideAllLabels();
    this.clearStructureCompactLabels();
  }

  public destroy() {
    if (this.isDestroyed) {
      console.warn("StructureManager already destroyed, skipping cleanup");
      return;
    }
    this.isDestroyed = true;
    publishMapSelection({ drawnRealmSkin: null });
    this.unsubscribeProjection();
    this.storeUnsubscribes.splice(0).forEach((unsubscribe) => unsubscribe());

    if (this.unsubscribeAccountStore) {
      this.unsubscribeAccountStore();
      this.unsubscribeAccountStore = undefined;
    }
    this.unsubscribePlayers?.();
    this.unsubscribePlayers = undefined;

    // Clean up camera view listener
    if (this.hexagonScene) {
      this.hexagonScene.removeCameraViewListener(this.handleCameraViewChange);
    }

    if (this.timedLabelInterval) {
      clearInterval(this.timedLabelInterval);
      this.timedLabelInterval = null;
    }

    this.realmBanes.dispose();
    this.fadingFloors.dispose();
    this.groundLids.dispose();
    this.riggedBeasts?.dispose();

    this.forEachStructureModel((model) => {
      if (typeof model.dispose === "function") {
        model.dispose();
      }
      if (model.group.parent) {
        model.group.parent.remove(model.group);
      }
    });
    this.structureModels.clear();
    this.cosmeticStructureModels.clear();

    // Clear all maps
    this.structureInstanceBindings.clear();
    this.structureInstanceSlots.clear();
    this.structureInstanceFreeSlots.clear();
    this.structureModelDrawCounts.clear();
    this.pendingVisibleStructureRefreshIds.clear();
    this.incomingTroopArrivalsByStructure.clear();
    this.battleDirectionsByStructure.clear();
    this.structuresWithActiveTimedLabels.clear();
    this.previousVisibleIds.clear();
    this.structureInfoCache.clear();
    this.visibleStructureWindow = undefined;

    this.plates.dispose();
    this.compactLabelIds.clear();
  }

  getTotalStructures() {
    return this.worldSpatialProjection.getStructures(activeMapLayer()).length;
  }

  private drawnRealmSkin(entityId: ID): "base" | "wonder" | null {
    for (const { model, instanceIndex } of this.structureInstanceBindings.get(entityId) ?? []) {
      if (
        model instanceof SettlementModel &&
        model.kind === "realm" &&
        model.group.visible &&
        instanceIndex < (this.structureModelDrawCounts.get(model) ?? 0)
      )
        return model.wonder ? "wonder" : "base";
    }
    return null;
  }

  public prewarmChunkAssets(chunkKey: string): Promise<void> {
    const existing = this.chunkAssetPrewarmPromises.get(chunkKey);
    if (existing) {
      return existing;
    }

    const origin = readChunkKey(chunkKey);
    if (!origin) {
      return Promise.resolve();
    }
    const { startRow, startCol } = origin;

    const prewarmPromise = (async () => {
      const visibleStructures = this.queryStructureInfosInChunk(startRow, startCol);
      await this.preloadStructureModels(this.createStructureModelPreloadPlan(visibleStructures), visibleStructures);
    })().finally(() => {
      this.chunkAssetPrewarmPromises.delete(chunkKey);
    });

    this.chunkAssetPrewarmPromises.set(chunkKey, prewarmPromise);
    return prewarmPromise;
  }

  public async prewarmExploreModels(): Promise<void> {
    if (this.isDestroyed) return;
    for (const [structureTypeKey, paths] of Object.entries(this.structureModelPaths)) {
      if (this.isDestroyed) return;
      const structureType = Number(structureTypeKey) as StructureType;
      const basePath = paths[0];
      const isExploreShell =
        structureType === StructureType.Camp ||
        structureType === StructureType.Rift ||
        structureType === StructureType.Ruin ||
        structureType === StructureType.VeilBoss;
      if (!Number.isFinite(structureType) || !basePath || !isExploreShell) continue;
      const variants = structureType === StructureType.Ruin || structureType === StructureType.Camp;
      const indices = variants ? [...paths.keys()] : [SITE_LANDMARK_MODEL_INDEX];
      for (const index of indices) {
        if (this.isDestroyed) return;
        if (this.structureModels.get(structureType)?.has(index)) continue;
        await this.ensureStructureModel(structureType, index);
      }
    }
    await this.riggedBeasts?.prewarmEffects();
  }

  private async ensureStructureModel(structureType: StructureType, modelIndex: number): Promise<StructureModel> {
    const cached = this.structureModels.get(structureType)?.get(modelIndex);
    if (cached) return cached;

    const key = `${structureType}:${modelIndex}`;
    const existing = this.structureModelPromises.get(key);
    if (existing) return existing;

    const modelPath = this.structureModelPaths[String(structureType)]?.[modelIndex];
    if (!modelPath) throw new Error(`Missing structure model for type ${structureType}, stage ${modelIndex}`);

    const loaded = this.loadStructureModel(structureType, modelPath)
      .then(async (model) => {
        const compileStartedAt = performance.now();
        try {
          await this.compileModelPipelines([model]);
        } finally {
          recordGameEntryDuration(`structure-model-compile:${modelPath}`, performance.now() - compileStartedAt);
        }
        const variants = this.structureModels.get(structureType) ?? new Map<number, StructureModel>();
        variants.set(modelIndex, model);
        this.structureModels.set(structureType, variants);
        this.attachStructureModelsToScene([model]);
        return model;
      })
      .finally(() => {
        this.structureModelPromises.delete(key);
      });
    const pending = warnIfModelLoadStalls(loaded, modelPath);
    this.structureModelPromises.set(key, pending);
    return pending;
  }

  private async loadStructureModel(structureType: StructureType, modelPath: string): Promise<StructureModel> {
    if (structureType === StructureType.Hyperstructure) return new HyperstructureModel(STRUCTURE_INSTANCE_CAPACITY);
    const startedAt = performance.now();
    const gltf = await gltfLoader.loadAsync(modelPath);
    recordGameEntryDuration(`structure-model-load:${modelPath}`, performance.now() - startedAt);
    const model = createStructureModel(gltf, modelPath, STRUCTURE_INSTANCE_CAPACITY, StructureType[structureType]);
    try {
      if (model instanceof SettlementModel) await model.prepare();
      return model;
    } catch (error) {
      model.dispose();
      throw error;
    }
  }

  /**
   * Ensures cosmetic structure models are loaded for a given cosmeticId.
   * Returns the loaded models or empty array if loading fails.
   */
  private async ensureCosmeticStructureModels(cosmeticId: string, assetPaths: string[]): Promise<StructureModel[]> {
    if (this.cosmeticStructureModels.has(cosmeticId)) {
      return this.cosmeticStructureModels.get(cosmeticId)!;
    }

    let pending = this.cosmeticStructureModelPromises.get(cosmeticId);
    if (pending) {
      return pending;
    }

    if (assetPaths.length === 0) {
      const empty: StructureModel[] = [];
      this.cosmeticStructureModels.set(cosmeticId, empty);
      return empty;
    }

    const loaded = this.loadCosmeticStructureModels(cosmeticId, assetPaths)
      .then(async (models) => {
        await this.compileModelPipelines(models);
        this.cosmeticStructureModels.set(cosmeticId, models);
        this.attachStructureModelsToScene(models);
        return models;
      })
      .catch((error) => {
        this.tellFailedLoad(`[StructureManager] Failed to load cosmetic models for ${cosmeticId}:`, error);
        const empty: StructureModel[] = [];
        this.cosmeticStructureModels.set(cosmeticId, empty);
        return empty;
      })
      .finally(() => {
        this.cosmeticStructureModelPromises.delete(cosmeticId);
      });

    pending = warnIfModelLoadStalls(loaded, assetPaths.join(", "));
    this.cosmeticStructureModelPromises.set(cosmeticId, pending);
    return pending;
  }

  // Pipelines compile before the group joins the scene, so the first frame that shows a chunk draws terrain only.
  private async compileModelPipelines(models: StructureModel[]): Promise<void> {
    try {
      for (const model of models) {
        this.requireActiveModelOwner();
        await this.compilePipelines?.(model.group, this.scene);
      }
      this.requireActiveModelOwner();
    } catch (error) {
      models.forEach((model) => model.dispose());
      throw error;
    }
  }

  private tellFailedLoad(line: string, error: unknown): void {
    if (!this.isDestroyed) console.error(line, error);
  }

  private requireActiveModelOwner(): void {
    if (this.isDestroyed) throw new Error("Structure manager was destroyed while preparing a model");
  }

  // Models load after the band may have hidden the layer, so a freshly loaded group takes the ladder's state.
  private attachStructureModelsToScene(models: StructureModel[]): void {
    const visible = this.contentLadder.structureModels;
    models.forEach((model) => {
      model.group.visible = visible;
      this.scene.add(model.group);
      if (this.currentChunkBounds) {
        model.setWorldBounds(this.currentChunkBounds);
      }
    });
  }

  private async loadCosmeticStructureModels(cosmeticId: string, assetPaths: string[]): Promise<StructureModel[]> {
    const gltfs = await resolveAllSkinGltfs({
      cosmeticId,
      assetPaths,
      registryEntry: findCosmeticById(cosmeticId),
    });

    return gltfs.map((gltf) => new InstancedModel(gltf, STRUCTURE_INSTANCE_CAPACITY, false, cosmeticId, "cache"));
  }

  private resolveLiveStructureOwnerName(ownerAddress: bigint, fallbackOwnerName: string): string {
    // One resolver for every surface: identity profile over chain name, the registration fallback reads as none.
    return ownerAddress === 0n ? fallbackOwnerName : getPlayerDisplayName(ownerAddress);
  }

  private resolveStructureCosmeticSelection(input: {
    owner: bigint;
    structureType: StructureType;
    stage: number;
  }): ReturnType<typeof resolveStructureCosmetic> {
    const enumName = StructureType[input.structureType as unknown as keyof typeof StructureType];
    const defaultModelKey = typeof enumName === "string" ? enumName : String(input.structureType);
    return resolveStructureCosmetic({
      owner: input.owner,
      structureType: input.structureType,
      stage: input.stage,
      defaultModelKey,
    });
  }

  /** Contract-space bounds of the structures presented for a chunk, matching the projection's coordinates. */
  private resolveStructurePresentationBounds(startRow: number, startCol: number): WorldSpatialBounds {
    const renderBounds = getRenderBounds(startRow, startCol, this.renderChunkSize, this.chunkStride);
    const bounds = expandBoundsForStructurePresentation(renderBounds, this.chunkStride);
    const center = FELT_CENTER();
    return {
      alt: activeMapLayer(),
      minCol: bounds.minCol + center,
      maxCol: bounds.maxCol + center,
      minRow: bounds.minRow + center,
      maxRow: bounds.maxRow + center,
    };
  }

  async updateChunk(chunkKey: string, options?: ManagerChunkUpdateOptions) {
    if (this.isDestroyed) {
      return;
    }
    await runManagerChunkUpdateRuntime({
      chunkKey,
      executeChunkUpdate: async (nextChunkKey, nextOptions) => {
        if (
          !shouldRunManagerChunkUpdate({
            chunkKey: nextChunkKey,
            currentChunk: this.currentChunk,
            transitionToken: nextOptions?.transitionToken,
            latestTransitionToken: this.latestTransitionToken,
          })
        ) {
          return false;
        }

        await this.requestVisibleStructuresRefresh({
          refreshExisting: nextOptions?.refreshExisting ?? false,
          transitionToken: nextOptions?.transitionToken,
          workLane: "critical",
        });
      },
      isDestroyed: () => this.isDestroyed,
      onPreviousUpdateFailed: (error) => {
        console.warn(`Previous structure chunk switch failed:`, error);
      },
      options,
      shouldAcceptRequest: shouldAcceptManagerChunkRequest,
      state: this.resolveChunkUpdateRuntimeState(),
      waitForSettle: nextFrameOrTimeout,
    });
  }

  recoverChunkUpdateAfterStall(input: RecoverManagerChunkRuntimeAfterStallInput): void {
    const { didApply } = recoverManagerChunkRuntimeAfterStall(this.resolveChunkUpdateRuntimeState(), input);
    if (!didApply) {
      return;
    }
    this.isUpdatingVisibleStructures = false;
    this.visibleStructurePassFence.invalidate();
  }

  private resolveChunkUpdateRuntimeState() {
    return bindManagerChunkRuntimeState({
      getCurrentChunk: () => this.currentChunk,
      setCurrentChunk: (chunkKey) => {
        this.currentChunk = chunkKey ?? MANAGER_UNCOMMITTED_CHUNK;
      },
      getInFlightPromise: () => this.chunkSwitchPromise,
      setInFlightPromise: (promise) => {
        this.chunkSwitchPromise = promise;
      },
      getLatestTransitionToken: () => this.latestTransitionToken,
      setLatestTransitionToken: (transitionToken) => {
        this.latestTransitionToken = transitionToken;
      },
      transitionChunkByToken: this.transitionChunkByToken,
    });
  }

  // Component rows change facts, not positions: only structures inside the window need a pass.
  private requestVisibleStructuresRefreshForEntities(entityIds: readonly ID[]): void {
    const refreshEntityIds = entityIds.filter((entityId) => this.visibleStructureWindow?.structures.has(entityId));
    if (refreshEntityIds.length > 0) {
      void this.requestVisibleStructuresRefresh({ refreshEntityIds });
    }
  }

  private requestVisibleStructuresRefresh(options: VisibleStructureRefreshOptions = {}): Promise<void> {
    if (this.isDestroyed) {
      return Promise.resolve();
    }

    this.recordPendingVisibleStructureRefresh(options);

    if (!isCommittedManagerChunk(this.currentChunk)) {
      return Promise.resolve();
    }

    return this.runVisibleStructuresUpdate().catch((error) => {
      console.error("Failed to update visible structures", error);
    });
  }

  private async flushPendingVisibleStructureRefresh(): Promise<boolean> {
    const options = this.takePendingVisibleStructureRefresh();
    this.isUpdatingVisibleStructures = true;
    try {
      const committed = await this.performVisibleStructuresUpdate(options);
      if (!committed && !this.isDestroyed) {
        this.recordPendingVisibleStructureRefresh(options);
      }
      return committed || this.isDestroyed;
    } catch (error) {
      if (!this.isDestroyed) {
        this.recordPendingVisibleStructureRefresh({ ...options, refreshExisting: true });
      }
      throw error;
    } finally {
      this.isUpdatingVisibleStructures = false;
    }
  }

  private takePendingVisibleStructureRefresh(): VisibleStructureRefreshOptions {
    const options = {
      refreshEntityIds: this.pendingVisibleStructureRefreshIds,
      refreshExisting: this.shouldRefreshExistingStructures,
      transitionToken: this.pendingVisibleStructureTransitionToken,
      workLane: this.pendingVisibleStructureWorkLane,
    };
    this.pendingVisibleStructureWorkLane = "visible";
    this.shouldRefreshExistingStructures = false;
    this.pendingVisibleStructureRefreshIds = new Set();
    this.pendingVisibleStructureTransitionToken = undefined;
    return options;
  }

  private recordPendingVisibleStructureRefresh(options: VisibleStructureRefreshOptions): void {
    if (options.workLane === "critical") {
      this.pendingVisibleStructureWorkLane = "critical";
    }
    this.shouldRefreshExistingStructures ||= options.refreshExisting ?? false;
    for (const entityId of options.refreshEntityIds ?? []) {
      this.pendingVisibleStructureRefreshIds.add(entityId);
    }
    if (options.transitionToken !== undefined) {
      this.pendingVisibleStructureTransitionToken = Math.max(
        options.transitionToken,
        this.pendingVisibleStructureTransitionToken ?? options.transitionToken,
      );
    }
  }

  /**
   * Check if a structure uses a non-default cosmetic skin.
   */
  private hasCosmeticSkin(structure: StructureInfo): boolean {
    // Frontier sites retain their landmark and guard composition.
    if (structure.frontierBeast || structure.supplyPost) return false;
    if (!structure.cosmeticId || !structure.cosmeticAssetPaths?.length) {
      return false;
    }
    return !structure.usesFallbackCosmeticSkin;
  }

  /** The height of the model the structure is drawn with; nothing stands over its tile until that model is loaded. */
  private resolveStructureModelHeight(structure: StructureInfo): number {
    if (structure.supplyPost || !structure.frontierBeast) return this.getModelForStructure(structure)?.height ?? 0;
    const models = this.structureModels.get(structure.structureType);
    const composition = frontierSiteComposition(structure.structureType);
    const landmark = (models?.get(this.getBaseStructureModelIndex(structure))?.height ?? 0) * composition.baseScale;
    const guard = riggedBeastHeight(structure.frontierBeast.beast, structure.frontierBeast.scale);
    return Math.max(landmark, guard + composition.beastY + (structure.frontierBeast.beast === "dark-fey" ? 0.04 : 0));
  }

  private getModelForStructure(structure: StructureInfo): StructureModel | undefined {
    if (this.hasCosmeticSkin(structure)) {
      return this.cosmeticStructureModels.get(structure.cosmeticId ?? "")?.[0];
    }

    return this.structureModels.get(structure.structureType)?.get(this.getBaseStructureModelIndex(structure));
  }

  private isStructureRenderable(structure: StructureInfo): boolean {
    if (structure.frontierBeast) {
      if (!this.riggedBeasts?.hasSpecies(structure.frontierBeast.beast)) return false;
      return frontierSiteComposition(structure.structureType).baseScale === 0
        ? true
        : Boolean(this.getModelForStructure(structure));
    }
    return Boolean(this.getModelForStructure(structure));
  }

  private getBaseStructureModelIndex(structure: StructureInfo): number {
    if (structure.structureType === StructureType.Ruin) {
      return ruinVariantModelIndex(ruinVariantForHex(structure.hexCoords.col, structure.hexCoords.row));
    }
    if (structure.structureType === StructureType.Camp && structure.campMight !== undefined) {
      return campModelIndex(structure.campMight);
    }
    if (structure.frontierBeast) return SITE_LANDMARK_MODEL_INDEX;
    if (structure.structureType === StructureType.Hyperstructure) return 0;
    if (structure.structureType === StructureType.Mine) {
      const index = Object.keys(MineKinds).map(Number).indexOf(structure.mineKind!);
      if (index < 0) throw new Error(`Unknown mine kind ${structure.mineKind}`);
      return index;
    }
    return structure.structureType === StructureType.Realm
      ? realmModelIndex(
          structure.level,
          structure.hasWonder,
          realmOrderAspect(structure.realmOrder, structure.realmAspect),
          structure.realmSkin,
        )
      : structure.stage;
  }

  private getStructureModelIndices(structure: StructureInfo): number[] {
    const base = this.getBaseStructureModelIndex(structure);
    if (structure.frontierBeast) return frontierSiteComposition(structure.structureType).baseScale === 0 ? [] : [base];
    return [base];
  }

  private async performVisibleStructuresUpdate(options: VisibleStructureRefreshOptions = {}): Promise<boolean> {
    if (this.isDestroyed) {
      return false;
    }

    if (!isCommittedManagerChunk(this.currentChunk)) {
      return false;
    }
    const visibleStructurePassSnapshot = this.captureVisibleStructurePassSnapshot(options.transitionToken);

    const visibleStructures = this.resolveVisibleStructuresForChunk(visibleStructurePassSnapshot.chunkKey);
    const preloadPlan = this.createStructureModelPreloadPlan(visibleStructures);
    await this.preloadStructureModels(preloadPlan, visibleStructures);

    if (this.shouldDiscardVisibleStructurePass(visibleStructurePassSnapshot)) {
      return false;
    }

    const renderableStructures = visibleStructures.filter((structure) => this.isStructureRenderable(structure));
    const currentVisibleIds = new Set<ID>(this.structureInstanceBindings.keys());
    this.riggedBeasts?.forEachMountedEntityId((entityId) => currentVisibleIds.add(entityId));
    const visibilityDiff = createManagerVisibilityDiff({
      currentVisibleIds,
      nextVisibleEntities: renderableStructures,
      getEntityId: (structure) => structure.entityId,
      refreshEntityIds: options.refreshEntityIds,
      refreshExisting: options.refreshExisting,
    });
    return await this.scheduleVisibleStructureCommit(visibleStructurePassSnapshot, visibilityDiff, options);
  }

  // A full refresh rebuilds the whole window and is sliced; a targeted or chunk diff is one
  // player-visible step and stays one task.
  private scheduleVisibleStructureCommit(
    snapshot: VisibleStructurePassSnapshot,
    visibilityDiff: ManagerVisibilityDiff<StructureInfo, ID>,
    options: VisibleStructureRefreshOptions,
  ): Promise<boolean> {
    const lane = options.workLane ?? "visible";
    if (options.refreshExisting) {
      return this.commitVisibleStructureDiffSliced(snapshot, visibilityDiff, lane);
    }
    return scheduleFrameBudgetWork(
      this.chunkWorkScheduler,
      lane,
      () => this.commitVisibleStructureDiff(snapshot, visibilityDiff),
      this.resolveVisibleStructureCommitOwner(options),
    );
  }

  private resolveVisibleStructureCommitOwner(options: VisibleStructureRefreshOptions): string {
    if (options.refreshEntityIds && [...options.refreshEntityIds].length > 0) {
      return "manager:structure-targeted-refresh";
    }
    return "manager:structure-visibility-diff";
  }

  private createStructureModelPreloadPlan(
    visibleStructures: StructureInfo[],
  ): StructureModelPreloadPlan<StructureType> {
    return buildStructureModelPreloadPlan<StructureInfo, StructureType>({
      visibleStructures,
      hasCosmeticSkin: (structure) => this.hasCosmeticSkin(structure),
      getStructureModelIndices: (structure) => this.getStructureModelIndices(structure),
      hasStructureModel: (structureType, modelIndex) =>
        this.structureModels.get(structureType)?.has(modelIndex) ?? false,
      hasCosmeticModel: (cosmeticId) => this.cosmeticStructureModels.has(cosmeticId),
    });
  }

  private captureVisibleStructurePassSnapshot(transitionToken?: number): VisibleStructurePassSnapshot {
    return {
      chunkKey: this.currentChunk,
      passFenceSnapshot: this.visibleStructurePassFence.capture(),
      transitionToken,
    };
  }

  private shouldDiscardVisibleStructurePass(snapshot: VisibleStructurePassSnapshot): boolean {
    return (
      this.isDestroyed ||
      this.currentChunk !== snapshot.chunkKey ||
      (snapshot.transitionToken !== undefined && snapshot.transitionToken !== this.latestTransitionToken) ||
      !this.visibleStructurePassFence.isCurrent(snapshot.passFenceSnapshot)
    );
  }

  private async preloadStructureModels(
    preloadPlan: StructureModelPreloadPlan<StructureType>,
    visibleStructures: readonly StructureInfo[] = [],
  ): Promise<void> {
    const missingRiggedSpecies = new Set<FrontierSpecies>();
    for (const structure of visibleStructures) {
      const species = structure.frontierBeast?.beast;
      if (species && !this.riggedBeasts?.hasSpecies(species)) {
        missingRiggedSpecies.add(species);
      }
    }
    const preloadPromises: Promise<unknown>[] = [
      ...preloadPlan.missingStructureModels.map(({ structureType, modelIndex }) =>
        this.ensureStructureModel(structureType, modelIndex),
      ),
      ...preloadPlan.missingCosmeticModels.map(({ cosmeticId, assetPaths }) =>
        this.ensureCosmeticStructureModels(cosmeticId, assetPaths),
      ),
      ...Array.from(missingRiggedSpecies, (species) => this.riggedBeasts.ensureSpecies(species)),
    ];

    if (preloadPromises.length === 0) {
      return;
    }

    try {
      await Promise.all(preloadPromises);
    } catch (error) {
      this.tellFailedLoad("Failed to preload structure models", error);
    }
  }

  private resolveVisibleStructureRotationY(structure: StructureInfo): number {
    if (structure.structureType === StructureType.Bank) {
      return (4 * Math.PI) / 6;
    }

    const rotationSeed = hashCoordinates(structure.hexCoords.col, structure.hexCoords.row);
    const rotationIndex = Math.floor(rotationSeed * 6);
    const basePaths = this.hasCosmeticSkin(structure)
      ? structure.cosmeticAssetPaths!
      : this.getStructureModelIndices(structure).map(
          (index) => this.structureModelPaths[String(structure.structureType)][index],
        );
    const modelPaths = structure.frontierBeast
      ? [...basePaths, FRONTIER_BEASTS[structure.frontierBeast.beast].path]
      : basePaths;
    return resolveStructureRotationY(modelPaths, (rotationIndex * Math.PI) / 3);
  }

  private syncVisibleStructurePresentation(structure: StructureInfo, rotationY: number): void {
    this.placeStructure(structure, rotationY, (structure, position) =>
      this.updateStructureCompactLabel(structure, position),
    );
  }

  private placeStructure(
    structure: StructureInfo,
    rotationY: number,
    syncCompactLabel?: (structure: StructureInfo, position: Vector3) => void,
  ): void {
    applyVisibleStructurePresentation({
      structure,
      rotationY,
      dummy: this.dummy,
      scratchPosition: this.scratchPosition,
      scratchCompactLabelPosition: this.scratchCompactLabelPosition,
      getWorldPositionForHexCoordsInto: (col, row, out) => {
        getWorldPositionForHexCoordsInto(col, row, out);
        return placePositionOnTerrain(out, this.resolveTerrainSurface());
      },
      resolveModelHeight: (structure) => this.resolveStructureModelHeight(structure),
      syncCompactLabel,
    });
  }

  private commitVisibleStructureDiff(
    snapshot: VisibleStructurePassSnapshot,
    visibilityDiff: ManagerVisibilityDiff<StructureInfo, ID>,
  ): boolean {
    if (this.shouldDiscardVisibleStructurePass(snapshot)) {
      return false;
    }

    const pass = this.beginVisibleStructurePass(visibilityDiff);
    try {
      return commitManagerVisibilityDiff({
        diff: visibilityDiff,
        isCurrent: () => !this.shouldDiscardVisibleStructurePass(snapshot),
        remove: (entityId) =>
          this.removeVisibleStructureInstance(entityId, pass.dirtyModels, pass.retainedRiggedBeastIds),
        add: (structure) => this.addVisibleStructureInstance(structure, pass.dirtyModels),
        commitVisibleIds: (visibleIds) => this.commitVisibleStructureIds(visibleIds, pass),
      });
    } finally {
      this.endVisibleStructureSlice(pass);
    }
  }

  // Every slice is its own queue task under the full-refresh owner and re-checks the pass fence,
  // so a superseded refresh stops between slices instead of finishing stale work.
  private commitVisibleStructureDiffSliced(
    snapshot: VisibleStructurePassSnapshot,
    visibilityDiff: ManagerVisibilityDiff<StructureInfo, ID>,
    lane: FrameBudgetWorkLane,
  ): Promise<boolean> {
    const pass = this.beginVisibleStructurePass(visibilityDiff);
    return commitManagerVisibilityDiffSliced({
      diff: visibilityDiff,
      getEntityId: (structure) => structure.entityId,
      isCurrent: () => !this.shouldDiscardVisibleStructurePass(snapshot),
      remove: (entityId) =>
        this.removeVisibleStructureInstance(entityId, pass.dirtyModels, pass.retainedRiggedBeastIds),
      add: (structure) => this.addVisibleStructureInstance(structure, pass.dirtyModels),
      commitVisibleIds: (visibleIds) => this.commitVisibleStructureIds(visibleIds, pass),
      schedule: (work, owner) => scheduleFrameBudgetWork(this.chunkWorkScheduler, lane, work, owner),
      owner: "manager:structure-full-refresh",
      sliceBudgetMs: FULL_REFRESH_SLICE_BUDGET_MS,
      endSlice: () => this.endVisibleStructureSlice(pass),
    });
  }

  private beginVisibleStructurePass(
    visibilityDiff: ManagerVisibilityDiff<StructureInfo, ID>,
  ): VisibleStructurePassScratch {
    const retainedRiggedBeastIds = new Set<ID>();
    for (const structure of visibilityDiff.entering) {
      if (!this.hasCosmeticSkin(structure) && structure.frontierBeast) retainedRiggedBeastIds.add(structure.entityId);
    }
    return { dirtyModels: new Set<StructureModel>(), retainedRiggedBeastIds };
  }

  /** Each slice's structures become drawable at its end; only the world bounds wait for the whole pass. */
  private endVisibleStructureSlice(pass: VisibleStructurePassScratch): void {
    this.flushDirtyStructureModels(pass);
  }

  private flushDirtyStructureModels({ dirtyModels }: VisibleStructurePassScratch): void {
    this.updateVisibleStructureModelCounts(dirtyModels);
    dirtyModels.clear();
  }

  private commitVisibleStructureIds(visibleIds: ID[], pass: VisibleStructurePassScratch): void {
    this.flushDirtyStructureModels(pass);
    this.applyPendingModelBounds();
    this.finalizeVisibleStructurePass(new Set(visibleIds));
  }

  private addVisibleStructureInstance(structure: StructureInfo, dirtyModels: Set<StructureModel>): void {
    const rotationY = this.resolveVisibleStructureRotationY(structure);
    this.syncVisibleStructurePresentation(structure, rotationY);
    this.lightGroundAround(structure, this.scratchPosition);

    const bindings = this.hasCosmeticSkin(structure)
      ? this.addVisibleCosmeticStructureInstances(structure, dirtyModels)
      : this.addVisibleBaseStructureInstances(structure, dirtyModels);
    for (const binding of bindings) {
      if (binding.model instanceof HyperstructureModel) {
        binding.model.setConstructionAt(binding.instanceIndex, {
          entityId: structure.entityId,
          progress: 100,
          completed: true,
        });
      }
      if (binding.model instanceof SettlementModel) {
        const realmAspect = realmOrderAspect(structure.realmOrder, structure.realmAspect);
        if (binding.model.kind === "realm") {
          binding.model.setOrderAt(binding.instanceIndex, structure.realmOrder, realmAspect);
        } else {
          binding.model.setRelationshipAt(binding.instanceIndex, resolveSettlementRelationship(structure.isMine));
        }
        binding.model.setWonderEntityAt(binding.instanceIndex, structure.entityId);
      }
    }
    if (bindings.length > 0) {
      this.structureInstanceBindings.set(structure.entityId, bindings);
    }
  }

  private addVisibleBaseStructureInstances(
    structure: StructureInfo,
    dirtyModels: Set<StructureModel>,
  ): StructureInstanceBinding[] {
    if (structure.frontierBeast) return this.addVisibleRiggedBeastStructureInstances(structure, dirtyModels);

    const models = this.structureModels.get(structure.structureType);
    if (!models) {
      return [];
    }

    const model = models.get(this.getBaseStructureModelIndex(structure));
    if (!model) {
      return [];
    }

    return [this.bindStructureInstance(model, structure.entityId, dirtyModels)].filter(isBoundStructureInstance);
  }

  private addVisibleRiggedBeastStructureInstances(
    structure: StructureInfo,
    dirtyModels: Set<StructureModel>,
  ): StructureInstanceBinding[] {
    const frontierBeast = structure.frontierBeast;
    if (!frontierBeast) return [];

    const composition = frontierSiteComposition(structure.structureType);
    const bindings: (StructureInstanceBinding | undefined)[] = [];
    if (composition.baseScale > 0) {
      const baseModel = this.structureModels
        .get(structure.structureType)
        ?.get(this.getBaseStructureModelIndex(structure));
      if (baseModel) {
        bindings.push(
          this.bindSitePart(baseModel, structure.entityId, dirtyModels, composition.baseScale, composition.baseZ),
        );
      }
    }

    this.mountSiteBeast(structure, frontierBeast);
    return bindings.filter(isBoundStructureInstance);
  }

  private mountSiteBeast(structure: StructureInfo, beast: FrontierBeast): void {
    const composition = frontierSiteComposition(structure.structureType);
    const originalPosition = this.dummy.position.clone();
    this.dummy.translateZ(composition.beastZ);
    this.dummy.translateY(composition.beastY);
    this.dummy.updateMatrix();
    try {
      this.riggedBeasts?.mount(structure.entityId, {
        species: beast.beast,
        position: this.dummy.position,
        rotationY: this.dummy.rotation.y,
        catalogScale: beast.scale,
        layer: this.beastLayerOf(structure),
      });
    } finally {
      this.dummy.position.copy(originalPosition);
      this.dummy.updateMatrix();
    }
  }

  private beastLayerOf(structure: StructureInfo): BeastLayer {
    if (!this.store) return 0;
    const gameId = configManager.getActiveGameId();
    const rules = readExpeditionRules(this.store, gameId);
    const site = this.store.get("ExpeditionSite", { game_id: gameId, entity_id: structure.entityId });
    const depth = rules && site ? expeditionDepth(rules, { y: site.row }) : 0;
    return (depth <= 0 ? 0 : depth >= 3 ? 3 : depth) as BeastLayer;
  }

  /** Compose both models in the site's local coordinates, restoring the common instance transform afterward. */
  private bindSitePart(
    model: StructureModel,
    entityId: ID,
    dirtyModels: Set<StructureModel>,
    scale: number,
    z: number,
  ): StructureInstanceBinding | undefined {
    const originalScale = this.dummy.scale.clone();
    const originalPosition = this.dummy.position.clone();
    this.dummy.translateZ(z);
    this.dummy.scale.multiplyScalar(scale);
    this.dummy.updateMatrix();
    try {
      return this.bindStructureInstance(model, entityId, dirtyModels);
    } finally {
      this.dummy.scale.copy(originalScale);
      this.dummy.position.copy(originalPosition);
      this.dummy.updateMatrix();
    }
  }

  private addVisibleCosmeticStructureInstances(
    structure: StructureInfo,
    dirtyModels: Set<StructureModel>,
  ): StructureInstanceBinding[] {
    const cosmeticId = structure.cosmeticId ?? "";
    const model = this.cosmeticStructureModels.get(cosmeticId)?.[0];
    if (!model) {
      return [];
    }

    return [this.bindStructureInstance(model, structure.entityId, dirtyModels)].filter(isBoundStructureInstance);
  }

  private bindStructureInstance(
    model: StructureModel,
    entityId: ID,
    dirtyModels: Set<StructureModel>,
  ): StructureInstanceBinding | undefined {
    const slots = this.structureInstanceSlots.get(model) ?? [];
    const instanceIndex = this.takeFreeStructureInstanceSlot(model, slots);
    if (instanceIndex >= STRUCTURE_INSTANCE_CAPACITY) {
      this.refuseStructureInstanceOverflow(entityId);
      return undefined;
    }

    slots[instanceIndex] = entityId;
    this.structureInstanceSlots.set(model, slots);
    model.setMatrixAt(instanceIndex, this.dummy.matrix);
    dirtyModels.add(model);

    const { x: worldX, z: worldZ } = this.dummy.position;
    return { instanceIndex, model, stood: this.dummy.matrix.clone(), worldX, worldZ };
  }

  // An overflow is a sizing bug, not a runtime condition: count it, warn once, and keep the pass alive.
  private refuseStructureInstanceOverflow(entityId: ID): void {
    if (this.hasWarnedStructureCapacityOverflow) return;
    this.hasWarnedStructureCapacityOverflow = true;
    console.error(
      `[StructureManager] entity ${entityId} exceeds the fixed structure instance capacity ${STRUCTURE_INSTANCE_CAPACITY}; refusing the instance`,
    );
  }

  private takeFreeStructureInstanceSlot(model: StructureModel, slots: Array<ID | undefined>): number {
    const freeSlot = this.structureInstanceFreeSlots.get(model);
    if (freeSlot === undefined || freeSlot < 0 || freeSlot >= slots.length || slots[freeSlot] !== undefined) {
      this.structureInstanceFreeSlots.delete(model);
      return slots.length;
    }

    const nextFreeSlot = slots.indexOf(undefined, freeSlot + 1);
    if (nextFreeSlot === -1) {
      this.structureInstanceFreeSlots.delete(model);
    } else {
      this.structureInstanceFreeSlots.set(model, nextFreeSlot);
    }
    return freeSlot;
  }

  private lightGroundAround(structure: StructureInfo, position: Vector3): void {
    const light = STRUCTURE_GROUND_LIGHTS[structure.structureType];
    if (light)
      this.hexagonScene?.getGroundLights()?.set(groundLightKey(structure.entityId), position.x, position.z, light);
  }

  private removeVisibleStructureInstance(
    entityId: ID,
    dirtyModels: Set<StructureModel>,
    retainedRiggedBeastIds?: ReadonlySet<ID>,
  ): void {
    this.hexagonScene?.getGroundLights()?.remove(groundLightKey(entityId));
    if (!retainedRiggedBeastIds?.has(entityId)) {
      this.riggedBeasts?.unmount(entityId);
    }
    const bindings = this.structureInstanceBindings.get(entityId);
    if (!bindings) {
      return;
    }

    this.structureInstanceBindings.delete(entityId);
    if (this.sitesLeaving.delete(entityId)) this.lowerSite(bindings);
    else this.freeStructureInstanceSlots(bindings, dirtyModels);
  }

  private lowerSite(bindings: readonly StructureInstanceBinding[]): void {
    this.sitesGoingDown.add(bindings, () => this.giveBackPlaces(bindings));
    this.coverMistAroundTile(new Vector3(bindings[0].worldX, 0, bindings[0].worldZ));
  }

  private coverMistAroundTile(on: Readonly<Vector3>): void {
    this.groundLids.coverMistAround(getWorldPositionForHex(getHexForWorldPosition(on)));
  }

  private giveBackPlaces(bindings: readonly StructureInstanceBinding[]): void {
    const dirtyModels = new Set<StructureModel>();
    this.freeStructureInstanceSlots(bindings, dirtyModels);
    this.updateVisibleStructureModelCounts(dirtyModels);
  }

  private freeStructureInstanceSlots(
    bindings: readonly StructureInstanceBinding[],
    dirtyModels: Set<StructureModel>,
  ): void {
    bindings.forEach(({ instanceIndex, model }) => {
      model.removeInstance(instanceIndex);
      const slots = this.structureInstanceSlots.get(model);
      if (slots) {
        slots[instanceIndex] = undefined;
        const firstFreeSlot = this.structureInstanceFreeSlots.get(model);
        if (firstFreeSlot === undefined || instanceIndex < firstFreeSlot) {
          this.structureInstanceFreeSlots.set(model, instanceIndex);
        }
      }
      dirtyModels.add(model);
    });
  }

  private updateVisibleStructureModelCounts(dirtyModels: Set<StructureModel>): void {
    if (dirtyModels.size > 0) markShadowCastersChanged();
    dirtyModels.forEach((model) => {
      const slots = this.structureInstanceSlots.get(model) ?? [];
      while (slots.length > 0 && slots.at(-1) === undefined) {
        slots.pop();
      }
      const firstFreeSlot = this.structureInstanceFreeSlots.get(model);
      if (firstFreeSlot !== undefined && firstFreeSlot >= slots.length) {
        this.structureInstanceFreeSlots.delete(model);
      }
      if (this.structureModelDrawCounts.get(model) !== slots.length) {
        model.setCount(slots.length);
        this.structureModelDrawCounts.set(model, slots.length);
      }
      if (slots.length === 0) {
        this.structureInstanceSlots.delete(model);
        this.structureInstanceFreeSlots.delete(model);
        this.structureModelDrawCounts.delete(model);
      }
    });
  }

  private finalizeVisibleStructurePass(visibleStructureIds: Set<ID>): void {
    this.previousVisibleIds = cleanupVisibleStructurePass({
      visibleStructureIds,
      removeStructureCompactLabel: (entityId) => this.removeStructureCompactLabel(entityId),
      previousVisibleIds: this.previousVisibleIds,
    });
  }

  private updateStructureCompactLabel(structure: StructureInfo, position: Vector3): void {
    if (!this.contentLadder.labels || structure.supplyPost || structure.structureType === StructureType.DeepSite) {
      this.removeStructureCompactLabel(structure.entityId);
      if (structure.supplyPost) this.plates.setPlaceWithoutLabel(structure.entityId, position);
      return;
    }

    this.placeRealmBane(structure, this.isUnderBane(structure));
    this.plates.setLabel({
      entityId: structure.entityId,
      position,
      plate: buildStructurePlate(
        {
          ...this.withGuardsAsFought(structure),
          watched: watchedSide(structure.owner.address),
          frontier: configManager.isFrontier(),
        },
        useChainTimeStore.getState().getNowSeconds(),
        this.store && readPlateReward(this.store, structure),
      ),
    });
    this.compactLabelIds.add(structure.entityId);
  }

  private refreshLivePlates(): void {
    for (const entityId of this.compactLabelIds) {
      const structure = this.resolveStructureInfoByEntityId(entityId);
      if (structure && (structure.guardArmies?.length ?? 0) > 0) this.refreshStructurePlate(structure);
    }
    this.refreshRealmBanes();
  }

  private removeStructureCompactLabel(entityId: ID): void {
    this.plates.removeLabel(entityId);
    this.compactLabelIds.delete(entityId);
    this.clearRealmBane(entityId);
  }

  private clearStructureCompactLabels(): void {
    this.plates.clear();
    this.compactLabelIds.clear();
    for (const entityId of [...this.realmBaneSlots]) this.clearRealmBane(entityId);
  }

  private refreshRealmBanes(): void {
    for (const entityId of this.compactLabelIds) {
      const structure = this.resolveStructureInfoByEntityId(entityId);
      if (structure) this.placeRealmBane(structure, this.isUnderBane(structure));
    }
  }

  private isUnderBane(structure: StructureInfo): boolean {
    if (!this.store || structure.structureType !== StructureType.Realm) return false;
    return underBane(
      this.store,
      configManager.getActiveGameId(),
      safeInteger(structure.entityId),
      useChainTimeStore.getState().getNowSeconds(),
    );
  }

  private placeRealmBane(structure: StructureInfo, baned: boolean): void {
    if (!baned) {
      this.clearRealmBane(structure.entityId);
      return;
    }
    const held = this.realmBaneSlots.indexOf(structure.entityId);
    const slot = held >= 0 ? held : this.freeRealmBaneSlot(structure.entityId);
    if (slot === null) return;
    const position = this.scratchBanePosition;
    getWorldPositionForHexCoordsInto(structure.hexCoords.col, structure.hexCoords.row, position);
    placePositionOnTerrain(position, this.resolveTerrainSurface());
    this.realmBanes.place(slot, position, REALM_BANE_DIAMETER);
  }

  private freeRealmBaneSlot(entityId: ID): number | null {
    const free = this.realmBaneSlots.indexOf(NO_REALM_BANE);
    const slot = free >= 0 ? free : this.realmBaneSlots.length;
    if (slot >= REALM_BANE_CAPACITY) {
      console.error(`[StructureManager] More than ${REALM_BANE_CAPACITY} baned realms in view: ${entityId} unmarked`);
      return null;
    }
    this.realmBaneSlots[slot] = entityId;
    return slot;
  }

  private clearRealmBane(entityId: ID): void {
    const slot = this.realmBaneSlots.indexOf(entityId);
    if (slot < 0) return;
    this.realmBaneSlots[slot] = NO_REALM_BANE;
    this.realmBanes.clear(slot);
  }

  private resolveVisibleStructuresForChunk(chunkKey: string): StructureInfo[] {
    return this.resolveStructureInfos(this.ensureVisibleStructureWindow(chunkKey).structures.values());
  }

  // Only a chunk change re-queries the bounds; inside a chunk the change set keeps the window current.
  private ensureVisibleStructureWindow(chunkKey: string): VisibleStructureWindow {
    if (this.visibleStructureWindow?.chunkKey === chunkKey) {
      return this.visibleStructureWindow;
    }

    const { startRow, startCol } = parseChunkKey(chunkKey);
    const bounds = this.resolveStructurePresentationBounds(startRow, startCol);
    const structures = new Map<ID, StructureSpatialRenderable>();
    this.queryStructuresInBounds(bounds).forEach((renderable) => {
      structures.set(renderable.entityId, renderable);
    });
    this.visibleStructureWindow = { chunkKey, bounds, structures };
    return this.visibleStructureWindow;
  }

  private queryStructureInfosInChunk(startRow: number, startCol: number): StructureInfo[] {
    return this.resolveStructureInfos(
      this.queryStructuresInBounds(this.resolveStructurePresentationBounds(startRow, startCol)),
    );
  }

  private queryStructuresInBounds(bounds: WorldSpatialBounds): readonly StructureSpatialRenderable[] {
    return this.worldSpatialProjection.getStructuresInBounds(bounds);
  }

  private resolveStructureInfos(renderables: Iterable<StructureSpatialRenderable>): StructureInfo[] {
    const structures: StructureInfo[] = [];
    for (const renderable of renderables) {
      const structure = this.resolveStructureInfo(renderable);
      if (structure) structures.push(structure);
    }
    return structures;
  }

  public setChunkBounds(bounds?: { box: Box3; sphere: Sphere }) {
    this.currentChunkBounds = bounds ?? undefined;
    this.visibleStructurePassFence.invalidate();
    // Model worldBounds are NOT applied here — they are deferred to
    // applyPendingModelBounds() which runs after instance data is rebuilt
    // in performVisibleStructuresUpdate. Applying bounds before instance
    // data is updated causes ghosting at chunk edges (old instances pass
    // frustum culling with new chunk bounds).
    this.hasPendingModelBounds = true;
  }

  private applyPendingModelBounds() {
    if (!this.hasPendingModelBounds) return;
    this.hasPendingModelBounds = false;
    const bounds = this.currentChunkBounds;
    this.forEachStructureModel((model) => model.setWorldBounds(bounds));
  }

  private isChunkVisible(): boolean {
    if (!this.currentChunkBounds) {
      return true;
    }
    return this.visibilityManager?.isBoxVisible(this.currentChunkBounds.box) ?? true;
  }

  updateAnimations(deltaTime: number, visibility?: AnimationVisibilityContext, animationsPaused = false) {
    if (!this.isChunkVisible()) {
      return;
    }

    this.groundLids.step(deltaTime);
    if (this.sitesGoingDown.step(deltaTime)) markShadowCastersChanged();

    if (!animationsPaused && this.contentLadder.structureModels) {
      const context = this.resolveAnimationVisibilityContext(visibility);
      const nightAmount = resolveRewardNightAmount(useUIStore.getState().cycleProgress);
      const weather = this.hexagonScene?.getWeatherAtmosphereState();
      setCampWind(weather);
      this.forEachStructureModel((model) => {
        if (model instanceof RewardTileModel) model.updatePresentation(nightAmount);
        if (model instanceof SettlementModel) model.setWind(weather);
        model.updateAnimations(deltaTime, context);
      });
      this.riggedBeasts?.update(deltaTime, context, animationsPaused);
    }
  }

  public combatFighter(
    entityId: ID,
    foe: Readonly<Vector3>,
    fallsInFight: boolean,
    troops?: TroopType,
  ): Fighter | undefined {
    const standing = this.riggedBeasts?.fighter(entityId, foe, fallsInFight);
    if (!fallsInFight) return standing;
    if (!standing) return this.fighterOfClearedSite(entityId, foe, troops);
    const site = this.resolveStructureInfoByEntityId(entityId);
    return site ? this.holdSiteUntilItsFightIsOver(site, standing) : standing;
  }

  private holdSiteUntilItsFightIsOver(site: StructureInfo, beast: Fighter): Fighter {
    this.sitesOfLastFights.set(site.entityId, site);
    const letGo = () => {
      if (this.sitesOfLastFights.get(site.entityId) !== site) return;
      this.sitesOfLastFights.delete(site.entityId);
      this.riggedBeasts.unmount(site.entityId);
      if (!this.isDestroyed) this.refreshStructurePresentation(site.entityId);
    };
    return {
      ...beast,
      fightOver: () => {
        beast.fightOver?.();
        letGo();
      },
    };
  }

  private fighterOfClearedSite(
    entityId: ID,
    foe: Readonly<Vector3>,
    troops: TroopType | undefined,
  ): Fighter | undefined {
    const site = this.store?.get("ExpeditionSite", {
      game_id: configManager.getActiveGameId(),
      entity_id: entityId,
    });
    if (!this.store || !site?.clear) return undefined;
    const beast = siteFrontierBeast(this.store, site, troops);
    const renderable = this.worldSpatialProjection.getStructure(entityId);
    if (!beast || !renderable) return undefined;
    if (!this.riggedBeasts.hasSpecies(beast.beast)) {
      void this.preloadBeast(beast.beast);
      return undefined;
    }
    const fallen = {
      ...this.buildSiteInfo(renderable, site.category as StructureType, 0n),
      frontierBeast: beast,
      campMight: site.category === StructureType.Camp ? campMight(this.store, site) : undefined,
    };
    this.placeStructure(fallen, this.resolveVisibleStructureRotationY(fallen));
    this.mountSiteBeast(fallen, beast);
    const fighter = this.riggedBeasts.fighter(entityId, foe, true);
    this.riggedBeasts.unmount(entityId);
    return fighter;
  }

  private async preloadBeast(species: FrontierSpecies): Promise<void> {
    try {
      await this.riggedBeasts.ensureSpecies(species);
    } catch (error) {
      console.error(`Failed to preload ${species}`, error);
    }
  }

  private resolveAnimationVisibilityContext(
    provided?: AnimationVisibilityContext,
  ): AnimationVisibilityContext | undefined {
    if (provided) {
      return provided;
    }

    if (!this.hexagonScene) {
      return undefined;
    }

    const camera = this.hexagonScene.getCamera();
    if (!camera) {
      return undefined;
    }

    this.animationCameraPosition.copy(camera.position);

    if (!this.animationVisibilityContext) {
      this.animationVisibilityContext = {
        visibilityManager: this.visibilityManager,
        cameraPosition: this.animationCameraPosition,
        maxDistance: this.animationCullDistance,
      };
    } else {
      this.animationVisibilityContext.visibilityManager = this.visibilityManager;
      this.animationVisibilityContext.cameraPosition = this.animationCameraPosition;
      this.animationVisibilityContext.maxDistance = this.animationCullDistance;
    }

    return this.animationVisibilityContext;
  }

  public setAnimationCullDistance(distance: number): void {
    this.animationCullDistance = distance;
    // Invalidate the cached animation context so the new distance is rebuilt on next use.
    this.animationVisibilityContext = undefined;
  }

  /** A scene leaving the map leaves no plate open; the next hover opens one again. */
  public removeLabelsFromScene() {
    this.plates.clearHover();
  }

  /** Opens the structure's plate: the pointer is on its tile. */
  public showLabel(entityId: ID): boolean {
    const normalizedEntityId = normalizeEntityId(entityId);
    if (normalizedEntityId === undefined || !this.resolveStructureInfoByEntityId(normalizedEntityId)) {
      return false;
    }
    this.plates.setHover(normalizedEntityId);
    return true;
  }

  public hideLabel(_entityId: ID): void {
    this.plates.clearHover();
  }

  public hideAllLabels(): void {
    this.plates.clearHover();
  }

  /** Redraws a structure's plate from fresh facts, where it has one. */
  public refreshPlate(entityId: ID): void {
    const structure = this.resolveStructureInfoByEntityId(entityId);
    if (structure) this.refreshStructurePlate(structure);
  }

  private refreshStructurePlate(structure: StructureInfo): void {
    if (!this.compactLabelIds.has(structure.entityId)) return;
    this.updateStructureCompactLabel(structure, this.resolveStructureCompactLabelPosition(structure));
  }

  /**
   * Update structure battle direction and label
   */
  public updateBattleDirection(entityId: ID, degrees: number | undefined, role: "attacker" | "defender"): void {
    const normalizedEntityId = normalizeEntityId(entityId);
    if (normalizedEntityId === undefined) {
      console.warn("[StructureManager] Received battle direction update without a valid entity id", {
        entityId,
        degrees,
        role,
      });
      return;
    }

    const directions = this.battleDirectionsByStructure.get(normalizedEntityId) ?? {};

    if (role === "attacker") {
      directions.attackedTowardDegrees = degrees;
    } else {
      directions.attackedFromDegrees = degrees;
    }
    this.battleDirectionsByStructure.set(normalizedEntityId, directions);
    this.invalidateStructureInfo(normalizedEntityId);

    const structure = this.resolveStructureInfoByEntityId(normalizedEntityId);
    if (structure) this.refreshStructurePlate(structure);
  }

  public troopNumberPlace(entityId: ID): TroopNumberPlace | undefined {
    const structure = this.resolveStructureInfoByEntityId(entityId);
    if (!structure) return undefined;
    const at = getWorldPositionForHexCoordsInto(structure.hexCoords.col, structure.hexCoords.row, new Vector3());
    placePositionOnTerrain(at, this.resolveTerrainSurface(), TROOP_NUMBER_HEIGHT);
    return { mine: structure.isMine, at };
  }

  private playStructureGuardDifferenceFx(entityId: ID, previousGuards: GuardArmy[], currentGuards: GuardArmy[]) {
    if (previousGuards.length === 0 || currentGuards.length === 0) return;

    const place = this.troopNumberPlace(entityId);
    if (!place) return;

    for (const newGuard of currentGuards) {
      const oldGuard = previousGuards.find((guard) => guard.slot === newGuard.slot);
      if (!oldGuard || oldGuard.count === newGuard.count) {
        continue;
      }

      this.fxManager.playTroopDiffFx(entityId, newGuard.count - oldGuard.count, place);
    }
  }

  /**
   * Sync public incoming troop arrivals onto known structures and refresh visible labels as needed.
   */
  public setIncomingTroopArrivalsByStructure(arrivalsByStructure: Record<string, IncomingTroopArrival[]>): void {
    const nowSeconds = useChainTimeStore.getState().getNowSeconds();
    this.incomingTroopArrivalsByStructure.clear();

    this.worldSpatialProjection.getStructures(activeMapLayer()).forEach((renderable) => {
      const nextArrivals = arrivalsByStructure[String(renderable.entityId)];
      if (nextArrivals?.length) this.incomingTroopArrivalsByStructure.set(renderable.entityId, nextArrivals);

      const structure = this.resolveStructureInfo(renderable);
      if (!structure) return;
      this.syncIncomingTroopArrivalsForStructure(structure, nextArrivals, nowSeconds);
      this.updateTimedLabelTracking(structure.entityId, structure.battleCooldownEnd, structure.incomingTroopArrivals);
    });
  }

  private syncIncomingTroopArrivalsForStructure(
    structure: StructureInfo,
    nextIncomingTroopArrivals: IncomingTroopArrival[] | undefined,
    nowSeconds: number,
  ) {
    const arrivalUpdate = resolveStructureIncomingTroopArrivals({
      currentIncomingTroopArrivals: structure.incomingTroopArrivals,
      nextIncomingTroopArrivals,
      nowSeconds,
    });

    if (!arrivalUpdate.changed) {
      return;
    }

    if (arrivalUpdate.incomingTroopArrivals?.length) {
      this.incomingTroopArrivalsByStructure.set(structure.entityId, arrivalUpdate.incomingTroopArrivals);
    } else {
      this.incomingTroopArrivalsByStructure.delete(structure.entityId);
    }
    structure.incomingTroopArrivals = arrivalUpdate.incomingTroopArrivals;
    this.refreshStructurePlate(structure);
  }

  /**
   * Update timed label tracking for a structure.
   * Adds to or removes from the active timer set based on whether a battle timer or incoming troop countdown is active.
   */
  private updateTimedLabelTracking(
    entityId: ID,
    battleCooldownEnd: number | undefined,
    incomingTroopArrivals?: IncomingTroopArrival[],
  ): void {
    const nowSeconds = useChainTimeStore.getState().getNowSeconds();
    if (shouldTrackTimedStructureLabel({ battleCooldownEnd, incomingTroopArrivals, nowSeconds })) {
      this.structuresWithActiveTimedLabels.add(entityId);
      return;
    }

    this.structuresWithActiveTimedLabels.delete(entityId);
  }

  /**
   * Start the timed label update system
   */
  private startTimedLabelUpdates(): void {
    this.timedLabelInterval = setInterval(() => {
      this.recomputeTimedLabelDataForAllStructures();
      this.refreshLivePlates();
    }, 1000);
  }

  /**
   * Update battle timers and incoming troop countdowns for structures with active timed labels.
   * Only iterates structures in structuresWithActiveTimedLabels set (O(active) instead of O(total)).
   */
  private recomputeTimedLabelDataForAllStructures(): void {
    const inactiveTimedLabels: ID[] = [];
    const nowSeconds = useChainTimeStore.getState().getNowSeconds();

    for (const entityId of this.structuresWithActiveTimedLabels) {
      const structure = this.resolveStructureInfoByEntityId(entityId);
      if (!structure) {
        inactiveTimedLabels.push(entityId);
        continue;
      }

      const timedLabelState = resolveTimedStructureLabelState({
        battleCooldownEnd: structure.battleCooldownEnd,
        incomingTroopArrivals: structure.incomingTroopArrivals,
        nowSeconds,
      });

      if (structure.battleTimerLeft !== timedLabelState.battleTimerLeft) {
        structure.battleTimerLeft = timedLabelState.battleTimerLeft;
      }

      if (structure.incomingTroopArrivals !== timedLabelState.incomingTroopArrivals) {
        structure.incomingTroopArrivals = timedLabelState.incomingTroopArrivals;
      }

      if (!timedLabelState.isActive) {
        inactiveTimedLabels.push(entityId);
        // The cooldown ending drops the under-attack priority; no component row changes to trigger a refresh.
        this.syncStructureCompactLabel(structure);
      }

      this.refreshStructurePlate(structure);
    }

    for (const entityId of inactiveTimedLabels) {
      this.structuresWithActiveTimedLabels.delete(entityId);
    }
  }
}

const groundLightKey = (entityId: ID) => `structure:${entityId}`;
