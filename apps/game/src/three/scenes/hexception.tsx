import { BuildingPokes } from "../structures/building-pokes";
import { drawFirstTimeInSteps } from "@/three/first-draw-steps";
import {
  getBuildingDisplayName,
  resolveBuildingModelSelection,
  type BoardBuilding,
  type BuildingModelSelection,
} from "./hexception-building-model";
import { markShadowCastersChanged } from "@/three/shadow-refresh-policy";
import { presentResult } from "@/three/presented-results";
import { worldOrigin } from "@/three/world-origin";
import { holdPartHeadings } from "../structures/held-heading";
import { frontierPaintedBuildingPath, tieredBuildingFamily } from "../structures/frontier-painted-buildings";
import { buildingTypeTier, raisedLineOf, realmAspect, realmWornSkinFamily } from "@bibliothecadao/eternum";
import { paddockModels } from "../structures/paddock";
import { hexKey } from "../utils/hex-lattice";
import { isNaturePlace, natureJoins } from "../structures/nature-joins";
import { isWonderModelPath } from "../structures/realm-design";
import { RealmLivingAura } from "../structures/realm-living-aura";
import { realmCastleKitPath, realmViewSource, realmWallKitPath } from "../structures/realm-view-kit";
import { disposeSceneTemplates } from "@/three/utils/scene-templates";
import { HexceptionModels, buildingTurnY, prepareBuildingModel } from "./hexception-models";
import { settledWithinVisibleTime } from "./visible-time-limit";
import { SettlementAnimation } from "../structures/settlement-animation";
import { HyperstructureModel } from "../structures/hyperstructure-model";
import {
  SettlementAppearance,
  resolveSettlementRelationship,
  type SettlementRelationship,
} from "../structures/settlement-appearance";
import { isRealmModelPath, isSettlementModelPath } from "../constants/scene-constants";
import { withFlagCloth } from "../structures/flag-cloth";
import { isAddressEqualToAccount } from "../utils/utils";
import {
  createHexceptionTerrainRequest,
  createHexceptionVillage,
  getLocalHexDisk,
  getLocalTerrainRegions,
  LOCAL_REGION_RADIUS,
  resolveLocalHexOnMap,
  type RealmVillageInput,
} from "./hexception-terrain";
import type { VillageLife, WalkableVillage } from "@/three/terrain/village-lanes";
import { builderOffset } from "@/three/structures/villager";
import { VillageWalkers } from "@/three/terrain/village-walkers";
import { atJetty } from "./fishing-scene";
import { createSpireVeil } from "./worldmap-spire-dive";
import { claimCamera } from "./camera-moves";
import { pressWaitingPet } from "@/sync/waiting-pet";
import { changesVillageLife, readVillageLife } from "@/three/scenes/realm-village-life";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { useTooltipStore } from "@/hooks/store/use-tooltip-store";
import { getCurrentPlayRouteBootToken, usePlayRouteReadinessStore } from "@/game-entry/play-route-readiness-store";
import { actNowRefusal, canIssueOrders } from "@/utils/can-issue-orders";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { resolveStoredLocalCameraDistance, useCameraZoomStore } from "@/hooks/store/use-camera-zoom-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { resolveStructureRotationY } from "@/three/structures/structure-orientation";
import { resolvePlayRouteTarget } from "@/play/navigation/play-route-target";
import { RealmGridBuilds } from "./hexception-grid-builds";
import type { PipelineCompiler } from "@/three/pipeline-compiler";
import { getGameModeConfig } from "@/config/game-modes";
import type { GameModeConfig } from "@/config/game-modes";
import {
  BUILDINGS_CATEGORIES_TYPES,
  BUILDINGS_GROUPS,
  HEX_SIZE,
  LOCAL_CAMERA_ZOOM,
  MinesMaterialsParams,
  structureTypeToBuildingType,
} from "@/three/constants";
import {
  BuildingPreview,
  applyPendingBuildingMaterials,
  disposeClonedBuildingMaterials,
} from "@/three/managers/building-preview";
import { SMALL_DETAILS_NAME } from "@/three/managers/instanced-model";
import { needsReframing } from "@/three/scenes/lesson-highlights";
import { openMapArea } from "@/three/utils/labels/hud-clearance";
import { projectPointToScreen } from "@/three/utils/project-hex-to-screen";
import { requestFrameOrTimeout } from "@/utils/frame-or-timeout";
import type { PlotMark } from "@/three/managers/reach-edge-layer";
import { plotLookOn } from "@/three/managers/worldmap-interaction-palette";
import { SceneManager } from "@/three/scene-manager";
import { HexagonScene } from "@/three/scenes/hexagon-scene";
import { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import { REALM_TERRAIN_LOOK } from "@/three/terrain/terrain-material";
import type { TerrainSurface } from "@/three/terrain/terrain-surface";
import type { PreparedTerrainPage, TerrainCellInput, TerrainPageRequest } from "@/three/terrain/terrain-types";
import {
  type BuildingEntrance,
  type BuildingInstanceAction,
  buildingEntrance,
  buildingKey,
  reconcileBuildingUpdate,
  isJoinChange,
  isTierChange,
  resolveBuildingInstanceAction,
  type TargetedBuildingReconciliation,
} from "@/three/scenes/hexception-building-reconciliation";
import { dragPlots } from "@/three/scenes/plot-drag";
import { playBuildingSound } from "@/three/sound/utils";
import { MatrixPool } from "@/three/utils/matrix-pool";
import {
  navigateToStructure,
  toggleMapHexView,
  selectNextStructure as utilSelectNextStructure,
} from "@/three/utils/navigation";
import { SceneShortcutManager } from "@/three/utils/shortcuts";
import { runWithFrameWorkOwner } from "@/three/frame-work-owner";
import { gltfLoader } from "@/three/utils/utils";
import { LeftView } from "@/types";
import {
  buildableRadius,
  BuildingSystemUpdate,
  NEUTRAL_BIOME_CLIMATE,
  nearestPlot,
  StructureProgress,
  getBlockTimestamp,
  isExpeditionRealm,
  Position,
  structureMapPosition,
} from "@bibliothecadao/eternum";

import { HexceptionAmbienceSystem } from "@/three/systems/hexception-ambience-system";
import { pickLocalRealm } from "./local-realm";
import { IS_FLAT_MODE } from "@/ui/config";
import { UNDEFINED_STRUCTURE_ENTITY_ID } from "@/utils/native-id";

import { requireActiveGameClient, syncRealmVisitForStructure } from "@/sync/active-game-client";
import { playerStructuresView, readFactView, watchFactView } from "@/sync/fact-views";
import {
  safeInteger,
  type GameClientSetup as SetupResult,
  type NativeFactChange,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import {
  type BuildingTiles,
  ResourceManager,
  configManager,
  DEFAULT_COORD_ALT,
  storedBiomeAt,
} from "@bibliothecadao/eternum";
import { requireActiveGameSyncRuntime } from "@bibliothecadao/eternum/game-sync";
import {
  BUILDINGS_CENTER,
  BiomeType,
  BuildingType,
  HexPosition,
  ID,
  RealmLevels,
  ResourceMiningTypes,
  ResourcesIds,
  Structure,
  StructureType,
  getHexDistance,
  getProducedResource,
  resourceName,
} from "@bibliothecadao/types";
import gsap from "gsap";
import {
  AnimationClip,
  AnimationMixer,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Raycaster,
  Vector2,
  Vector3,
} from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import { structureGroundLight } from "../structures/structure-ground-lights";
import { groundLightStrength } from "@/utils/cycle-progress";
import { SceneName } from "../types";
import { holdRealmPan, localCameraMaxDistance } from "./local-camera-reach";
import { SelectedHexManager } from "../managers/selected-hex-manager";
import { LOCAL_HEX_SPACE, type HexSpace } from "../utils/utils";
import { localHexPosition } from "./hexception-layout";
import { buildFace, hoveredBuildingFace, pausedFace } from "../utils/labels/hex-hover-label";
import type { PreviewBuilding } from "@/three/managers/building-ghost";
import { type WordsFace, WorldWords } from "../world-words";
import { MODE_MODEL_PATHS } from "../constants/mode-model-paths";
import { words } from "@/ui/design-system/kit/words";

const loader = gltfLoader;
const BUILDING_RENDER_SIGNATURE = "eternumBuildingRenderSignature";
/** How long a castle upgrade's new ring stays lit before the board rests. */
const NEW_RING_LIT_MS = 2_400;

const VILLAGE_READ_SECONDS = 5;

interface HexceptionBuilding {
  category: BUILDINGS_CATEGORIES_TYPES;
  col: number;
  matrix: Matrix4;
  paused: boolean;
  facing: number;
  pending?: boolean;
  resource?: ResourcesIds;
  row: number;
  structureType?: StructureType | null;
  /** The building's tier; past I it draws its tier's model. */
  tier?: number;
}

interface RealmModelContext {
  realmId: ID;
  tiles: BuildingTiles;
  stage: RealmLevels | StructureProgress;
  mainStructureType: StructureType | undefined;
  board: readonly BoardBuilding[];
  paddocks?: ReadonlyMap<string, number>;
}

const structureStage = (tiles: BuildingTiles, realmId: ID): RealmLevels | StructureProgress =>
  tiles.structureType() === StructureType.Hyperstructure ? StructureProgress.STAGE_3 : tiles.getRealmLevel(realmId);

const pageAheadKey = (request: TerrainPageRequest): string => JSON.stringify([worldOrigin(), request]);

interface RealmBinding {
  tiles: BuildingTiles;
  realmId: ID;
  center: HexPosition;
  stage: RealmLevels | StructureProgress;
}

interface RealmLayout {
  matrices: Record<BiomeType | "Empty" | string, Matrix4[]>;
  buildings: HexceptionBuilding[];
  highlights: HexPosition[];
  plots: { position: HexPosition; bare: boolean }[];
  mapHexes: Set<string>;
}

const generateHexPositions = (center: HexPosition, radius: number) =>
  getLocalHexDisk(center, radius).map((cell) => ({
    ...localHexPosition(cell),
    ...cell,
    color: new Color("gray"),
  }));

const BIOME_MATRIX_KEYS = [
  "None",
  "Ocean",
  "DeepOcean",
  "Beach",
  "Scorched",
  "Bare",
  "Tundra",
  "Snow",
  "TemperateDesert",
  "Shrubland",
  "ShrublandAlt",
  "Taiga",
  "Grassland",
  "GrasslandAlt",
  "TemperateDeciduousForest",
  "TemperateDeciduousForestAlt",
  "TemperateRainForest",
  "SubtropicalDesert",
  "TropicalSeasonalForest",
  "TropicalRainForest",
  "Empty",
] as const;

const emptyTerrainMatricesByBiome = (): Record<BiomeType | "Empty" | string, Matrix4[]> =>
  Object.fromEntries(BIOME_MATRIX_KEYS.map((key) => [key, []]));

/** The grid's matrices go back to the pool once the page they described is presented or dropped. */
const releaseGridMatrices = (terrainMatricesByBiome: Record<BiomeType | "Empty" | string, Matrix4[]>): void => {
  const matrixPool = MatrixPool.getInstance();
  for (const matrices of Object.values(terrainMatricesByBiome)) {
    matrixPool.releaseAll(matrices);
    // Cleared so a released matrix is never reused through this record.
    matrices.length = 0;
  }
};

const HOVERED_BUILDING = "hovered-building";
const BUILD_SIGN = "build-sign";
const BUILD_LIFT = 72;
const pausedKey = ({ col, row }: HexPosition): string => `paused:${col},${row}`;

const isSamePlot = (one: HexPosition, other: HexPosition): boolean => one.col === other.col && one.row === other.row;

export default class HexceptionScene extends HexagonScene {
  /** A realm's buildings sit on their own local lattice, never moved by the world map's floating origin. */
  protected override get hexSpace(): HexSpace {
    return LOCAL_HEX_SPACE;
  }

  private readonly hexceptionRadius = LOCAL_REGION_RADIUS;
  private destroyed = false;
  /** Each building model the realm draws, loaded the first time a building or the build preview needs it. */
  private readonly models = new HexceptionModels(
    (path) => this.loadBuildingModel(path),
    () => {
      if (this.isEntered) this.reconcileAllBuildingInstances(this.tileManager.structureType());
    },
  );
  private readonly settlementPresentations = new Map<
    string,
    {
      appearance: SettlementAppearance;
      animation: SettlementAnimation;
      realm: boolean;
      relationship?: SettlementRelationship;
      orderKey?: string;
    }
  >();
  private buildingInstances: Map<string, Group> = new Map();
  private pendingBuildingKeys: Set<string> = new Set();
  private readonly wonderAuras = new Map<string, RealmLivingAura>();
  private buildingMixers: Map<string, AnimationMixer> = new Map();
  private hyperstructureModel?: HyperstructureModel;
  private buildings: HexceptionBuilding[] = [];
  centerColRow: number[] = [0, 0];
  private highlights: { col: number; row: number }[] = [];
  private buildingPreview: BuildingPreview | null = null;
  private pinnedPlots: HexPosition[] = [];
  private dragFrom: HexPosition | null = null;
  private dragging = false;
  /** The radius of the ring a castle upgrade just opened, until the grid lights it. */
  private newRingRadius: number | null = null;
  private newRingTimer: number | undefined;
  /** The entered structure's building slots; setup() binds it before the scene is entered. */
  private tileManager!: BuildingTiles;
  private openPlotMark!: SelectedHexManager;
  /**
   * The realm the board draws, whose slots tileManager reads: a hover, a tap, a placement and each model, its stage and
   * tier name it, so what a card reads of a plot is what its hover read and what the board shows, whichever realm the
   * session holds since. None until the first setup draws one.
   */
  private shownRealmId: ID = UNDEFINED_STRUCTURE_ENTITY_ID;
  private cast?: import("../terrain/pond-fishing").Cast;
  private leaveJetty?: () => void;
  private readonly walkers: VillageWalkers;
  private readonly pokes = new BuildingPokes();
  private village?: WalkableVillage & {
    realmId: number;
    boardRadius: number;
    paddocks: ReadonlyMap<string, number>;
  };
  private villageLifeRead?: string;
  private sinceVillageRead = 0;
  private readonly words = new WorldWords();
  private structureStage: RealmLevels | StructureProgress = RealmLevels.Settlement;
  private minesMaterials: Map<number, MeshStandardMaterial> = new Map();
  private structureIndex: number = 0;
  private playerStructures: Structure[] = [];
  private mode: GameModeConfig;
  private ambienceSystem: HexceptionAmbienceSystem | null = null;
  private readonly proceduralTerrain: ProceduralTerrain;
  private buildingUpdateUnsubscribe: (() => void) | null = null;
  private isInitialized = false;
  private localAssetsStarted = false;
  private lastRealmKey?: string;
  private activeRealmGeneration = 0;
  private readonly gridBuilds = new RealmGridBuilds();
  private localPresentation: Promise<void> = Promise.resolve();
  private localPresentationReady = true;
  // Presentable once the realm's first frame has been drawn behind the held map frame (see whenPresentable).
  private presentation: Promise<void> = Promise.resolve();
  // Store Zustand unsubscribe functions to clean up on destroy
  private storeUnsubscribes: (() => void)[] = [];
  // True from setup until switch-off. Store subscriptions fire in every scene, so a grid rebuild (and the
  // hex-ready mark it ends with) only counts while this scene is the one being entered or shown.
  private isEntered = false;
  // The map hexes the local view's ground shows, and whether the grid is behind its facts: one of those tiles, or the
  // castle's level, changed since it was drawn.
  private shownMapHexes = new Set<string>();
  private pageAhead: { key: string; page: Promise<PreparedTerrainPage> } | null = null;
  private gridIsStale = false;
  private shownRealmBuildingsScoped = true;
  private readonly localZoomPersistDebounceMs = 500;
  private localZoomPersistTimeout: ReturnType<typeof setTimeout> | null = null;
  private readonly previousTarget = new Vector3();
  private readonly releaseMouseDrag = () => this.releasePlotDrag();
  private releasePlotDrag() {
    if (this.dragFrom === null) return;
    this.dragFrom = null;
    this.controls.enablePan = true;
  }

  private readonly handleLocalZoomControlsChange = () => {
    if (this.sceneManager.getCurrentScene() !== SceneName.Hexception) return;
    if (this.isEntered && !this.cameraOwnedByFlight && !this.isCameraTransitionInProgress()) {
      holdRealmPan(
        this.camera.position,
        this.controls.target,
        this.previousTarget,
        buildableRadius(this.structureStage),
        this.camera,
      );
    }
    // A wheel zooms through the controls alone: the fog and far plane follow it here, as a pinch's do.
    this.syncDistanceVisuals();
    // Programmatic camera transitions (scene entry, camera-view resets) must
    // not overwrite the player's chosen zoom; only interactive zooms persist.
    if (this.cameraOwnedByFlight || this.isCameraTransitionInProgress()) return;
    this.scheduleLocalZoomPersist();
  };

  constructor(
    controls: MapControls,
    game: SetupResult,
    mouse: Vector2,
    raycaster: Raycaster,
    sceneManager: SceneManager,
    private readonly compilePipelines: PipelineCompiler = async () => {},
  ) {
    super(SceneName.Hexception, controls, game, mouse, raycaster, sceneManager);

    this.proceduralTerrain = new ProceduralTerrain({
      compilePipelines: this.compilePipelines,
      scene: this.scene,
      look: REALM_TERRAIN_LOOK,
    });
    this.scene.add(this.proceduralTerrain.object3d);
    this.walkers = new VillageWalkers(this.scene, this.getTerrainSurface());
    this.mode = getGameModeConfig();

    this.ambienceSystem = new HexceptionAmbienceSystem(this.scene);
    this.applyAmbienceAppearance();
    this.storeUnsubscribes.push(useWorldAppearanceStore.subscribe(() => this.applyAmbienceAppearance()));
    this.storeUnsubscribes.push(this.game.store.subscribe((changes) => this.answerFactChanges(changes)));

    this.inputManager.placement = () => useUIStore.getState().previewBuilding;
    this.inputManager.addListener("contextmenu", () => {
      this.clearBuildingMode();
    });

    this.state = useUIStore.getState();

    this.registerRealmShortcuts();

    if (this.GUIFolder) {
      this.GUIFolder.add(this, "structureStage", 0, 3).onFinishChange((value: RealmLevels) => {
        this.structureStage = value;
        this.removeCastleFromScene();
        this.updateHexceptionGrid(this.hexceptionRadius);
      });
    }

    // Store all Zustand subscriptions for cleanup on destroy
    this.updatePlayerStructures(readFactView(game.store, playerStructuresView));
    this.storeUnsubscribes.push(
      watchFactView(game.store, playerStructuresView, (structures) => this.updatePlayerStructures(structures)),
    );

    this.storeUnsubscribes.push(
      useUIStore.subscribe(
        (state) => state.previewBuilding,
        (building, previous) => {
          if (building?.type === BuildingType.Pond || previous?.type === BuildingType.Pond)
            this.paintVillage(building, false);
          if (!!building !== !!previous) {
            this.applyPlotLook();
            this.interactiveHexManager.renderAllHexes();
            this.walkers.showBuilder(!building);
          }
          if (building) {
            this.interactiveHexManager.setAuraVisibility(false);
            this.pinnedPlots = building.plots;
            const preview = this.getOrCreateBuildingPreview();
            if (preview.getPreviewBuilding()?.type !== building.type) preview.setPreviewBuilding(building);
            preview.setBuildingPlaces(
              building.plots.map((plot) => ({
                position: this.interactiveHexManager.surfacePosition(plot),
                turnY: buildingTurnY(building.facing),
              })),
            );
            this.showGhostEffect(building);
            this.renderPlotLights();
          } else {
            this.interactiveHexManager.setAuraVisibility(true);
            this.clearBuildingMode();
          }
        },
      ),
    );

    this.openPlotMark = new SelectedHexManager(this.scene, this.getTerrainSurface());
    this.storeUnsubscribes.push(
      useUIStore.subscribe(
        (state) => state.selectedBuildingHex,
        (plot) => {
          this.markOpenPlot(plot);
          this.showBuildSign();
        },
      ),
    );

    this.storeUnsubscribes.push(
      useUIStore.subscribe(
        (state) => state.detailsOpen,
        () => this.clearHoverLabel(),
      ),
    );

    // Re-render the hex grid when the loading overlay dismisses.
    // Buildings may not be in native store when the scene first sets up;
    // once showBlankOverlay becomes false, structures are synced.
    this.storeUnsubscribes.push(
      useUIStore.subscribe(
        (state) => state.showBlankOverlay,
        (showBlankOverlay) => {
          if (!showBlankOverlay) {
            this.removeCastleFromScene();
            this.updateHexceptionGrid(this.hexceptionRadius);
          }
        },
      ),
    );

    // Persist the player's interactive zoom once it settles (debounced).
    this.controls.addEventListener("change", this.handleLocalZoomControlsChange);
    this.controls.addEventListener("end", this.releaseMouseDrag);

    // Apply zoom-preference changes coming from the settings UI while this scene is active.
    this.storeUnsubscribes.push(
      useCameraZoomStore.subscribe(
        (state) => state.localDistance,
        () => this.applyLocalZoomPreferenceLive(),
      ),
    );
  }

  /** The realm view's keys: Tab cycles the player's structures (their realms from the military view), V the view, Escape backs out. */
  private registerRealmShortcuts(): void {
    this.shortcutManager = new SceneShortcutManager("hexception", this.sceneManager);

    if (this.shortcutManager.hasShortcuts()) return;

    const shouldCycleRealmsForTab = () => useUIStore.getState().leftNavigationView === LeftView.MilitaryView;
    const getRealmStructuresForTab = () =>
      this.playerStructures.filter((structure) => structure.category === StructureType.Realm);

    this.shortcutManager.registerShortcut({
      id: "cycle-structures",
      key: "Tab",
      description: words.hud.cycleStructures,
      sceneRestriction: SceneName.Hexception,
      condition: () => {
        if (shouldCycleRealmsForTab()) {
          return getRealmStructuresForTab().length > 0;
        }
        return this.playerStructures.length > 0;
      },
      action: () => {
        if (shouldCycleRealmsForTab()) {
          this.selectNextRealmStructure();
          return;
        }
        this.selectNextStructure();
      },
    });

    this.shortcutManager.registerShortcut({
      id: "toggle-view",
      key: "v",
      description: words.hud.toggleView,
      sceneRestriction: SceneName.Hexception,
      action: () => toggleMapHexView(),
    });

    this.shortcutManager.registerShortcut({
      id: "escape-handler",
      key: "Escape",
      description: words.hud.leaveLocalView,
      sceneRestriction: SceneName.Hexception,
      action: () => {
        if (this.isNavigationViewOpen()) {
          this.closeNavigationViews();
        } else {
          this.clearBuildingMode();
        }
      },
    });
  }

  public override getTerrainSurface(): TerrainSurface {
    return this.proceduralTerrain;
  }

  /**
   * Stands the camera at the realm view's own pose, its pitch at the player's zoom, at once. Setup runs out of sight
   * (behind the flight's held frame, or the fade) and the flight reveals the camera where setup left it, so the pose
   * is the same however the view is entered: from the map, or again from itself (Tab cycling to the realm shown).
   */
  private standCameraAtPreferredZoom(): void {
    this.cameraAngle = LOCAL_CAMERA_ZOOM.pitchRadians;
    this.placeCamera(this.localZoomPosition(this.resolvePreferredLocalZoomDistance()), this.controls.target.clone());
  }

  private applyLocalZoomPreferenceLive(): void {
    if (this.sceneManager.getCurrentScene() !== SceneName.Hexception) {
      return;
    }

    const preferredDistance = this.resolvePreferredLocalZoomDistance();
    const currentDistance = this.controls.object.position.distanceTo(this.controls.target);
    if (Math.abs(preferredDistance - currentDistance) < 0.1) {
      return;
    }

    this.animateCameraToLocalZoomDistance(preferredDistance);
  }

  private resolvePreferredLocalZoomDistance(): number {
    const range = { min: this.controls.minDistance, max: this.controls.maxDistance };
    return resolveStoredLocalCameraDistance(range) ?? Math.min(LOCAL_CAMERA_ZOOM.defaultDistance, range.max);
  }

  private animateCameraToLocalZoomDistance(distance: number): void {
    this.cameraAnimate(this.localZoomPosition(distance), this.controls.target.clone(), 0.6);
  }

  /** Where the camera stands to look at its target from the realm view's pitch, at this distance. */
  private localZoomPosition(distance: number): Vector3 {
    const target = this.controls.target;
    return new Vector3(
      target.x,
      target.y + Math.sin(this.cameraAngle) * distance,
      target.z + Math.cos(this.cameraAngle) * distance,
    );
  }

  private scheduleLocalZoomPersist(): void {
    this.cancelPendingLocalZoomPersist();
    this.localZoomPersistTimeout = setTimeout(() => {
      this.localZoomPersistTimeout = null;
      this.persistSettledLocalZoom();
    }, this.localZoomPersistDebounceMs);
  }

  private cancelPendingLocalZoomPersist(): void {
    if (this.localZoomPersistTimeout) {
      clearTimeout(this.localZoomPersistTimeout);
      this.localZoomPersistTimeout = null;
    }
  }

  private flushPendingLocalZoomPersist(): void {
    if (!this.localZoomPersistTimeout) {
      return;
    }

    this.cancelPendingLocalZoomPersist();
    this.persistSettledLocalZoom();
  }

  private persistSettledLocalZoom(): void {
    if (this.sceneManager.getCurrentScene() !== SceneName.Hexception) return;
    if (this.cameraOwnedByFlight || this.isCameraTransitionInProgress()) return;

    const distance = Math.round(this.controls.object.position.distanceTo(this.controls.target) * 100) / 100;
    const storedDistance = useCameraZoomStore.getState().localDistance;
    if (storedDistance !== null && Math.abs(storedDistance - distance) < 0.05) {
      return;
    }

    useCameraZoomStore.getState().setLocalDistance(distance);
  }

  private clearBuildingMode() {
    this.pinnedPlots = [];
    this.buildingPreview?.clearPreviewBuilding();
    this.showGhostEffect(null);
    this.renderPlotLights();
    this.state.setPreviewBuilding(null);
  }

  /** The resting highlights, or first, for a castle just raised, its new ring's open plots for a moment. */
  private renderRestingOrNewRing(): void {
    const radius = this.newRingRadius;
    this.newRingRadius = null;
    if (radius === null) return this.renderPlotLights();
    const center = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };
    this.lightPlots(
      this.highlights.filter((hex) => getHexDistance(center, hex) === radius),
      "free_plot",
    );
    window.clearTimeout(this.newRingTimer);
    this.newRingTimer = window.setTimeout(() => {
      this.renderPlotLights();
    }, NEW_RING_LIT_MS);
  }

  private async loadBuildingModel(path: string): Promise<{ model: Group; animations: AnimationClip[] }> {
    const gltf = await loader.loadAsync(path);
    const heraldryPath = realmViewSource(path) ?? path;
    if (isRealmModelPath(heraldryPath)) withFlagCloth(gltf);
    const model = prepareBuildingModel(gltf.scene as Group);
    if (this.destroyed) {
      disposeSceneTemplates([model]);
      throw new Error(`Realm view was destroyed while loading ${path}`);
    }
    const meshes: Mesh[] = [];
    model.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      meshes.push(child);
      if (!child.name.includes(SMALL_DETAILS_NAME) && !child.parent?.name.includes(SMALL_DETAILS_NAME)) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    if (isSettlementModelPath(heraldryPath)) {
      const appearance = new SettlementAppearance(model, meshes);
      if (!isRealmModelPath(heraldryPath)) appearance.setRelationship("enemy");
      this.settlementPresentations.set(path, {
        appearance,
        animation: new SettlementAnimation(model, meshes),
        realm: isRealmModelPath(heraldryPath),
      });
      model.userData.settlementModelPath = path;
    }
    // Its pipelines compile now, behind the held map frame, rather than on the realm's first frame. Only the loaded
    // model is compiled, never the placed buildings: their render objects are made on their own first draw.
    await this.compilePipelines(model, this.scene);
    return { model, animations: gltf.animations };
  }

  private getOrCreateBuildingPreview(): BuildingPreview {
    if (!this.buildingPreview) {
      this.buildingPreview = new BuildingPreview(
        this.scene,
        (group, building) => {
          const groupPaths = MODE_MODEL_PATHS[this.mode.id].buildingModelPaths[group] as Record<string, string>;
          const tier =
            this.mode.id === "frontier" && group === BUILDINGS_GROUPS.BUILDINGS
              ? buildingTypeTier(
                  this.game.store,
                  configManager.getActiveGameId(),
                  this.shownRealmId,
                  building as BuildingType,
                )
              : 1;
          const tierPath = tier > 1 ? frontierPaintedBuildingPath(building as BuildingType, tier) : undefined;
          const path = tierPath ?? groupPaths[building.toString()];
          if (!path) {
            return null;
          }

          return {
            cacheKey: path,
            load: async () => {
              await this.models.request(path);
              return this.models.get(path)?.model ?? null;
            },
          };
        },
        this.compilePipelines,
      );
    }

    return this.buildingPreview;
  }

  private startLocalAssets() {
    if (this.localAssetsStarted) return;
    this.localAssetsStarted = true;
    void this.proceduralTerrain.loadProps().catch((error) => {
      console.warn("[Hexception] Optional procedural terrain props failed to load", error);
    });
  }

  async setup() {
    this.isEntered = false;
    const routeTarget = resolvePlayRouteTarget(window.location);
    const routeWorldPosition = routeTarget.routeWorldPosition;
    const contractPosition = routeTarget.hexRealmPosition;

    if (routeWorldPosition == null || contractPosition == null) {
      throw new Error("The realm view's address names no realm");
    }

    this.startLocalAssets();
    const { structure, position: realmPosition } = this.selectRouteStructure(contractPosition);
    this.isEntered = true;
    this.bootstrapSceneOwnership();

    const realmKey = `${realmPosition.col},${realmPosition.row}`;
    const realmChanged = !this.isInitialized || this.lastRealmKey !== realmKey;

    if (realmChanged) this.words.clear();

    if (realmChanged) {
      const realmGeneration = this.advanceRealmGeneration();
      this.centerColRow = [realmPosition.col, realmPosition.row];
      this.shownRealmId = safeInteger(structure.entity_id);
      this.tileManager = requireActiveGameClient().views.buildingTiles(this.shownRealmId);

      // remove all previous building instances
      this.buildingInstances.forEach((instance, key) => {
        this.scene.remove(instance);
        if (this.pendingBuildingKeys.delete(key)) {
          disposeClonedBuildingMaterials(instance);
        }
      });
      this.buildingInstances.clear();

      this.wonderAuras.forEach((aura) => aura.dispose());
      this.wonderAuras.clear();

      // clear all animation mixers
      this.buildingMixers.clear();

      // Unsubscribe previous building update listener before re-registering
      this.buildingUpdateUnsubscribe?.();

      // subscribe to building updates (create and destroy)
      this.buildingUpdateUnsubscribe = this.worldUpdateListener.Buildings.onBuildingUpdate(
        safeInteger(structure.entity_id),
        (update: BuildingSystemUpdate) => this.handleBuildingUpdate(update, realmGeneration),
      );

      this.removeCastleFromScene();
      this.updateHexceptionGrid(this.hexceptionRadius);
    } else if (this.gridIsStale) {
      this.updateHexceptionGrid(this.hexceptionRadius);
    }

    const settlementCenter = LOCAL_HEX_SPACE.positionForHex({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] });
    const hearth = structureGroundLight({ structureType: structure.base.category });
    if (hearth) this.getGroundLights().set("castle", settlementCenter.x, settlementCenter.z, hearth);
    else this.getGroundLights().remove("castle");
    this.ambienceSystem?.setup(settlementCenter, this.hexceptionRadius);

    // The castle's level sets how far the camera may pull back: every plot it reaches fits on the screen.
    this.updateCastleLevel();
    this.controls.enablePan = true;
    this.controls.enableRotate = false;
    if (this.controls.enableDamping) {
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = true;
    }
    this.controls.enableZoom = true;
    this.controls.zoomToCursor = false;

    this.moveCameraToURLLocation();
    this.standCameraAtPreferredZoom();

    // Configure thunder bolts for hexception - focused storm effect
    this.getThunderBoltManager().setConfig({
      radius: 6, // Medium spread around the hex settlement
      count: 4, // Moderate number of bolts for hex view
    });

    this.isInitialized = true;
    this.lastRealmKey = realmKey;
    if (realmChanged) this.prepareLocalPresentation();
    await settledWithinVisibleTime(this.localPresentation, "The realm view's grid");
    if (!this.isEntered || this.destroyed) return;
    this.reconcileAllBuildingInstances(this.tileManager.structureType());
    this.showBuildSign();
    usePlayRouteReadinessStore.getState().markHexReady(getCurrentPlayRouteBootToken());
  }

  onSwitchOff(_nextSceneName?: SceneName) {
    this.releasePlotDrag();
    this.isEntered = false;
    this.leaveJetty?.();
    this.state.setSelectedBuildingHex(null);
    // Capture a zoom still waiting on its debounce so quick scene switches keep it.
    this.flushPendingLocalZoomPersist();

    this.clearHoverLabel();
    this.words.hide();

    // Note: Don't clean up shortcuts here - they should persist across scene switches
    // Shortcuts will be cleaned up when the scene is actually destroyed
  }

  destroy() {
    this.destroyed = true;
    this.isEntered = false;
    this.models.dispose();
    window.clearTimeout(this.newRingTimer);
    this.advanceRealmGeneration();
    this.words.dispose();

    this.controls.removeEventListener("change", this.handleLocalZoomControlsChange);
    this.controls.removeEventListener("end", this.releaseMouseDrag);
    this.cancelPendingLocalZoomPersist();

    // Clean up building update subscription
    this.buildingUpdateUnsubscribe?.();
    this.buildingUpdateUnsubscribe = null;

    // CRITICAL: Clean up all Zustand store subscriptions to prevent memory leaks
    this.storeUnsubscribes.forEach((unsubscribe) => unsubscribe());
    this.storeUnsubscribes = [];
    this.openPlotMark.dispose();

    // CRITICAL: Clean up animation mixers to prevent memory leaks
    this.buildingMixers.forEach((mixer) => {
      mixer.stopAllAction();
      mixer.uncacheRoot(mixer.getRoot());
    });
    this.buildingMixers.clear();

    // Clean up mines materials
    this.minesMaterials.forEach((material) => {
      material.dispose();
    });
    this.minesMaterials.clear();

    // Clean up building instances
    this.buildingInstances.forEach((instance, key) => {
      if (this.pendingBuildingKeys.delete(key)) {
        disposeClonedBuildingMaterials(instance);
      }
    });
    this.buildingInstances.clear();
    this.wonderAuras.forEach((aura) => aura.dispose());
    this.wonderAuras.clear();

    for (const presentation of this.settlementPresentations.values()) {
      presentation.animation.dispose();
      presentation.appearance.dispose();
    }
    this.settlementPresentations.clear();

    this.hyperstructureModel?.dispose();
    this.hyperstructureModel = undefined;

    // OPTIMIZED: Release any matrices back to the pool

    if (this.buildingPreview) {
      this.buildingPreview.dispose();
    }

    // Dispose ambience system
    this.ambienceSystem?.dispose();
    this.ambienceSystem = null;
    this.pokes.dispose();
    this.leaveJetty?.();
    this.walkers.dispose();
    this.proceduralTerrain.dispose();

    super.destroy();
  }

  protected onHexagonPress(hexCoords: HexPosition | null): void {
    const placing = hexCoords && this.pinnedPlots.some((plot) => isSamePlot(plot, hexCoords));
    this.dragFrom = placing && this.isFreePlot(hexCoords) ? hexCoords : null;
    this.controls.enablePan = this.dragFrom === null;
    this.dragging = false;
  }

  protected override endTouchNavigation(): void {
    this.releasePlotDrag();
  }

  protected onHexagonDrag(hexCoords: HexPosition): void {
    if (this.dragFrom === null) return;
    const ui = useUIStore.getState();
    const dragged = this.dragging ? ui.draggedPlots : [this.dragFrom];
    this.dragging = true;
    const next = dragPlots(dragged, hexCoords, this.isFreePlot(hexCoords));
    if (next !== ui.draggedPlots) ui.setDraggedPlots(next);
  }

  private markOpenPlot(plot: { innerCol: number; innerRow: number } | null): void {
    if (plot === null) return this.openPlotMark.resetPosition();
    const { x, z } = this.interactiveHexManager.surfacePosition({ col: plot.innerCol, row: plot.innerRow });
    this.openPlotMark.setPosition(x, z);
    this.showOnOpenBoard({ col: plot.innerCol, row: plot.innerRow });
  }

  private showOnOpenBoard(plot: HexPosition): void {
    requestFrameOrTimeout(() => {
      const area = openMapArea({ width: window.innerWidth, height: window.innerHeight });
      const standing = this.interactiveHexManager.surfacePosition(plot);
      if (this.isEntered && needsReframing([projectPointToScreen(standing, this.camera)], area))
        this.centerOnOpenMap(standing);
    });
  }

  private isFreePlot(hex: HexPosition): boolean {
    const castle = BUILDINGS_CENTER[0] === hex.col && BUILDINGS_CENTER[1] === hex.row;
    return !castle && !this.tileManager.isHexOccupied(hex);
  }

  protected async onHexagonClick(hexCoords: HexPosition | null): Promise<void> {
    useUIStore.getState().setDraggedPlots([]);
    if (hexCoords === null) {
      this.state.setSelectedBuildingHex(null);
      return;
    }

    const canConstruct = this.canConstruct();
    if (canConstruct && useUIStore.getState().previewBuilding === null) {
      if (
        this.tileManager.isHexOccupied(hexCoords) &&
        !useWorldAppearanceStore.getState().reducedMotion &&
        this.walkers.pets.poke(this.raycaster.ray)
      )
        return;
      const pet = this.walkers.pets.underPointer(this.raycaster.ray);
      if (pet !== undefined) {
        const result = pressWaitingPet(pet);
        if (!result.sent) this.walkers.pets.refused(result.plot);
        return;
      }
    }
    this.selectPlot(hexCoords, canConstruct);
  }

  private canConstruct(): boolean {
    const account = useAccountStore.getState().account;
    const holdsShownRealm = this.playerStructures.some((structure) => structure.entityId === this.shownRealmId);
    return !!account && holdsShownRealm && canIssueOrders() && actNowRefusal() === null;
  }

  private selectPlot(hexCoords: HexPosition, canConstruct: boolean): void {
    const normalizedCoords = { col: hexCoords.col, row: hexCoords.row };

    if (BUILDINGS_CENTER[0] === hexCoords.col && BUILDINGS_CENTER[1] === hexCoords.row) {
      const building = this.tileManager.getBuilding({ col: hexCoords.col, row: hexCoords.row });

      playBuildingSound(building?.category as BuildingType);

      this.state.setSelectedBuildingHex({
        structureId: this.shownRealmId,
        innerCol: hexCoords.col,
        innerRow: hexCoords.row,
      });
      this.state.setLeftNavigationView(LeftView.EntityView);
    } else if (this.tileManager.isHexOccupied(normalizedCoords)) {
      const building = this.tileManager.getBuilding({ col: hexCoords.col, row: hexCoords.row });

      const standing = this.buildingInstances.get(buildingKey(normalizedCoords));
      if (building && standing)
        this.pokes.play(
          this.scene,
          standing.position,
          building.category as BuildingType,
          useWorldAppearanceStore.getState().reducedMotion,
        );
      playBuildingSound(building?.category as BuildingType);

      this.state.setSelectedBuildingHex({
        structureId: this.shownRealmId,
        innerCol: normalizedCoords.col,
        innerRow: normalizedCoords.row,
      });
      const opensLine =
        canConstruct &&
        this.mode.ui.showBuildMenus &&
        raisedLineOf(Number(building?.category) as BuildingType) !== undefined;
      this.state.setLeftNavigationView(opensLine ? LeftView.ConstructionView : LeftView.EntityView);
    } else if (canIssueOrders()) {
      this.state.setSelectedBuildingHex({
        structureId: this.shownRealmId,
        innerCol: normalizedCoords.col,
        innerRow: normalizedCoords.row,
      });
      this.state.setLeftNavigationView(
        canConstruct && this.mode.ui.showBuildMenus ? LeftView.ConstructionView : LeftView.EntityView,
      );
    } else {
      this.state.setSelectedBuildingHex(null);
    }
  }

  protected onHexagonMouseMove(hex: { position: Vector3; hexCoords: HexPosition } | null): void {
    // Always clear the tooltip first to prevent it from persisting when other elements overlap
    useTooltipStore.getState().setTooltip(null);

    const near =
      !!hex && !useUIStore.getState().detailsOpen && this.walkers.pets.underPointer(this.raycaster.ray) !== undefined;
    this.walkers.pets.approach(near);
    if (near || hex === null || useUIStore.getState().detailsOpen) {
      this.clearHoverLabel();
      return;
    }

    const { position, hexCoords } = hex;
    const normalizedCoords = { col: hexCoords.col, row: hexCoords.row };
    const building = this.tileManager.getBuilding(normalizedCoords) as
      | { category: BuildingType; structureType?: StructureType }
      | undefined;

    if (!building || building.category === BuildingType.None) {
      this.clearHoverLabel();
      return;
    }

    const buildingName = getBuildingDisplayName(
      { ...building, ...normalizedCoords },
      this.structureStage,
      this.mode.labels.village,
      this.mode.id === "frontier",
    );
    const producedResource = getProducedResource(building.category as BuildingType);

    const production =
      producedResource &&
      new ResourceManager(this.game.store, this.shownRealmId).productionData(
        producedResource as ResourcesIds,
        getBlockTimestamp().currentDefaultTick,
      );

    if (production) {
      this.sayOverPlot(
        HOVERED_BUILDING,
        position,
        hoveredBuildingFace({
          kind: "resource",
          buildingName,
          resourceId: producedResource as ResourcesIds,
          resourceName: resourceName(producedResource as ResourcesIds, configManager.isFrontier()),
          isActive: production.isProducing,
        }),
      );
      return;
    }

    this.sayOverPlot(HOVERED_BUILDING, position, hoveredBuildingFace({ kind: "building", buildingName }));
  }

  private clearHoverLabel(): void {
    this.words.drop(HOVERED_BUILDING);
  }

  private showGhostEffect(ghost: PreviewBuilding | null): void {
    const [plot] = ghost?.plots ?? [];
    this.highlightHexManager.showNeighbours(plot, ghost?.effect);
  }

  private sayOverPlot(key: string, plot: Vector3, face: WordsFace): void {
    this.words.say(key, plot.clone().setY(plot.y + 1), face);
  }

  protected onHexagonRightClick(event: MouseEvent, hexCoords: HexPosition | null): void {
    void event;
    void hexCoords;
  }
  protected onHexagonDoubleClick(): void {}

  /** The projection knows what stands on a hex, including a Frontier realm raised on a site with no tile of its own. */
  /** The route's realm (pickLocalRealm) and where it stands today, which is where the view centres. */
  private selectRouteStructure(position: HexPosition): { structure: NativeRows["Structure"]; position: HexPosition } {
    const structure = this.readRouteStructure(position);
    if (!structure) throw new Error(`No structure is available at local route ${position.col},${position.row}`);
    const site = structureMapPosition(this.game.store, structure);
    if (!site) throw new Error("The expedition has not started");
    syncRealmVisitForStructure(this.game.store, configManager.getActiveGameId(), structure);
    useUIStore.getState().setStructureEntityId(safeInteger(structure.entity_id), {
      worldMapPosition: Position.fromContract({ x: site.x, y: site.y }),
    });
    return { structure, position: { col: site.x, row: site.y } };
  }

  private readRouteStructure(position: HexPosition): NativeRows["Structure"] | undefined {
    const gameId = configManager.getActiveGameId();
    const standing = requireActiveGameSyncRuntime()
      .requireWorldSpatialProjection()
      .getStructuresAtHex({ alt: DEFAULT_COORD_ALT, col: position.col, row: position.row })
      .find((entry) => !entry.clearedSite);
    return pickLocalRealm({
      atRoute: standing?.entityId
        ? this.game.store.get("Structure", { game_id: gameId, entity_id: standing.entityId })
        : undefined,
      selected: this.game.store.get("Structure", {
        game_id: gameId,
        entity_id: useUIStore.getState().structureEntityId,
      }),
      followsTheDay: (candidate) => isExpeditionRealm(this.game.store, candidate),
    });
  }

  private applyAmbienceAppearance(): void {
    const { fogStyle, reducedMotion } = useWorldAppearanceStore.getState();
    this.ambienceSystem?.setFogEnabled(fogStyle === "mist");
    this.ambienceSystem?.setEdgeMistEnabled(fogStyle === "mist");
    this.ambienceSystem?.setReducedMotion(reducedMotion);
    this.walkers.setReducedMotion(reducedMotion);
  }

  protected override shouldCreateGroundMesh(): boolean {
    return false;
  }

  public moveCameraToURLLocation() {
    this.moveCameraToColRow(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1], 0);
  }

  // Every structure answers its own stage: one left unanswered would keep the last board's, and its rings.
  updateCastleLevel() {
    this.structureStage = structureStage(this.tileManager, this.shownRealmId);
    this.fitCameraReach();
  }

  /**
   * The screen changed shape (a phone turned, a window resized; the renderer has set the camera's aspect): while the
   * realm is shown, its farthest zoom is fitted again, so the whole board still fits without leaving the realm. A turn
   * while the realm is still being entered is the map's to ignore; the realm fits again as it becomes the shown scene.
   */
  public followScreenShape(): void {
    if (this.sceneManager.getCurrentScene() === SceneName.Hexception) this.fitCameraReach();
  }

  /** Shown, the realm fits its farthest zoom to the screen as it is now, whatever turned while it was being entered. */
  public override activateInputSurface(): void {
    super.activateInputSurface();
    this.fitCameraReach();
  }

  /**
   * The camera's farthest zoom for the castle's reach on the screen as it is now (localCameraMaxDistance): on entry, when
   * the castle rises, and when the screen turns. A zoom still inside the new reach stays where the player left it.
   */
  private fitCameraReach(): void {
    this.controls.maxDistance = localCameraMaxDistance({
      plotRadius: buildableRadius(this.structureStage),
      aspect: this.camera.aspect,
      fovDegrees: this.camera.fov,
    });
  }

  private handleBuildingUpdate(update: BuildingSystemUpdate, realmGeneration: number): void {
    if (!this.ownsRealmGeneration(realmGeneration) || !this.shownRealmBuildingsScoped) return;
    if (!this.isEntered) {
      this.gridIsStale = true;
      return;
    }

    if (update.buildingType !== BuildingType.None) {
      playBuildingSound(update.buildingType);
    }

    reconcileBuildingUpdate({
      applyFullFallback: () => this.updateHexceptionGrid(this.hexceptionRadius),
      applyTargeted: (reconciliation) => this.applyTargetedBuildingReconciliation(reconciliation, realmGeneration),
      buildings: this.buildings,
      reportMissingIdentity: () => {
        console.warn("[Hexception] Building update lacked inner coordinates; running full grid reconciliation.");
      },
      resolveBuilding: (position) => this.resolveBuildingFromStore(position),
      update,
    });
  }

  private applyTargetedBuildingReconciliation(
    reconciliation: TargetedBuildingReconciliation<HexceptionBuilding>,
    realmGeneration: number,
  ): void {
    if (!this.ownsRealmGeneration(realmGeneration)) return;

    this.planVillage(reconciliation.buildings);

    const key = buildingKey(reconciliation.position);
    runWithFrameWorkOwner("scene:hexception:building", () => {
      const latestBuilding = this.buildings.find((building) => buildingKey(building) === key);
      this.updateBuildingHighlight(reconciliation.position, Boolean(latestBuilding));
      this.applyRealmGround();
      const action = this.reconcileBuildingInstance(
        reconciliation.position,
        latestBuilding,
        this.tileManager.structureType(),
      );
      // A live update that creates a building is the building completing; the grid build never passes here.
      if (action === "create") this.playBuildingCompleteBurst(reconciliation.position);
      this.reconcileOtherNaturePlaces(reconciliation.position);
    });
  }

  private reconcileOtherNaturePlaces(position: HexPosition): void {
    this.buildings
      .filter((building) => isNaturePlace(building.category) && !isSamePlot(building, position))
      .forEach((place) => this.reconcileBuildingInstance(place, place, this.tileManager.structureType()));
  }

  /**
   * The first local frame is empty until the grid build presents terrain and buildings, so the world frame is held
   * until then, and on until the realm's first frame has been drawn behind it: that frame builds the shaders no
   * precompile reaches (every shadow caster's shadow pass, the ground, the highlights; ~350 ms on a phone stand-in),
   * so the reveal's camera ease starts after it instead of being spent inside it. Each building model's pipelines
   * compile as it loads (loadBuildingModel); a scene-wide warm-up compile of the placed buildings left some of their
   * render objects broken on WebGPU (they drew solid black until rebuilt), which a real first frame does not.
   */
  public override whenPresentable(): Promise<void> {
    return this.presentation;
  }

  public isReadyToRender(): boolean {
    return this.localPresentationReady;
  }

  private prepareLocalPresentation(): void {
    const generation = this.activeRealmGeneration;
    this.localPresentationReady = false;
    // A realm superseded before its first frame releases whoever waited on it.
    this.onFrameRendered();
    this.localPresentation = this.gridBuilds.whenBuilt().finally(() => {
      if (this.ownsRealmGeneration(generation)) this.localPresentationReady = true;
    });
    this.presentation = this.localPresentation.then(() =>
      drawFirstTimeInSteps(this.scene, async () => this.ownsRealmGeneration(generation) && this.drawWithShadows()),
    );
  }

  private advanceRealmGeneration(): number {
    this.gridBuilds.supersede();
    this.activeRealmGeneration += 1;
    return this.activeRealmGeneration;
  }

  private ownsRealmGeneration(realmGeneration: number): boolean {
    return realmGeneration === this.activeRealmGeneration;
  }

  private resolveBuildingFromStore(position: HexPosition): HexceptionBuilding | undefined {
    const building = this.tileManager
      .existingBuildings()
      .find((candidate) => candidate.col === position.col && candidate.row === position.row);
    if (!building) return;

    return {
      ...building,
      category: building.category as BUILDINGS_CATEGORIES_TYPES,
      matrix: this.createBuildingMatrix(building),
    };
  }

  private createBuildingMatrix(standing: HexPosition & Pick<HexceptionBuilding, "facing">): Matrix4 {
    const building = new Object3D();
    const worldPosition = localHexPosition(standing);
    building.position.copy(worldPosition);
    building.scale.set(HEX_SIZE, HEX_SIZE, HEX_SIZE);
    building.rotation.y = buildingTurnY(standing.facing);
    building.updateMatrix();
    return building.matrix.clone();
  }

  private updateBuildingHighlight(position: HexPosition, occupied: boolean): void {
    const highlightIndex = this.highlights.findIndex(
      (highlight) => highlight.col === position.col && highlight.row === position.row,
    );
    if (occupied && highlightIndex >= 0) {
      this.highlights.splice(highlightIndex, 1);
    } else if (!occupied && highlightIndex < 0) {
      this.highlights.push(position);
    }
    this.interactiveHexManager.setBandBare(position, occupied);
    this.interactiveHexManager.renderAllHexes();

    this.renderPlotLights();
  }

  private renderPlotLights(): void {
    this.lightPlots(this.pinnedPlots, "picked_plot");
  }

  private lightPlots(plots: readonly HexPosition[], mark: PlotMark): void {
    this.showBuildSign();
    this.highlightHexManager.markPlots(plots, mark);
    this.interactiveHexManager.leaveToLight(plots);
  }

  private showBuildSign(): void {
    if (!this.isEntered || this.mode.id !== "frontier") return;
    const { selectedBuildingHex, previewBuilding } = useUIStore.getState();
    const available =
      !selectedBuildingHex &&
      !previewBuilding &&
      this.playerStructures.some(({ entityId }) => entityId === this.shownRealmId) &&
      canIssueOrders();
    const plot = available && nearestPlot(this.highlights);
    if (!plot) return this.words.drop(BUILD_SIGN);
    const press = () => this.selectPlot(plot, this.canConstruct());
    const at = this.interactiveHexManager.surfacePosition(plot).clone();
    at.x += builderOffset.x;
    at.z += builderOffset.z;
    const buildings = this.tileManager
      .existingBuildings()
      .map((building) => this.interactiveHexManager.surfacePosition(building));
    this.words.say(BUILD_SIGN, at, buildFace(words.build, press), BUILD_LIFT, buildings);
  }

  /**
   * The realm's grid, in three steps so that none holds a frame. Once the building models load, its cells are laid
   * out. The terrain page for them is prepared in the terrain worker. Then the page, the buildings and the buildable
   * hexes are presented, unless a newer build started or the realm was left meanwhile.
   */
  updateHexceptionGrid(radius: number) {
    if (!this.isEntered) return;
    const mainStructureType = this.tileManager.structureType();
    this.updateCastleLevel();
    this.gridBuilds.start({
      layOut: () => runWithFrameWorkOwner("scene:hexception:grid", () => this.layOutGridCells(radius)),
      loadModels: () => this.loadLaidOutModels(mainStructureType),
      preparePage: (terrainMatricesByBiome) => this.prepareShownPage(terrainMatricesByBiome),
      present: (page) =>
        runWithFrameWorkOwner("scene:hexception:grid", () => this.presentGrid(page, mainStructureType)),
      release: releaseGridMatrices,
    });
  }

  /** Each cell of the realm and its surroundings, as a matrix under its biome; the buildable hexes are registered. */
  private layOutGridCells(radius: number): Record<BiomeType | "Empty" | string, Matrix4[]> {
    this.gridIsStale = false;
    this.shownRealmBuildingsScoped = this.areShownBuildingsInScope();
    const layout = this.layOutRealm(this.shownRealmBinding(), radius);
    this.highlights = layout.highlights;
    this.shownMapHexes = layout.mapHexes;
    this.planVillage(layout.buildings);
    // The buildable set belongs to this realm and its level; a previous realm's must not linger.
    this.interactiveHexManager.clearHexes();
    this.applyPlotLook();
    for (const { position, bare } of layout.plots) {
      this.interactiveHexManager.addHex({ col: position.col, row: position.row });
      this.interactiveHexManager.setBandBare(position, bare);
    }
    return layout.matrices;
  }

  private shownRealmBinding(): RealmBinding {
    return {
      tiles: this.tileManager,
      realmId: this.shownRealmId,
      center: { col: this.centerColRow[0], row: this.centerColRow[1] },
      stage: this.structureStage,
    };
  }

  private layOutRealm(binding: RealmBinding, radius: number): RealmLayout {
    const dummy = new Object3D();
    const layout: RealmLayout = {
      matrices: emptyTerrainMatricesByBiome(),
      buildings: [],
      highlights: [],
      plots: [],
      mapHexes: new Set<string>(),
    };
    for (const { center, targetHex, isMainHex } of getLocalTerrainRegions(binding.tiles.getHexCoords(), radius)) {
      const existingBuildings = isMainHex ? this.boardBuildings(binding.tiles, binding.realmId) : [];
      this.computeHexMatrices(binding, layout, radius, dummy, center, targetHex, isMainHex, existingBuildings);
    }
    return layout;
  }

  private prepareShownPage(
    terrainMatricesByBiome: Record<BiomeType | "Empty" | string, Matrix4[]>,
  ): Promise<PreparedTerrainPage> {
    return this.preparePage(this.terrainPageRequest(terrainMatricesByBiome, this.buildings, this.shownRealmBinding()));
  }

  private preparePage(request: TerrainPageRequest): Promise<PreparedTerrainPage> {
    const ahead = this.pageAhead;
    this.pageAhead = null;
    return ahead?.key === pageAheadKey(request) ? ahead.page : this.proceduralTerrain.preparePageAsync(request);
  }

  private applyPlotLook(): void {
    const look = plotLookOn(this.localBiome(this.centerColRow[0], this.centerColRow[1]));
    this.interactiveHexManager.applyPlotLook(look, useUIStore.getState().previewBuilding !== null);
  }

  /** The terrain page request for the laid-out cells: only a cell with a building gets the packed structure pad. */
  private terrainPageRequest(
    terrainMatricesByBiome: Record<BiomeType | "Empty" | string, Matrix4[]>,
    buildings: readonly HexceptionBuilding[],
    { center: realmCenter, stage }: Pick<RealmBinding, "center" | "stage">,
  ) {
    const fallbackBiome = this.localBiomeAround(realmCenter, realmCenter.col, realmCenter.row);
    const cellsByKey = new Map<string, TerrainCellInput>();
    const worldPosition = new Vector3();
    const builtKeys = new Set(buildings.map((building) => plotKey(plotOf(building))));
    Object.entries(terrainMatricesByBiome).forEach(([biomeKey, matrices]) => {
      const biome = resolveHexceptionBiome(biomeKey, fallbackBiome);
      matrices.forEach((matrix) => {
        worldPosition.setFromMatrixPosition(matrix);
        const coordinate = LOCAL_HEX_SPACE.hexForPosition(worldPosition);
        const key = `${coordinate.col}:${coordinate.row}`;
        cellsByKey.set(key, {
          biome,
          col: coordinate.col,
          occupied: builtKeys.has(key),
          previewBiome: biome,
          row: coordinate.row,
        });
      });
    });

    return createHexceptionTerrainRequest(
      cellsByKey.values(),
      configManager.getBiomeClimateConfig() ?? NEUTRAL_BIOME_CLIMATE,
      `hexception:${realmCenter.col},${realmCenter.row}`,
      realmGroundOf(buildings, stage),
    );
  }

  private planVillage(buildings: HexceptionBuilding[]): void {
    this.buildings = buildings;
    const ground = realmGroundOf(this.buildings, this.structureStage);
    const village = createHexceptionVillage(ground);
    this.village = {
      ...village,
      realmId: this.shownRealmId,
      boardRadius: ground.boardRadius,
      paddocks: paddockModels(this.buildings, village),
    };
  }

  private applyRealmGround(): void {
    this.paintVillage(
      useUIStore.getState().previewBuilding,
      this.newRingRadius !== null && !useWorldAppearanceStore.getState().reducedMotion,
    );
    this.peopleVillage();
  }

  private paintVillage(preview: PreviewBuilding | null, animate: boolean) {
    if (!this.village) return;
    const ponds = this.buildings.filter((b) => b.category === BuildingType.Pond).map(plotOf);
    if (preview?.type === BuildingType.Pond) ponds.push(...preview.plots);
    const pastures = this.buildings.filter((b) => b.category === BuildingType.Pasture).map(plotOf);
    this.proceduralTerrain.writeVillage(
      { ...this.village, ponds: ponds.map(localHexPosition), pastures: pastures.map(localHexPosition) },
      animate,
    );
  }

  private peopleVillage(life = this.readShownVillageLife()): void {
    if (!life || !this.village || this.village.realmId !== life.realmId) return;
    if (
      life.plots.some(
        (plot) =>
          !this.buildings.some(
            (building) =>
              isSamePlot(building, plot) && building.category === plot.category && building.facing === plot.facing,
          ),
      )
    )
      return;
    this.villageLifeRead = lifeSignature(life);
    this.walkers.update(this.village, life, this.village.boardRadius, nearestPlot(this.highlights));
    if (useUIStore.getState().previewBuilding !== null) this.walkers.showBuilder(false);
  }

  private readShownVillageLife(realmId = this.shownRealmId, tiles = this.tileManager): VillageLife | undefined {
    const realm = this.game.store.get("Structure", {
      game_id: configManager.getActiveGameId(),
      entity_id: BigInt(realmId),
    });
    if (!realm) return undefined;
    return readVillageLife(this.game.store, realm, tiles.existingBuildings(), getBlockTimestamp().currentDefaultTick);
  }

  private diveToJetty(cast: import("../terrain/pond-fishing").Cast, reduced: boolean) {
    const { controls } = this;
    const saved = {
      position: this.camera.position.clone(),
      target: controls.target.clone(),
      minDistance: controls.minDistance,
      enabled: controls.enabled,
    };
    this.flushPendingLocalZoomPersist();
    const release = this.holdCamera();
    const veil = createSpireVeil();
    this.deactivateInputSurface();
    const restore = () => {
      controls.enabled = saved.enabled;
      controls.minDistance = saved.minDistance;
      if (reduced) void veil(0, 0);
      cast.dispose();
      this.cast = undefined;
      this.leaveJetty = undefined;
      release();
      if (this.isEntered && !this.cameraOwnedByFlight) this.activateInputSurface();
    };
    const claim = claimCamera(controls, () => {
      restore();
      atJetty?.leave();
    });
    this.openPlotMark.resetPosition();
    this.clearHoverLabel();
    controls.minDistance = 0.1;
    controls.enabled = false;
    const { position, target } = cast.viewFromJetty(this.camera.aspect);
    claim.move(() => {
      if (reduced) {
        this.placeCamera(position, target);
        void veil(1, 0).then(() => claim.move(() => void veil(0, 160)));
      } else this.cameraAnimate(position, target, 0.65, undefined, { ease: "power2.out" });
    });
    this.leaveJetty = () => {
      claim.move(() => this.placeCamera(saved.position, saved.target));
      claim.end();
      restore();
    };
  }

  private stepVillage(deltaTime: number): void {
    const reduced = useWorldAppearanceStore.getState().reducedMotion;
    if (atJetty && (this.cast || !this.cameraOwnedByFlight)) {
      const line = atJetty.step(performance.now());
      if (!this.cast) {
        const ponds = this.buildings.filter((b) => b.category === BuildingType.Pond).map(plotOf);
        this.cast = new atJetty.Cast(this.scene, this.getTerrainSurface(), ponds, line.pond);
        this.diveToJetty(this.cast, reduced);
      }
      if (!this.isCameraTransitionInProgress()) this.cast?.frameJetty(this.camera);
      this.cast?.step(line, reduced);
    } else this.leaveJetty?.();
    this.pokes.step(deltaTime, reduced);
    const distance = this.camera.position.distanceTo(this.controls.target);
    const pixelsPerUnit = (window.innerHeight * this.camera.projectionMatrix.elements[5]) / (2 * distance);
    this.walkers.step(deltaTime, pixelsPerUnit);
    this.sinceVillageRead += deltaTime;
    if (this.sinceVillageRead < VILLAGE_READ_SECONDS) return;
    this.sinceVillageRead = 0;
    const life = this.readShownVillageLife();
    if (life && lifeSignature(life) !== this.villageLifeRead) this.peopleVillage(life);
  }

  /** The prepared page, the buildings standing on its surface, the buildable hexes, then the realm is ready. */
  private presentGrid(page: PreparedTerrainPage, mainStructureType: StructureType | undefined): void {
    this.proceduralTerrain.present([page]);
    this.applyRealmGround();
    this.reconcileAllBuildingInstances(mainStructureType);
    this.interactiveHexManager.renderAllHexes();
    if (!this.buildingPreview?.getPreviewBuilding()) this.renderRestingOrNewRing();
  }

  private reconcileAllBuildingInstances(mainStructureType: StructureType | undefined): void {
    const nextKeys = new Set(this.buildings.map((building) => buildingKey(building)));
    const renderedKeys = new Set(this.buildingInstances.keys());
    renderedKeys.forEach((key) => {
      if (nextKeys.has(key)) return;
      const [col, row] = key.split(",").map(Number);
      this.reconcileBuildingInstance({ col, row }, undefined, mainStructureType);
    });

    this.buildings.forEach((building) => this.reconcileBuildingInstance(building, building, mainStructureType));
  }

  private reconcileBuildingInstance(
    position: HexPosition,
    building: HexceptionBuilding | undefined,
    mainStructureType: StructureType | undefined,
  ): BuildingInstanceAction {
    const key = buildingKey(position);
    if (building) {
      const matrix = building.matrix.elements;
      matrix[13] = this.proceduralTerrain.sampleHeight(matrix[12], matrix[14]);
    }
    const selection = building ? this.selectBuildingModel(building, mainStructureType) : undefined;
    // A model loads the first time a building needs it; until then the building keeps what it shows.
    const pending = selection
      ? [this.modelPath(selection), this.fortificationPath(selection)].filter(
          (path): path is string => path !== undefined && !this.models.get(path),
        )
      : [];
    if (pending.length > 0) {
      for (const path of pending) this.loadModel(path);
      return "keep";
    }
    const signature = building && selection ? this.resolveBuildingRenderSignature(building, selection) : undefined;
    const currentInstance = this.buildingInstances.get(key);
    const currentSignature = currentInstance?.userData[BUILDING_RENDER_SIGNATURE];
    const action = resolveBuildingInstanceAction(currentSignature, signature);

    if (building && selection && signature && currentInstance && isTierChange(currentSignature, signature)) {
      this.playTierSwap(currentInstance, building, selection, signature);
      return action;
    }
    if (action === "remove" || action === "replace") {
      this.removeBuilding(position.col, position.row);
    }
    if (action === "remove") presentResult(`building-gone:${key}`);
    if (building && selection && signature !== undefined && (action === "create" || action === "replace")) {
      const entrance = isJoinChange(currentSignature, signature)
        ? "stand"
        : buildingEntrance(building, this.pinnedPlots);
      this.addBuildingInstance(building, selection, signature, entrance);
    }

    if (building && currentInstance && action === "keep") {
      if (selection?.group === BUILDINGS_GROUPS.HYPERSTRUCTURE) {
        this.hyperstructureModel?.setMatrixAt(0, building.matrix);
      } else if (currentInstance.position.y !== building.matrix.elements[13]) {
        currentInstance.position.y = building.matrix.elements[13];
        markShadowCastersChanged();
      }
    }

    if (building) {
      this.reconcilePausedBuildingLabel(building);
    }
    return action;
  }

  /** Design §3.11, realm board: a building completes with a dust burst of 24 at its hex. */
  private playBuildingCompleteBurst(position: HexPosition): void {
    const world = localHexPosition(position);
    this.playBurst(new Vector3(world.x, 0.1, world.z), "building.complete", 1);
  }

  private resolveBuildingRenderSignature(building: HexceptionBuilding, selection: BuildingModelSelection): string {
    // The tier comes last, so a tier change alone reads as one (isTierChange).
    return [
      selection.group,
      selection.type,
      selection.group === BUILDINGS_GROUPS.REALMS ? (selection.tierPath ?? "base") : "base",
      building.resource ?? "none",
      building.pending ? "pending" : "ready",
      `facing${building.facing}`,
      `joins${selection.joins ?? 0}`,
      `tier${building.tier ?? 1}`,
    ].join(":");
  }

  private addBuildingInstance(
    building: HexceptionBuilding,
    selection: BuildingModelSelection,
    signature: string,
    entrance: BuildingEntrance,
  ): void {
    const key = buildingKey(building);
    if (selection.group === BUILDINGS_GROUPS.HYPERSTRUCTURE) {
      const model = (this.hyperstructureModel ??= new HyperstructureModel(1));
      model.setMatrixAt(0, building.matrix);
      model.setCount(1);
      model.setConstructionAt(0, { entityId: this.shownRealmId, progress: 100, completed: true });
      model.group.userData[BUILDING_RENDER_SIGNATURE] = signature;
      this.scene.add(model.group);
      this.buildingInstances.set(key, model.group);
      markShadowCastersChanged();
      return;
    }

    const modelPath = this.modelPath(selection);
    const buildingData = modelPath ? this.models.get(modelPath) : undefined;
    if (!modelPath || !buildingData) return;

    const instance = buildingData.model.clone();
    instance.applyMatrix4(building.matrix);
    if (selection.group === BUILDINGS_GROUPS.REALMS || selection.group === BUILDINGS_GROUPS.VILLAGE) {
      // Apply after the template and tile transforms so neither can turn the entrance away.
      instance.rotation.set(
        0,
        resolveStructureRotationY([realmViewSource(modelPath) ?? modelPath], instance.rotation.y),
        0,
      );
    }
    const fortificationPath = this.fortificationPath(selection);
    const fortification = fortificationPath ? this.models.get(fortificationPath) : undefined;
    if (fortification) {
      const walls = fortification.model.clone();
      walls.rotation.set(0, 0, 0);
      instance.add(walls);
    }
    holdPartHeadings(instance);
    if (selection.tierPath && isWonderModelPath(selection.tierPath)) {
      const aura = new RealmLivingAura(buildingData.model);
      aura.setEntityAt(0, this.shownRealmId);
      instance.add(...aura.allMeshes);
      this.wonderAuras.set(key, aura);
    }
    instance.scale.set(0.01, 0.01, 0.01);
    instance.userData[BUILDING_RENDER_SIGNATURE] = signature;
    this.applyMiningBuildingMaterial(instance, building, selection.type);

    if (building.pending) {
      applyPendingBuildingMaterials(instance);
      this.pendingBuildingKeys.add(key);
    }

    this.scene.add(instance);
    this.buildingInstances.set(key, instance);
    if (!building.pending) presentResult(`building:${key}:${building.category}`);
    this.enterBuilding(instance, entrance);
    this.startBuildingAnimations(key, instance, buildingData.animations);
  }

  private selectBuildingModel(
    building: BoardBuilding,
    mainStructureType: StructureType | undefined,
  ): BuildingModelSelection {
    return this.selectRealmBuildingModel(building, {
      realmId: this.shownRealmId,
      tiles: this.tileManager,
      stage: this.structureStage,
      mainStructureType,
      board: this.buildings,
      paddocks: this.village?.paddocks,
    });
  }

  private selectRealmBuildingModel(building: BoardBuilding, realm: RealmModelContext): BuildingModelSelection {
    const structure = this.game.store.get("Structure", {
      game_id: configManager.getActiveGameId(),
      entity_id: realm.realmId,
    });
    const aspect = structure ? realmAspect(this.game.store, structure) : null;
    const realmSkin = structure ? realmWornSkinFamily(this.game.store, structure, aspect) : undefined;
    return resolveBuildingModelSelection(building, {
      stage: realm.stage,
      mainStructureType: realm.mainStructureType,
      wonder: realm.tiles.showsWonder(realm.realmId),
      aspect,
      frontier: this.mode.id === "frontier",
      realmSkin,
      joins: realm.paddocks?.get(hexKey(building)) ?? natureJoins(building, realm.board),
    });
  }

  public override prepareWhileFlying(): void {
    const position = resolvePlayRouteTarget(window.location).hexRealmPosition;
    const realm = position == null ? undefined : this.readRouteRealm(position);
    if (!realm) return;
    this.loadRealmModels(realm);
    this.preparePageAhead(realm);
  }

  public override async prepareAhead(): Promise<void> {
    const selected = this.game.store.get("Structure", {
      game_id: configManager.getActiveGameId(),
      entity_id: useUIStore.getState().structureEntityId,
    });
    const realm = selected && this.bindRealm(selected);
    if (!realm) return;
    const ground = this.prepareGroundAhead(realm);
    this.startLocalAssets();
    this.loadRealmModels(realm);
    await ground;
  }

  private async prepareGroundAhead(realm: RealmBinding): Promise<void> {
    const request = this.pageRequestAhead(realm);
    if (!request) return;
    const ground = this.proceduralTerrain.prepareGround(request);
    this.keepPageAhead(request);
    try {
      await ground;
    } catch (error) {
      console.warn("[Hexception] The realm's ground was not ready ahead; its first picture builds it", error);
    }
  }

  private readRouteRealm(position: HexPosition): RealmBinding | undefined {
    const structure = this.readRouteStructure(position);
    return structure && this.bindRealm(structure);
  }

  private bindRealm(structure: NativeRows["Structure"]): RealmBinding | undefined {
    const site = structureMapPosition(this.game.store, structure);
    if (!site) return undefined;
    const realmId = safeInteger(structure.entity_id);
    const tiles = requireActiveGameClient().views.buildingTiles(realmId);
    return { tiles, realmId, center: { col: site.x, row: site.y }, stage: structureStage(tiles, realmId) };
  }

  private preparingPets?: Promise<void>;

  private loadRealmModels({ tiles, realmId, stage }: RealmBinding): void {
    const life = this.readShownVillageLife(realmId, tiles);
    this.preparingPets = life && this.walkers.pets.prepare(life);
    const board = this.boardBuildings(tiles, realmId);
    const paddocks = board.some((b) => b.category === BuildingType.Pasture)
      ? paddockModels(board, createHexceptionVillage(realmGroundOf(board, stage)))
      : undefined;
    const realm = { realmId, tiles, stage, mainStructureType: tiles.structureType(), board, paddocks };
    for (const building of board) {
      const selection = this.selectRealmBuildingModel(building, realm);
      for (const path of [this.modelPath(selection), this.fortificationPath(selection, stage)]) {
        if (path) this.loadModel(path);
      }
    }
  }

  private preparePageAhead(binding: RealmBinding): void {
    const request = this.pageRequestAhead(binding);
    if (request) this.keepPageAhead(request);
  }

  private pageRequestAhead(binding: RealmBinding): TerrainPageRequest | null {
    const rebuilds =
      !this.isInitialized || this.gridIsStale || this.lastRealmKey !== `${binding.center.col},${binding.center.row}`;
    if (!rebuilds) return null;
    const layout = this.layOutRealm(binding, this.hexceptionRadius);
    const request = this.terrainPageRequest(layout.matrices, layout.buildings, binding);
    releaseGridMatrices(layout.matrices);
    return request;
  }

  private keepPageAhead(request: TerrainPageRequest): void {
    const key = pageAheadKey(request);
    if (this.pageAhead?.key === key) return;
    const ahead = { key, page: this.proceduralTerrain.preparePageAsync(request) };
    this.pageAhead = ahead;
    ahead.page.catch(() => {
      if (this.pageAhead === ahead) this.pageAhead = null;
    });
  }

  /** The model file a selection draws: its tier's own, else its group's; a hyperstructure builds its own. */
  private modelPath(selection: BuildingModelSelection): string | undefined {
    if (selection.group === BUILDINGS_GROUPS.HYPERSTRUCTURE) return undefined;
    const groupPaths: Readonly<Record<string, string>> =
      MODE_MODEL_PATHS[this.mode.id].buildingModelPaths[selection.group];
    const source = selection.tierPath ?? groupPaths[selection.type];
    return source && selection.group === BUILDINGS_GROUPS.REALMS ? realmCastleKitPath(source) : source;
  }

  private fortificationPath(selection: BuildingModelSelection, stage = this.structureStage): string | undefined {
    const castle = this.modelPath(selection);
    const realm = castle ? realmViewSource(castle) : null;
    return realm ? realmWallKitPath(realm, buildableRadius(stage)) : undefined;
  }

  /** The models of the buildings the latest layout placed, loaded together; a failed one leaves its building unshown. */
  private loadLaidOutModels(mainStructureType: StructureType | undefined): Promise<unknown> {
    const paths = new Set<string>();
    for (const building of this.buildings) {
      const selection = this.selectBuildingModel(building, mainStructureType);
      for (const path of [this.modelPath(selection), this.fortificationPath(selection)]) if (path) paths.add(path);
    }
    return Promise.allSettled([this.preparingPets, ...[...paths].map((path) => this.models.request(path))]);
  }

  /** Loads one model once, then lets every building waiting on it draw it. */
  private loadModel(path: string): void {
    void this.models.request(path).catch((error) => {
      if (!this.destroyed) console.warn(`[Hexception] Failed to load building model ${path}`, error);
    });
  }

  /**
   * Design §3.11, an upgrade: the old model squashes down, the new tier's model takes its place and springs up past its
   * size before it settles.
   */
  private playTierSwap(
    current: Group,
    building: HexceptionBuilding,
    selection: BuildingModelSelection,
    signature: string,
  ): void {
    // The swap is under way: a reconcile before it lands must not start another.
    current.userData[BUILDING_RENDER_SIGNATURE] = signature;
    gsap.to(current.scale, {
      x: current.scale.x * 1.08,
      y: current.scale.y * 0.7,
      z: current.scale.z * 1.08,
      duration: 0.12,
      ease: "power2.in",
      onComplete: () => {
        this.removeBuilding(building.col, building.row);
        this.addBuildingInstance(building, selection, signature, "overshoot");
      },
    });
  }

  /**
   * A building grows onto its plot, or springs back after a tier swap. Its shadow is drawn once it stands at full
   * size: the sun's shadow map is drawn only when asked, and one drawn mid-growth would keep a building's shadow tiny.
   */
  private enterBuilding(instance: Group, entrance: BuildingEntrance): void {
    const standing = () => markShadowCastersChanged();
    if (entrance === "stand") {
      instance.scale.set(1, 1, 1);
      standing();
      return;
    }
    if (entrance === "overshoot") {
      instance.scale.set(0.8, 0.8, 0.8);
      gsap.to(instance.scale, { x: 1, y: 1, z: 1, duration: 0.35, ease: "back.out(3)", onComplete: standing });
      return;
    }
    gsap.to(instance.scale, { x: 1, y: 1, z: 1, duration: 0.5, ease: "power2.out", onComplete: standing });
  }

  private applyMiningBuildingMaterial(
    instance: Group,
    building: HexceptionBuilding,
    buildingType: BUILDINGS_CATEGORIES_TYPES,
  ): void {
    const resource = building.resource;
    if (resource === undefined) return;

    if (buildingType === ResourceMiningTypes.Forge) {
      instance.traverse((child) => {
        if (child.name === "Grassland003_1" && child instanceof Mesh) {
          child.material = this.getOrCreateMineMaterial(resource);
        }
      });
    }
    if (buildingType === ResourceMiningTypes.Mine) {
      instance.traverse((child) => {
        if (child instanceof Mesh && !Array.isArray(child.material) && child.material.name === "crystal") {
          child.material = this.getOrCreateMineMaterial(resource);
        }
      });
    }
  }

  private getOrCreateMineMaterial(resource: ResourcesIds): MeshStandardMaterial {
    let material = this.minesMaterials.get(resource);
    if (!material) {
      material = new MeshStandardMaterial(MinesMaterialsParams[resource]);
      this.minesMaterials.set(resource, material);
    }
    return material;
  }

  private startBuildingAnimations(key: string, instance: Group, animations: AnimationClip[]): void {
    if (animations.length === 0) return;

    const mixer = new AnimationMixer(instance);
    animations.forEach((clip) => mixer.clipAction(clip).play());
    this.buildingMixers.set(key, mixer);
  }

  private reconcilePausedBuildingLabel(building: HexceptionBuilding): void {
    if (!building.paused) return this.words.drop(pausedKey(building));
    if (this.words.has(pausedKey(building))) return;
    this.sayOverPlot(pausedKey(building), new Vector3().setFromMatrixPosition(building.matrix), pausedFace);
  }

  removeCastleFromScene() {
    this.removeBuilding(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]);
  }

  private computeHexMatrices(
    binding: RealmBinding,
    layout: RealmLayout,
    radius: number,
    dummy: Object3D,
    center: number[],
    targetHex: HexPosition,
    isMainHex: boolean,
    existingBuildings: any[],
  ): void {
    const terrainMatricesByBiome = layout.matrices;
    const mapHex = resolveLocalHexOnMap(binding.tiles.getHexCoords(), targetHex, binding.center);
    layout.mapHexes.add(`${mapHex.col},${mapHex.row}`);
    const biome = this.localBiomeAround(binding.center, mapHex.col, mapHex.row);
    const biomeVariant = biome;
    const buildableAreaBiome = "Empty";
    const isFlat = biome === "Ocean" || biome === "DeepOcean" || isMainHex;

    let positions = generateHexPositions(
      { col: center[0] + BUILDINGS_CENTER[0], row: center[1] + BUILDINGS_CENTER[1] },
      radius,
    );

    if (isMainHex) {
      const buildablePositions = generateHexPositions(
        { col: center[0] + BUILDINGS_CENTER[0], row: center[1] + BUILDINGS_CENTER[1] },
        buildableRadius(binding.stage),
      );

      positions = positions.filter(
        (position) =>
          !buildablePositions.some(
            (buildablePosition) => buildablePosition.col === position.col && buildablePosition.row === position.row,
          ),
      );

      buildablePositions.forEach((position) => {
        dummy.position.x = position.x;
        dummy.position.z = position.z;
        dummy.position.y = isMainHex || isFlat || position.isBorder ? 0.05 : 0.05 + position.y / 2;
        dummy.scale.set(HEX_SIZE, HEX_SIZE, HEX_SIZE);
        dummy.updateMatrix();

        const building = existingBuildings.find((value) => value.col === position.col && value.row === position.row);
        layout.plots.push({ position, bare: Boolean(building) });

        if (building) {
          layout.buildings.push({ ...building, matrix: this.createBuildingMatrix({ ...building, ...position }) });
        } else {
          layout.highlights.push(LOCAL_HEX_SPACE.hexForPosition(dummy.position));
        }

        const tempMatrix = MatrixPool.getInstance().getMatrix();
        tempMatrix.copy(dummy.matrix);
        terrainMatricesByBiome[buildableAreaBiome].push(tempMatrix);
      });
    }

    positions.forEach((position) => {
      dummy.position.x = position.x;
      dummy.position.z = position.z;
      dummy.position.y = isMainHex || isFlat || position.isBorder || IS_FLAT_MODE ? 0.05 : 0.05 + position.y / 2;
      dummy.scale.set(HEX_SIZE, HEX_SIZE, HEX_SIZE);
      const rotationSeed = this.hashCoordinates(position.col, position.row);
      const rotationIndex = Math.floor(rotationSeed * 6);
      const randomRotation = (rotationIndex * Math.PI) / 3;
      if (!IS_FLAT_MODE) {
        dummy.rotation.y = randomRotation;
      } else {
        dummy.rotation.y = 0;
      }
      dummy.updateMatrix();
      // OPTIMIZED: Use matrix pool instead of clone()
      const tempMatrix = MatrixPool.getInstance().getMatrix();
      tempMatrix.copy(dummy.matrix);
      terrainMatricesByBiome[biomeVariant].push(tempMatrix);
    });
  }

  private centerBuildingCategory(structureType: StructureType, realmId: ID): BuildingType {
    if (structureType !== StructureType.Mine) return structureTypeToBuildingType[structureType];
    const game_id = configManager.getActiveGameId();
    const structure = this.game.store.require("Structure", { game_id, entity_id: realmId });
    return this.game.store.require("MineKindConfig", { game_id, kind: structure.metadata.mine_kind }).building_category;
  }

  private boardBuildings(tiles: BuildingTiles, realmId: ID): any[] {
    const existingBuildings: any[] = tiles.existingBuildings();
    const structureType = tiles.structureType();
    if (structureType && structureType !== StructureType.Realm && structureType !== StructureType.Village) {
      existingBuildings.push({
        col: BUILDINGS_CENTER[0],
        row: BUILDINGS_CENTER[1],
        structureType,
        category: BuildingType[this.centerBuildingCategory(structureType, realmId)],
        resource: undefined,
        paused: false,
        facing: 0,
      });
    }
    return existingBuildings;
  }

  /**
   * The ground of the local-view hex that shows this map hex: the tile's stored biome, or the realm's own where a
   * neighbour is not revealed yet. A view opened before the realm's tile row arrives shows grassland until it is rebuilt.
   */
  private localBiome(col: number, row: number): BiomeType {
    return this.localBiomeAround({ col: this.centerColRow[0], row: this.centerColRow[1] }, col, row);
  }

  private localBiomeAround(realmCenter: HexPosition, col: number, row: number): BiomeType {
    const stored = (hexCol: number, hexRow: number) => storedBiomeAt(this.game.store, false, hexCol, hexRow);
    return stored(col, row) ?? stored(realmCenter.col, realmCenter.row) ?? BiomeType.Grassland;
  }

  /**
   * The one place the scene follows its structure's facts: a hyperstructure's construction, the castle's level (a raised
   * castle opens a ring of plots, lit once the grid has them) and the ground the view shows. Whatever the grid draws
   * redraws now while the view is open, and on the next entry otherwise.
   */
  private answerFactChanges(changes: readonly NativeFactChange[]): void {
    const gameId = configManager.getActiveGameId();
    const realmId = BigInt(this.shownRealmId);
    if (changes.some((change) => changesVillageLife(change, gameId, realmId)))
      this.sinceVillageRead = VILLAGE_READ_SECONDS;
    const level = changes.map((change) => this.changedCastleLevel(change)).find((value) => value !== undefined);
    const castleChanged = level !== undefined || changes.some((change) => this.changesShownRealmSkin(change));
    if (level !== undefined) {
      if (level > this.structureStage) this.newRingRadius = buildableRadius(level);
      this.removeCastleFromScene();
    }
    const buildingsScoped = this.areShownBuildingsInScope();
    const buildingsEnteredScope = buildingsScoped && !this.shownRealmBuildingsScoped;
    this.shownRealmBuildingsScoped = buildingsScoped;
    if (castleChanged || buildingsEnteredScope || changes.some((change) => this.changesShownGround(change)))
      this.redrawStaleGrid();
  }

  private areShownBuildingsInScope(): boolean {
    return Boolean(
      this.game.store.absenceKnown("Building", {
        game_id: configManager.getActiveGameId(),
        structure_id: this.shownRealmId,
      }).known,
    );
  }

  private changesShownRealmSkin(change: NativeFactChange): boolean {
    const gameId = configManager.getActiveGameId();
    if (change.model === "RealmSkin") {
      if (change.previous?.family === change.current?.family) return false;
      const row = change.current ?? change.previous;
      return row?.game_id === gameId && row.entity_id === BigInt(this.shownRealmId);
    }
    if (change.model === "HomeAspect") {
      if (change.previous?.aspect === change.current?.aspect) return false;
      const row = change.current ?? change.previous;
      return row?.game_id === gameId && row.home === BigInt(this.shownRealmId);
    }
    if (change.model === "AccountSkin") {
      if (change.previous?.held === change.current?.held) return false;
      const row = change.current ?? change.previous;
      const shown = this.game.store.get("Structure", { game_id: gameId, entity_id: BigInt(this.shownRealmId) });
      return row !== undefined && shown?.owner === row.account;
    }
    return false;
  }

  /** The shown structure's new level, when the change is one to its level. */
  private changedCastleLevel(change: NativeFactChange): number | undefined {
    if (change.model !== "Structure" || !change.current) return undefined;
    const { current, previous } = change;
    const shown =
      current.game_id === configManager.getActiveGameId() && current.entity_id === BigInt(this.shownRealmId);
    return shown && previous?.base.level !== current.base.level ? current.base.level : undefined;
  }

  /** A tile under the local view was revealed or rewritten: its neighbour explored, or its row arriving after the view. */
  private changesShownGround(change: NativeFactChange): boolean {
    if (change.model !== "TileOpt") return false;
    const tile = change.current ?? change.previous;
    return (
      tile !== undefined &&
      !tile.alt &&
      tile.game_id === configManager.getActiveGameId() &&
      change.current?.data !== change.previous?.data &&
      this.shownMapHexes.has(`${tile.col},${tile.row}`)
    );
  }

  /** The grid redraws now while the view is open, and on the next entry otherwise. */
  private redrawStaleGrid(): void {
    this.gridIsStale = true;
    this.updateHexceptionGrid(this.hexceptionRadius);
  }

  removeBuilding(innerCol: number, innerRow: number) {
    const key = `${innerCol},${innerRow}`;
    this.words.drop(pausedKey({ col: innerCol, row: innerRow }));
    const instance = this.buildingInstances.get(key);
    if (instance) {
      this.scene.remove(instance);
      if (this.pendingBuildingKeys.delete(key)) {
        disposeClonedBuildingMaterials(instance);
      }
      this.buildingInstances.delete(key);
      markShadowCastersChanged();
    }

    this.wonderAuras.get(key)?.dispose();
    this.wonderAuras.delete(key);

    // Properly dispose of mixers before removing
    const mixer = this.buildingMixers.get(key);
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(mixer.getRoot());
      this.buildingMixers.delete(key);
    }
  }

  private selectNextStructure() {
    this.structureIndex = utilSelectNextStructure(this.playerStructures, this.structureIndex, "hex");
    if (this.playerStructures.length > 0) {
      const structure = this.playerStructures[this.structureIndex];
      // Set the structure entity ID in the UI store
      this.state.setStructureEntityId(structure.entityId);
    }
  }

  private selectNextRealmStructure() {
    const realmStructures = this.playerStructures.filter((structure) => structure.category === StructureType.Realm);
    if (realmStructures.length === 0) {
      return;
    }

    const currentId = this.state.structureEntityId;
    const currentIndex = realmStructures.findIndex((structure) => structure.entityId === currentId);
    const nextIndex = (currentIndex + 1) % realmStructures.length;
    const structure = realmStructures[nextIndex];

    const fullIndex = this.playerStructures.findIndex((candidate) => candidate.entityId === structure.entityId);
    if (fullIndex >= 0) {
      this.structureIndex = fullIndex;
    }

    navigateToStructure(Position.fromContract(structure.position), "hex");
    this.state.setStructureEntityId(structure.entityId);
  }

  public updatePlayerStructures(structures: Structure[]) {
    this.playerStructures = structures;
    this.showBuildSign();
    if (this.structureIndex >= structures.length) {
      this.structureIndex = 0;
    }
  }

  private drawPlantsSeen(): void {
    const isNewView = this.proceduralTerrain.drawPropsSeenFrom(this.camera, this.mainDirectionalLight) !== null;
    if (isNewView) markShadowCastersChanged();
  }

  private updateSettlementPresentations(deltaTime: number): void {
    if (!this.isEntered) return;
    const structure = this.game.store.get("Structure", {
      game_id: configManager.getActiveGameId(),
      entity_id: this.shownRealmId,
    });
    const activePaths = new Set(
      Array.from(this.buildingInstances.values()).flatMap((model) => [
        model.userData.settlementModelPath,
        ...model.children.map((child) => child.userData.settlementModelPath),
      ]),
    );
    const wind = this.getWeatherAtmosphereState() ?? { windX: 0, windZ: 0 };
    for (const [path, presentation] of this.settlementPresentations) {
      if (!activePaths.has(path)) continue;
      if (presentation.realm) {
        const orderId = structure?.metadata.order;
        const aspect = structure ? realmAspect(this.game.store, structure) : null;
        const orderKey = `${orderId ?? "none"}:${aspect ?? "none"}`;
        if (orderKey !== presentation.orderKey) {
          presentation.orderKey = orderKey;
          void presentation.appearance.setOrder(orderId, aspect).catch((error) => {
            console.error("[Hexception] Unable to prepare realm heraldry", error);
          });
        }
      } else {
        const relationship = resolveSettlementRelationship(!!structure && isAddressEqualToAccount(structure.owner));
        if (relationship !== presentation.relationship) {
          presentation.appearance.setRelationship(relationship);
          presentation.relationship = relationship;
        }
      }
      presentation.animation.update(deltaTime, wind);
    }
  }

  override getGroundLights() {
    return this.proceduralTerrain.groundLights;
  }

  update(deltaTime: number) {
    this.drawPlantsSeen();
    super.update(deltaTime);
    this.getGroundLights().setStrength(groundLightStrength(true, this.worldAtmosphereController.shownProgress));
    this.words.follow(
      this.camera,
      this.localZoomPersistTimeout !== null || this.cameraOwnedByFlight || this.isCameraTransitionInProgress(),
    );
    if (this.animationsPaused) return;
    this.buildingPreview?.step(deltaTime, useWorldAppearanceStore.getState().reducedMotion);
    this.stepVillage(deltaTime);
    this.openPlotMark.update(deltaTime);
    this.updateSettlementPresentations(deltaTime);
    this.buildingMixers.forEach((mixer) => {
      mixer.update(deltaTime);
    });
    if (this.hyperstructureModel?.group.parent) this.hyperstructureModel.updateAnimations(deltaTime);

    // Update ambience system with time progress and delta
    const cycleProgress = this.state.cycleProgress || 0;
    this.ambienceSystem?.setTimeProgress(cycleProgress);
    this.ambienceSystem?.update(deltaTime);
  }
}

