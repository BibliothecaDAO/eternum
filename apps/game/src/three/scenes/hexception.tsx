import {
  getBuildingDisplayName,
  resolveBuildingModelSelection,
  type BoardBuilding,
  type BuildingModelSelection,
} from "./hexception-building-model";
import { markShadowCastersChanged } from "@/three/shadow-refresh-policy";
import { presentResult } from "@/three/presented-results";
import { holdPartHeadings } from "../structures/held-heading";
import { frontierPaintedBuildingPath, tieredBuildingFamily } from "../structures/frontier-painted-buildings";
import { buildingTypeTier, realmAspect, realmWornSkinFamily } from "@bibliothecadao/eternum";
import { isWonderModelPath } from "../structures/realm-design";
import { RealmLivingAura } from "../structures/realm-living-aura";
import { realmCastleKitPath, realmViewSource, realmWallKitPath } from "../structures/realm-view-kit";
import { HexceptionModels, buildingTurnY, disposeBuildingModel, prepareBuildingModel } from "./hexception-models";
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
import { projectHexToScreen } from "@/three/utils/project-hex-to-screen";
import { PlotConstructionPicker } from "@/ui/features/settlement/construction/plot-construction-picker";
import {
  createHexceptionTerrainRequest,
  getLocalHexDisk,
  getLocalTerrainRegions,
  LOCAL_REGION_RADIUS,
  resolveLocalHexOnMap,
} from "./hexception-terrain";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { AudioManager } from "@/audio/core/AudioManager";
import { useTooltipStore } from "@/hooks/store/use-tooltip-store";
import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { getCurrentPlayRouteBootToken, usePlayRouteReadinessStore } from "@/game-entry/play-route-readiness-store";
import { actNowRefusal, canIssueOrders, refusedBeforePlay } from "@/utils/can-issue-orders";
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
import { plotLookOn } from "@/three/managers/worldmap-interaction-palette";
import { SceneManager } from "@/three/scene-manager";
import { HexagonScene } from "@/three/scenes/hexagon-scene";
import { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import type { TerrainSurface } from "@/three/terrain/terrain-surface";
import type { PreparedTerrainPage, TerrainCellInput, TerrainPageRequest } from "@/three/terrain/terrain-types";
import {
  type BuildingInstanceAction,
  buildingEntrance,
  buildingKey,
  reconcileBuildingUpdate,
  isTierChange,
  resolveBuildingInstanceAction,
  type TargetedBuildingReconciliation,
} from "@/three/scenes/hexception-building-reconciliation";
import { playBuildingSound } from "@/three/sound/utils";
import { MatrixPool } from "@/three/utils/matrix-pool";
import {
  navigateToStructure,
  toggleMapHexView,
  selectNextStructure as utilSelectNextStructure,
} from "@/three/utils/navigation";
import { SceneShortcutManager } from "@/three/utils/shortcuts";
import { runWithFrameWorkOwner } from "@/three/frame-work-owner";
import { createPausedLabel, gltfLoader } from "@/three/utils/utils";
import type { IdleFrames } from "./idle-frames";
import { LeftView } from "@/types";
import {
  buildableRadius,
  BuildingSystemUpdate,
  NEUTRAL_BIOME_CLIMATE,
  StructureProgress,
  getBlockTimestamp,
  isExpeditionRealm,
  Position,
  resolveUseSimpleCost,
  structureMapPosition,
} from "@bibliothecadao/eternum";

import { HexceptionAmbienceSystem } from "@/three/systems/hexception-ambience-system";
import { pickLocalRealm } from "./local-realm";
import { IS_FLAT_MODE } from "@/ui/config";
import { UNDEFINED_STRUCTURE_ENTITY_ID } from "@/ui/constants";

import { openProduction } from "@/ui/features/settlement/production/open-production";
import { resolveConstructionBuildability } from "@bibliothecadao/eternum/automation";
import { requireActiveGameClient, syncRealmVisitForStructure } from "@/sync/active-game-client";
import { sendBuilding } from "@/ui/features/settlement/construction/send-building";
import { playerStructuresView, readFactView, watchFactView } from "@/sync/fact-views";
import {
  safeInteger,
  type GameClientSetup as SetupResult,
  type NativeFactChange,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import {
  ActionType,
  type BuildingTiles,
  ResourceManager,
  configManager,
  getRealmInfo,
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
import { firstBuildPlot } from "./hexception-first-build-plot";
import { toast } from "@/ui/features/event-feed/notify";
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
  Scene,
  Vector2,
  Vector3,
} from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { MapControls } from "three/addons/controls/MapControls.js";
import { SceneName } from "../types";
import { localCameraMaxDistance } from "./local-camera-reach";
import { LOCAL_HEX_SPACE, type HexSpace } from "../utils/utils";
import { localHexPosition } from "./hexception-layout";
import { HexHoverLabel } from "../utils/labels/hex-hover-label";
import { getPlayerDisplayName } from "@/services/identity/player-profiles";

const loader = gltfLoader;

const drawnParts = (object: Object3D): Object3D[] => {
  const parts: Object3D[] = [];
  object.traverse((child) => {
    if ("geometry" in child) parts.push(child);
  });
  return parts;
};
const BUILDING_RENDER_SIGNATURE = "eternumBuildingRenderSignature";
/** How long a castle upgrade's new ring stays lit before the board rests. */
const NEW_RING_LIT_MS = 2_400;

interface HexceptionBuilding {
  category: BUILDINGS_CATEGORIES_TYPES;
  col: number;
  matrix: Matrix4;
  paused: boolean;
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
}

const structureStage = (tiles: BuildingTiles, realmId: ID): RealmLevels | StructureProgress =>
  tiles.structureType() === StructureType.Hyperstructure ? StructureProgress.STAGE_3 : tiles.getRealmLevel(realmId);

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

/** A plot lit for a building: where it may stand, the new ring's plots, or the one lit for the first build. */
const plotHighlight = (hex: HexPosition) => ({
  hex: { col: hex.col, row: hex.row },
  actionType: ActionType.Build,
  kind: "destination" as const,
  isEndpoint: true,
  isSharedRoute: false,
  pathDepth: 1,
});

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
  /** The plot a build sheet chose: its ghost stands there instead of following the pointer, and a tap selects. */
  private pinnedPlot: HexPosition | null = null;
  /** The radius of the ring a castle upgrade just opened, until the grid lights it. */
  private newRingRadius: number | null = null;
  private newRingTimer: number | undefined;
  /** The entered structure's building slots; setup() binds it before the scene is entered. */
  private tileManager!: BuildingTiles;
  /**
   * The realm the board draws, whose slots tileManager reads: a hover, a tap, a placement and each model, its stage and
   * tier name it, so what a card reads of a plot is what its hover read and what the board shows, whichever realm the
   * session holds since. None until the first setup draws one.
   */
  private shownRealmId: ID = UNDEFINED_STRUCTURE_ENTITY_ID;
  private labels: {
    col: number;
    row: number;
    label: CSS2DObject;
  }[] = [];
  private hoverLabelManager: HexHoverLabel;
  private structureStage: RealmLevels | StructureProgress = RealmLevels.Settlement;
  private minesMaterials: Map<number, MeshStandardMaterial> = new Map();
  private structureIndex: number = 0;
  private playerStructures: Structure[] = [];
  private mode: GameModeConfig;
  private ambienceSystem: HexceptionAmbienceSystem | null = null;
  private readonly proceduralTerrain: ProceduralTerrain;
  private buildingUpdateUnsubscribe: (() => void) | null = null;
  private isInitialized = false;
  private localAssets: Promise<void> | null = null;
  private idleCompiles: IdleFrames | null = null;
  private lastRealmKey?: string;
  private activeRealmGeneration = 0;
  private readonly gridBuilds = new RealmGridBuilds();
  private localPresentation: Promise<void> = Promise.resolve();
  private localPresentationReady = true;
  // Presentable once the realm's first frame has been drawn behind the held map frame (see whenPresentable).
  private presentation: Promise<void> = Promise.resolve();
  private resolveFirstFrame: (() => void) | undefined;
  // Store Zustand unsubscribe functions to clean up on destroy
  private storeUnsubscribes: (() => void)[] = [];
  // True from setup until switch-off. Store subscriptions fire in every scene, so a grid rebuild (and the
  // hex-ready mark it ends with) only counts while this scene is the one being entered or shown.
  private isEntered = false;
  // The map hexes the local view's ground shows, and whether the grid is behind its facts: one of those tiles, or the
  // castle's level, changed since it was drawn.
  private shownMapHexes = new Set<string>();
  private pageAhead: { request: string; page: Promise<PreparedTerrainPage> } | null = null;
  private gridIsStale = false;
  private shownRealmBuildingsScoped = true;
  private readonly localZoomPersistDebounceMs = 500;
  private localZoomPersistTimeout: ReturnType<typeof setTimeout> | null = null;
  private readonly handleLocalZoomControlsChange = () => {
    if (this.sceneManager.getCurrentScene() !== SceneName.Hexception) return;
    // A wheel zooms through the controls alone: the fog and far plane follow it here, as a pinch's do.
    this.syncDistanceVisuals();
    // Programmatic camera transitions (scene entry, camera-view resets) must
    // not overwrite the player's chosen zoom; only interactive zooms persist.
    if (this.isCameraTransitionInProgress()) return;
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
      compilePipelines: Object.assign((object: Object3D, scene: Scene) => this.compileRealmObject(object, scene), {
        blocksFrames: () => this.compilePipelines.blocksFrames?.() ?? false,
      }),
      scene: this.scene,
    });
    this.scene.add(this.proceduralTerrain.object3d);
    this.mode = getGameModeConfig();
    this.hoverLabelManager = new HexHoverLabel(this.scene);

    this.ambienceSystem = new HexceptionAmbienceSystem(this.scene);
    this.applyAmbienceAppearance();
    this.storeUnsubscribes.push(useWorldAppearanceStore.subscribe(() => this.applyAmbienceAppearance()));
    this.storeUnsubscribes.push(this.game.store.subscribe((changes) => this.answerFactChanges(changes)));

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
        (building) => {
          if (building) {
            this.interactiveHexManager.setAuraVisibility(false);
            this.pinnedPlot = building.plot ?? null;
            const preview = this.getOrCreateBuildingPreview();
            preview.setPreviewBuilding(building as any);
            if (this.pinnedPlot)
              preview.setBuildingPosition(
                this.interactiveHexManager.surfacePosition(this.pinnedPlot),
                buildingTurnY(this.pinnedPlot),
              );
            this.renderBuildingPlacementHighlights();
          } else {
            this.interactiveHexManager.setAuraVisibility(true);
            this.clearBuildingMode();
          }
        },
      ),
    );

    this.storeUnsubscribes.push(
      useUIStore.subscribe(
        (state) => state.useSimpleCost,
        (useSimpleCost) => {
          this.state.useSimpleCost = useSimpleCost;
        },
      ),
    );

    this.storeUnsubscribes.push(
      useUIStore.subscribe(
        (state) => state.firstBuild,
        () => {
          if (!this.buildingPreview?.getPreviewBuilding()) this.renderRestingHighlights();
        },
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
      description: "Cycle through structures",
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
      description: "Toggle between world and local view",
      sceneRestriction: SceneName.Hexception,
      action: () => toggleMapHexView(),
    });

    this.shortcutManager.registerShortcut({
      id: "escape-handler",
      key: "Escape",
      description: "Return to world view from local view",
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
    if (this.isCameraTransitionInProgress()) return;

    const distance = Math.round(this.controls.object.position.distanceTo(this.controls.target) * 100) / 100;
    const storedDistance = useCameraZoomStore.getState().localDistance;
    if (storedDistance !== null && Math.abs(storedDistance - distance) < 0.05) {
      return;
    }

    useCameraZoomStore.getState().setLocalDistance(distance);
  }

  private clearBuildingMode() {
    this.pinnedPlot = null;
    this.buildingPreview?.clearPreviewBuilding();
    this.renderRestingHighlights();
    this.state.setPreviewBuilding(null);
  }

  /** The resting highlights, or first, for a castle just raised, its new ring's open plots for a moment. */
  private renderRestingOrNewRing(): void {
    const radius = this.newRingRadius;
    this.newRingRadius = null;
    if (radius === null) return this.renderRestingHighlights();
    this.highlightHexManager.setTeachHex(null);
    const center = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };
    this.highlightHexManager.highlightHexes(
      this.highlights.filter((hex) => getHexDistance(center, hex) === radius).map(plotHighlight),
    );
    window.clearTimeout(this.newRingTimer);
    this.newRingTimer = window.setTimeout(() => {
      if (!this.buildingPreview?.getPreviewBuilding()) this.renderRestingHighlights();
    }, NEW_RING_LIT_MS);
  }

  /** At rest the board lights one plot, for the realm's first build; else none. */
  private renderRestingHighlights(): void {
    const plot = useUIStore.getState().firstBuild === null ? null : firstBuildPlot(this.highlights);
    this.highlightHexManager.highlightHexes([]);
    this.highlightHexManager.setTeachHex(plot);
  }

  private async loadBuildingModel(path: string): Promise<{ model: Group; animations: AnimationClip[] }> {
    const gltf = await loader.loadAsync(path);
    const heraldryPath = realmViewSource(path) ?? path;
    if (isRealmModelPath(heraldryPath)) withFlagCloth(gltf);
    const model = prepareBuildingModel(gltf.scene as Group);
    if (this.destroyed) {
      disposeBuildingModel(model);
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
    await this.compileRealmObject(model, this.scene);
    return { model, animations: gltf.animations };
  }

  private async compileRealmObject(object: Object3D, targetScene: Scene): Promise<void> {
    const idle = this.idleCompiles;
    if (!idle || this.isEntered) return this.compilePipelines(object, targetScene);
    for (const part of drawnParts(object)) {
      if (!this.isEntered) await idle.whenIdle();
      if (this.isEntered) return this.compilePipelines(object, targetScene);
      await this.compilePipelines(part, targetScene);
    }
  }

  private getOrCreateBuildingPreview(): BuildingPreview {
    if (!this.buildingPreview) {
      this.buildingPreview = new BuildingPreview(
        this.scene,
        (group, building) => {
          const groupPaths = this.mode.assets.buildingModelPaths[group] as Record<string, string>;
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

  private startLocalAssets(): Promise<void> {
    this.localAssets ??= this.proceduralTerrain.loadProps().catch((error) => {
      console.warn("[Hexception] Optional procedural terrain props failed to load", error);
    });
    return this.localAssets;
  }

  async setup() {
    this.isEntered = false;
    const routeTarget = resolvePlayRouteTarget(window.location);
    const routeWorldPosition = routeTarget.routeWorldPosition;
    const contractPosition = routeTarget.hexRealmPosition;

    if (routeWorldPosition == null || contractPosition == null) {
      return;
    }

    this.startLocalAssets();
    const { structure, position: realmPosition } = this.selectRouteStructure(contractPosition);
    this.isEntered = true;
    this.idleCompiles?.flush();
    this.idleCompiles = null;
    this.bootstrapSceneOwnership();

    const realmKey = `${realmPosition.col},${realmPosition.row}`;
    const realmChanged = !this.isInitialized || this.lastRealmKey !== realmKey;

    if (realmChanged) {
      this.labels.forEach((label) => {
        this.scene.remove(label.label);
      });
      this.labels = [];
    } else {
      this.labels.forEach((label) => {
        if (label.label.parent !== this.scene) {
          this.scene.add(label.label);
        }
      });
    }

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
    this.ambienceSystem?.setup(settlementCenter, this.hexceptionRadius);

    // The castle's level sets how far the camera may pull back: every plot it reaches fits on the screen.
    this.updateCastleLevel();
    this.controls.enablePan = false;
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
    await this.localPresentation;
    if (this.isEntered && !this.destroyed) this.reconcileAllBuildingInstances(this.tileManager.structureType());
  }

  onSwitchOff(_nextSceneName?: SceneName) {
    this.isEntered = false;
    this.state.setSelectedBuildingHex(null);
    usePopoverStore.getState().close("plot-construction");
    // Capture a zoom still waiting on its debounce so quick scene switches keep it.
    this.flushPendingLocalZoomPersist();

    this.labels.forEach((label) => {
      this.scene.remove(label.label);
    });

    this.clearHoverLabel();

    // Note: Don't clean up shortcuts here - they should persist across scene switches
    // Shortcuts will be cleaned up when the scene is actually destroyed
  }

  destroy() {
    this.destroyed = true;
    this.isEntered = false;
    this.models.dispose();
    window.clearTimeout(this.newRingTimer);
    usePopoverStore.getState().close("plot-construction");
    this.advanceRealmGeneration();
    this.clearHoverLabel();
    this.hoverLabelManager.dispose();

    this.controls.removeEventListener("change", this.handleLocalZoomControlsChange);
    this.cancelPendingLocalZoomPersist();

    // Clean up building update subscription
    this.buildingUpdateUnsubscribe?.();
    this.buildingUpdateUnsubscribe = null;

    // CRITICAL: Clean up all Zustand store subscriptions to prevent memory leaks
    this.storeUnsubscribes.forEach((unsubscribe) => unsubscribe());
    this.storeUnsubscribes = [];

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
    this.proceduralTerrain.dispose();

    super.destroy();
  }

  /**
   * The building whose ghost follows the pointer, waiting for the plot a click picks. A ghost pinned to a plot is the
   * build sheet's to place, so a click there picks or lets go like any other.
   */
  private ghostFollowingPointer() {
    return this.pinnedPlot ? null : this.buildingPreview?.getPreviewBuilding();
  }

  protected async onHexagonClick(hexCoords: HexPosition | null): Promise<void> {
    if (hexCoords === null) {
      // Empty ground lets go of the building or plot tapped before (owner, 27 October 2026: "empty ground lets go"),
      // unless a building's ghost follows the pointer, waiting for its plot.
      if (!this.ghostFollowingPointer()) this.state.setSelectedBuildingHex(null);
      return;
    }

    const normalizedCoords = { col: hexCoords.col, row: hexCoords.row };
    const buildingType = this.ghostFollowingPointer();

    const account = useAccountStore.getState().account;
    const canConstruct = !!account && canIssueOrders() && actNowRefusal() === null;
    if (buildingType) {
      if (!canConstruct || !account) {
        this.clearBuildingMode();
        return;
      }

      const useSimpleCost = resolveUseSimpleCost(configManager.buildingCostMode, this.state.useSimpleCost);
      const structureEntityId = this.shownRealmId;
      const realm = getRealmInfo(structureEntityId, this.game.store, getPlayerDisplayName);
      const buildability = resolveConstructionBuildability({
        entityId: structureEntityId,
        buildingType: buildingType.type,
        useSimpleCost,
        store: this.game.store,
        realm,
        mode: this.mode,
        targetSpot: normalizedCoords,
        tileManager: this.tileManager,
      });

      if (!buildability.canSubmit) {
        toast.error(buildability.reason ?? "Building cannot be submitted.");
        AudioManager.getInstance().play("ui.build_invalid");
        this.updateHexceptionGrid(this.hexceptionRadius);
        return;
      }

      this.clearBuildingMode();
      AudioManager.getInstance().play("ui.build_place");
      try {
        await sendBuilding({
          realmId: structureEntityId,
          type: buildingType.type,
          plot: normalizedCoords,
          useSimpleCost,
        });
      } catch (error) {
        toast.failed(error, "Building failed. Please try again.");
      }
    } else {
      // if not building mode

      if (BUILDINGS_CENTER[0] === hexCoords.col && BUILDINGS_CENTER[1] === hexCoords.row) {
        const building = this.tileManager.getBuilding({ col: hexCoords.col, row: hexCoords.row });

        // AudioManager handles muted state internally
        playBuildingSound(building?.category as BuildingType);

        this.state.setSelectedBuildingHex({
          structureId: this.shownRealmId,
          innerCol: hexCoords.col,
          innerRow: hexCoords.row,
        });
        this.state.setLeftNavigationView(LeftView.EntityView);
      } else if (this.tileManager.isHexOccupied(normalizedCoords)) {
        const building = this.tileManager.getBuilding({ col: hexCoords.col, row: hexCoords.row });

        // AudioManager handles muted state internally
        playBuildingSound(building?.category as BuildingType);

        this.state.setSelectedBuildingHex({
          structureId: this.shownRealmId,
          innerCol: normalizedCoords.col,
          innerRow: normalizedCoords.row,
        });
        this.state.setLeftNavigationView(LeftView.EntityView);
      } else if (canIssueOrders()) {
        this.state.setSelectedBuildingHex({
          structureId: this.shownRealmId,
          innerCol: normalizedCoords.col,
          innerRow: normalizedCoords.row,
        });
        this.state.setLeftNavigationView(LeftView.EntityView);
        if (canConstruct) this.openPlotConstruction(normalizedCoords);
      } else {
        // A viewer builds nothing: an open plot is empty ground to them, and lets go of what was tapped.
        this.state.setSelectedBuildingHex(null);
      }
    }
  }

  /** The unpinned ghost follows the pointer, red over a plot it cannot stand on. */
  private followPointerWithPreview(position: Vector3, hex: HexPosition): void {
    this.buildingPreview?.setBuildingPosition(position, buildingTurnY(hex));
    if (this.tileManager.isHexOccupied(hex) || (hex.col === BUILDINGS_CENTER[0] && hex.row === BUILDINGS_CENTER[1])) {
      this.buildingPreview?.setBuildingColor(new Color(0xff0000));
    } else {
      this.buildingPreview?.resetBuildingColor();
    }
  }

  private openPlotConstruction(spot: HexPosition): boolean {
    if (!this.isEntered || !canIssueOrders() || !this.mode.ui.showBuildMenus || refusedBeforePlay()) return false;
    const entityId = this.shownRealmId;
    const account = useAccountStore.getState().account;
    const realm = getRealmInfo(entityId, this.game.store, getPlayerDisplayName);
    if (!account || !realm || realm.owner !== BigInt(account.address)) return false;
    if (spot.col === BUILDINGS_CENTER[0] && spot.row === BUILDINGS_CENTER[1]) return false;
    if (this.tileManager.isHexOccupied(spot)) return false;
    const radius = buildableRadius(Number(this.tileManager.getRealmLevel(entityId)));
    if (
      !getLocalHexDisk({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] }, radius).some(
        (hex) => hex.col === spot.col && hex.row === spot.row,
      )
    )
      return false;
    const point = projectHexToScreen(spot, this.camera);
    const tileManager = this.tileManager;
    usePopoverStore.getState().openSurface({
      id: "plot-construction",
      anchor: { left: point.x, right: point.x, top: point.y, bottom: point.y },
      content: (
        <PlotConstructionPicker
          key={entityId}
          entityId={entityId}
          spot={spot}
          tileManager={tileManager}
          isCurrentTarget={() =>
            this.isEntered && this.tileManager === tileManager && useUIStore.getState().structureEntityId === entityId
          }
        />
      ),
      mapClick: { reanchor: (event) => this.reanchorPlotConstruction(event) },
    });
    return true;
  }

  private reanchorPlotConstruction(event: PointerEvent): boolean {
    const canvas = event.target;
    if (!(canvas instanceof HTMLCanvasElement) || canvas.id !== "main-canvas") return false;
    const rect = canvas.getBoundingClientRect();
    const raycaster = new Raycaster();
    raycaster.setFromCamera(
      new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((event.clientY - rect.top) / rect.height) * 2,
      ),
      this.camera,
    );
    const hex = this.interactiveHexManager.pick(raycaster)?.hexCoords;
    return hex ? this.openPlotConstruction(hex) : false;
  }

  protected onHexagonMouseMove(hex: { position: Vector3; hexCoords: HexPosition } | null): void {
    // Always clear the tooltip first to prevent it from persisting when other elements overlap
    useTooltipStore.getState().setTooltip(null);

    if (hex === null) {
      this.clearHoverLabel();
      return;
    }

    const { position, hexCoords } = hex;
    const normalizedCoords = { col: hexCoords.col, row: hexCoords.row };
    //check if it on main hex

    if (!this.pinnedPlot) this.followPointerWithPreview(position, normalizedCoords);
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
      this.hoverLabelManager.update(position, {
        kind: "resource",
        buildingName,
        resourceId: producedResource as ResourcesIds,
        resourceName: resourceName(producedResource as ResourcesIds, configManager.isFrontier()),
        isActive: production.isProducing,
      });
      return;
    }

    this.hoverLabelManager.update(position, {
      kind: "building",
      buildingName,
    });
  }

  private clearHoverLabel(): void {
    this.hoverLabelManager.clear();
  }
  protected onHexagonRightClick(event: MouseEvent, hexCoords: HexPosition | null): void {
    void event;
    void hexCoords;
  }
  protected onHexagonDoubleClick(hexCoords: HexPosition): void {
    // Production is the owner's: a viewer's double-click opens nothing.
    if (!hexCoords || !canIssueOrders()) {
      return;
    }

    const buildingType = this.buildingPreview?.getPreviewBuilding();
    if (buildingType) {
      return;
    }

    const normalizedCoords = { col: hexCoords.col, row: hexCoords.row };
    const isCentralHex = normalizedCoords.col === BUILDINGS_CENTER[0] && normalizedCoords.row === BUILDINGS_CENTER[1];
    if (!this.tileManager.isHexOccupied(normalizedCoords) && !isCentralHex) {
      return;
    }

    const building = this.tileManager.getBuilding({ col: normalizedCoords.col, row: normalizedCoords.row });
    if (!building || building.category === BuildingType.None) {
      return;
    }

    this.state.setSelectedBuildingHex({
      structureId: this.shownRealmId,
      innerCol: normalizedCoords.col,
      innerRow: normalizedCoords.row,
    });

    const producedResource = getProducedResource(building.category as BuildingType);
    openProduction({ resource: producedResource === ResourcesIds.Labor ? undefined : producedResource });
  }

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
      .find((entry) => entry.entityId !== null && !entry.clearedSite);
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

    this.buildings = reconciliation.buildings;

    const key = buildingKey(reconciliation.position);
    runWithFrameWorkOwner("scene:hexception:building", () => {
      const latestBuilding = this.buildings.find((building) => buildingKey(building) === key);
      this.updateBuildingHighlight(reconciliation.position, Boolean(latestBuilding));
      const action = this.reconcileBuildingInstance(
        reconciliation.position,
        latestBuilding,
        this.tileManager.structureType(),
      );
      // A live update that creates a building is the building completing; the grid build never passes here.
      if (action === "create") this.playBuildingCompleteBurst(reconciliation.position);
    });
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

  public onFrameRendered(): void {
    this.resolveFirstFrame?.();
    this.resolveFirstFrame = undefined;
  }

  public isReadyToRender(): boolean {
    return this.localPresentationReady;
  }

  private prepareLocalPresentation(): void {
    const generation = this.activeRealmGeneration;
    this.localPresentationReady = false;
    // A realm superseded before its first frame releases whoever waited on it.
    this.resolveFirstFrame?.();
    const firstFrame = new Promise<void>((resolve) => (this.resolveFirstFrame = resolve));
    this.localPresentation = this.gridBuilds.whenBuilt().finally(() => {
      if (this.ownsRealmGeneration(generation)) this.localPresentationReady = true;
    });
    this.presentation = this.localPresentation.then(() => firstFrame);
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
      matrix: this.createBuildingMatrix(position),
    };
  }

  private createBuildingMatrix(position: HexPosition): Matrix4 {
    const building = new Object3D();
    const worldPosition = localHexPosition(position);
    building.position.copy(worldPosition);
    building.scale.set(HEX_SIZE, HEX_SIZE, HEX_SIZE);
    building.rotation.y = buildingTurnY(position);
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

    if (this.buildingPreview?.getPreviewBuilding()) {
      this.renderBuildingPlacementHighlights();
    } else {
      // A plot taken or freed can move the resting mark.
      this.renderRestingHighlights();
    }
  }

  private renderBuildingPlacementHighlights(): void {
    // A pinned ghost marks its one plot; a free one shows every plot it may stand on.
    this.highlightHexManager.setTeachHex(null);
    const plots = this.pinnedPlot ? [this.pinnedPlot] : this.highlights;
    this.highlightHexManager.highlightHexes(plots.map(plotHighlight));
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
    this.buildings = layout.buildings;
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
    return ahead?.request === JSON.stringify(request) ? ahead.page : this.proceduralTerrain.preparePageAsync(request);
  }

  private applyPlotLook(): void {
    const look = plotLookOn(this.localBiome(this.centerColRow[0], this.centerColRow[1]));
    this.interactiveHexManager.applyPlotLook(look);
    this.highlightHexManager.setLitPlotPalette(look.lit);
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
    const plotOf = (building: HexceptionBuilding) => {
      worldPosition.setFromMatrixPosition(building.matrix);
      return LOCAL_HEX_SPACE.hexForPosition(worldPosition);
    };
    const builtPlots = buildings.map(plotOf);
    const builtKeys = new Set(builtPlots.map((plot) => `${plot.col}:${plot.row}`));

    Object.entries(terrainMatricesByBiome).forEach(([biomeKey, matrices]) => {
      const biome = resolveHexceptionBiome(biomeKey, fallbackBiome);
      matrices.forEach((matrix) => {
        worldPosition.setFromMatrixPosition(matrix);
        const coordinate = LOCAL_HEX_SPACE.hexForPosition(worldPosition);
        const key = `${coordinate.col}:${coordinate.row}`;
        cellsByKey.set(key, {
          biome,
          col: coordinate.col,
          explored: true,
          occupied: builtKeys.has(key),
          previewBiome: biome,
          row: coordinate.row,
        });
      });
    });

    const castle = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };
    return createHexceptionTerrainRequest(
      cellsByKey.values(),
      configManager.getBiomeClimateConfig() ?? NEUTRAL_BIOME_CLIMATE,
      `hexception:${realmCenter.col},${realmCenter.row}`,
      {
        castle,
        boardRadius: buildableRadius(stage),
        paving: Math.min(3, Math.max(0, Number(stage))),
        built: builtPlots.filter((plot) => plot.col !== castle.col || plot.row !== castle.row),
        paved: buildings.filter((building) => !isFarm(building)).map(plotOf),
      },
    );
  }

  /** The prepared page, the buildings standing on its surface, the buildable hexes, then the realm is ready. */
  private presentGrid(page: PreparedTerrainPage, mainStructureType: StructureType | undefined): void {
    this.proceduralTerrain.present([page]);
    this.reconcileAllBuildingInstances(mainStructureType);
    this.interactiveHexManager.renderAllHexes();
    if (!this.buildingPreview?.getPreviewBuilding()) this.renderRestingOrNewRing();

    if (typeof window !== "undefined" && this.isEntered) {
      usePlayRouteReadinessStore.getState().markHexReady(getCurrentPlayRouteBootToken(), {
        col: this.centerColRow[0],
        row: this.centerColRow[1],
      });
    }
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
      this.addBuildingInstance(building, selection, signature, buildingEntrance(building, this.pinnedPlot));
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
      `tier${building.tier ?? 1}`,
    ].join(":");
  }

  private addBuildingInstance(
    building: HexceptionBuilding,
    selection: BuildingModelSelection,
    signature: string,
    entrance: "grow" | "overshoot" = "grow",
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
    });
  }

  public override prepareWhileFlying(): void {
    const position = resolvePlayRouteTarget(window.location).hexRealmPosition;
    const realm = position == null ? undefined : this.readRouteRealm(position);
    if (!realm) return;
    this.loadRealmModels(realm);
    this.preparePageAhead(realm);
  }

  public override prepareWhileIdle(idle: IdleFrames): void {
    const selected = this.game.store.get("Structure", {
      game_id: configManager.getActiveGameId(),
      entity_id: useUIStore.getState().structureEntityId,
    });
    const realm = selected && this.bindRealm(selected);
    if (!realm) return;
    this.preparePageAhead(realm);
    if (this.compilePipelines.blocksFrames?.()) {
      this.idleCompiles = idle;
      for (const path of this.realmModelPaths(realm)) idle.run(() => void this.models.request(path));
      idle.run(() => void this.startLocalAssets());
      return;
    }
    this.startLocalAssets();
    this.loadRealmModels(realm);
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

  private loadRealmModels(binding: RealmBinding): void {
    for (const path of this.realmModelPaths(binding)) this.loadModel(path);
  }

  private realmModelPaths({ tiles, realmId, stage }: RealmBinding): string[] {
    const realm = { realmId, tiles, stage, mainStructureType: tiles.structureType() };
    return this.boardBuildings(tiles, realmId).flatMap((building) => {
      const selection = this.selectRealmBuildingModel(building, realm);
      return [this.modelPath(selection), this.fortificationPath(selection, stage)].filter((path): path is string =>
        Boolean(path),
      );
    });
  }

  private preparePageAhead(binding: RealmBinding): void {
    const rebuilds =
      !this.isInitialized || this.gridIsStale || this.lastRealmKey !== `${binding.center.col},${binding.center.row}`;
    if (!rebuilds) return;
    const layout = this.layOutRealm(binding, this.hexceptionRadius);
    const request = this.terrainPageRequest(layout.matrices, layout.buildings, binding);
    releaseGridMatrices(layout.matrices);
    const page = this.proceduralTerrain.preparePageAsync(request);
    page.catch(() => undefined);
    this.pageAhead = { request: JSON.stringify(request), page };
  }

  /** The model file a selection draws: its tier's own, else its group's; a hyperstructure builds its own. */
  private modelPath(selection: BuildingModelSelection): string | undefined {
    if (selection.group === BUILDINGS_GROUPS.HYPERSTRUCTURE) return undefined;
    const groupPaths: Readonly<Record<string, string>> = this.mode.assets.buildingModelPaths[selection.group];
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
    return Promise.allSettled([...paths].map((path) => this.models.request(path)));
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
  private enterBuilding(instance: Group, entrance: "grow" | "overshoot"): void {
    const standing = () => markShadowCastersChanged();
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
    const hasPausedLabel = this.labels.some((label) => label.col === building.col && label.row === building.row);
    if (building.paused && !hasPausedLabel) {
      this.addPausedLabelToBuilding(building);
      return;
    }
    if (!building.paused) {
      this.removePausedLabelFromBuilding(building);
    }
  }

  addPausedLabelToBuilding(building: { col: number; row: number; matrix: any }) {
    const pausedDiv = createPausedLabel();
    const pausedLabel = new CSS2DObject(pausedDiv);
    pausedLabel.position.setFromMatrixPosition(building.matrix);
    pausedLabel.position.y += 1;
    this.scene.add(pausedLabel);
    this.labels.push({ col: building.col, row: building.row, label: pausedLabel });
  }

  removePausedLabelFromBuilding(building: { col: number; row: number }) {
    const index = this.labels.findIndex((label) => label.col === building.col && label.row === building.row);
    if (index >= 0) {
      this.scene.remove(this.labels[index].label);
      this.labels.splice(index, 1);
    }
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
          layout.buildings.push({ ...building, matrix: this.createBuildingMatrix(position) });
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
    if (change.model === "Seal") {
      if (Boolean(change.previous) === Boolean(change.current)) return false;
      const row = change.current ?? change.previous;
      if (row?.game_id !== gameId) return false;
      const shown = this.game.store.get("Structure", { game_id: gameId, entity_id: BigInt(this.shownRealmId) });
      return shown?.owner === row.account;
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
    this.removePausedLabelFromBuilding({ col: innerCol, row: innerRow });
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
    if (this.structureIndex >= structures.length) {
      this.structureIndex = 0;
    }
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

  update(deltaTime: number) {
    super.update(deltaTime);
    if (this.animationsPaused) return;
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

  public hasActiveLabelAnimations(): boolean {
    return this.hoverLabelManager.hasActiveLabel();
  }
}

function resolveHexceptionBiome(biomeKey: string, fallback: BiomeType): BiomeType {
  if (biomeKey === "Empty" || biomeKey === BiomeType.None) return fallback;
  const normalized = biomeKey.endsWith("Alt") ? biomeKey.slice(0, -3) : biomeKey;
  return Object.values(BiomeType).includes(normalized as BiomeType) ? (normalized as BiomeType) : fallback;
}

function isFarm(building: HexceptionBuilding): boolean {
  return tieredBuildingFamily(building.category as BuildingType) === "farm";
}