function resolveHexceptionBiome(biomeKey: string, fallback: BiomeType): BiomeType {
  if (biomeKey === "Empty" || biomeKey === BiomeType.None) return fallback;
  const normalized = biomeKey.endsWith("Alt") ? biomeKey.slice(0, -3) : biomeKey;
  return Object.values(BiomeType).includes(normalized as BiomeType) ? (normalized as BiomeType) : fallback;
}

const plotOf = ({ col, row }: HexPosition): HexPosition => ({ col, row });

const lifeSignature = (life: VillageLife): string =>
  JSON.stringify(life, (_key, value) => (typeof value === "bigint" ? value.toString() : value));

const plotKey = ({ col, row }: HexPosition) => `${col}:${row}`;

function realmGroundOf(
  buildings: readonly HexceptionBuilding[],
  stage: RealmLevels | StructureProgress,
): RealmVillageInput {
  const castle = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };
  const raised = buildings.filter(({ category }) => !isNaturePlace(category));
  return {
    castle,
    boardRadius: buildableRadius(stage),
    paving: Math.min(3, Math.max(0, Number(stage))),
    built: raised
      .map((building) => ({ ...plotOf(building), facing: building.facing }))
      .filter((plot) => plot.col !== castle.col || plot.row !== castle.row),
    paved: raised.filter((building) => !isFarm(building)).map(plotOf),
    wild: buildings
      .filter(({ category }) => isNaturePlace(category))
      .map((b) => ({ ...plotOf(b), category: b.category })),
  };
}

function isFarm(building: HexceptionBuilding): boolean {
  return tieredBuildingFamily(building.category as BuildingType) === "farm";
}
