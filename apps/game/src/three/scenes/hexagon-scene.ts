import { settledGraphics } from "../render-profile";
import { ThunderBoltManager } from "../managers/thunderbolt-manager";
import { RainEffect } from "@/three/effects/rain-effect";
import { createWorldFxRuntime, type WorldFxRuntime } from "@/three/fx/world-fx-runtime";
import { blowCue, type Blow } from "@/three/combat/blow";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { burstParticles, momentSpeed, type Intensity } from "@/ui/motion/motion-scale";
import { placeKeyLight } from "@/three/effects/key-light";
import { configureWorldSunShadows, fitSunShadowToView } from "@/three/effects/world-sun-shadows";
import type { GroundLights } from "@/three/terrain/ground-lights";
import { HUD_QUERIES } from "@/tokens";
import { framePlaces } from "@/three/game-ui/frame-places";
import { useUIStore, type AppStore } from "@/hooks/store/use-ui-store";
import { TERRAIN_DEEP_FOG_COLOR } from "@/three/terrain/terrain-fog-style";
import { CAMERA_CONFIG, FOG_CONFIG } from "@/three/constants";
import { runWithFrameWorkOwner } from "@/three/frame-work-owner";
import { type AtmosphereEnvironment, WorldAtmosphereController } from "@/three/effects/world-atmosphere-controller";
import { type WeatherState } from "@/three/managers/weather-manager";
import { HighlightHexManager } from "@/three/managers/highlight-hex-manager";
import { InputManager } from "@/three/managers/input-manager";
import { TouchCameraNavigation } from "@/three/managers/touch-camera-navigation";
import { InteractiveHexManager } from "@/three/managers/interactive-hex-manager";
import { type SceneManager } from "@/three/scene-manager";
import { AnimationVisibilityContext } from "@/three/types/animation";
import { CentralizedVisibilityManager } from "@/three/utils/centralized-visibility-manager";
import { GRAPHICS_DEV_GUI_ENABLED, createGuiFolder } from "@/three/utils/gui-manager";
import { LocationManager } from "@/three/utils/location-manager";
import { MatrixPool } from "@/three/utils/matrix-pool";
import { PerformanceMonitor } from "@/three/utils/performance-monitor";
import { settledRenderProfile, type RenderVisualProfile } from "@/three/render-profile";
import { ShadowRefreshPolicy } from "@/three/shadow-refresh-policy";
import { FLAT_TERRAIN_SURFACE, type TerrainSurface } from "@/three/terrain/terrain-surface";
import { LeftView } from "@/types";
import { IS_FLAT_MODE } from "@/ui/config";
import type { GameClientSetup as SetupResult } from "@bibliothecadao/eternum/game-client";
import { Position, WorldUpdateListener } from "@bibliothecadao/eternum";
import { type HexPosition } from "@bibliothecadao/types";
import gsap from "gsap";
import type GUI from "lil-gui";
import throttle from "lodash/throttle";
import {
  AmbientLight,
  Color,
  DirectionalLight,
  DirectionalLightHelper,
  DoubleSide,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  type Ray,
  Raycaster,
  Scene,
  Texture,
  Vector2,
  Vector3,
} from "three";
import { type MapControls } from "three/addons/controls/MapControls.js";
import { SceneName } from "../types";
import { heightClearOfTop, openMapArea } from "../utils/labels/hud-clearance";
import { WORLD_HEX_SPACE, type HexSpace } from "../utils/utils";
import { SceneShortcutManager } from "../utils/shortcuts";
import { CameraView } from "./camera-view";
import { endCameraMove, startCameraMove, stopCameraMove } from "./camera-moves";
import {
  createCameraTransitionState,
  publishCameraTransitionFrame,
  resolveCameraTransitionCompletion,
  resolveCameraTransitionStart,
} from "./hexagon-scene-camera-transition";
import { destroyHexagonSceneOwnedManagers } from "./hexagon-scene-ownership-lifecycle";
import { resolveWorldmapZoomBand } from "./worldmap-zoom/worldmap-zoom-band-policy";

export { CameraView } from "./camera-view";
type CameraTransitionStatus = "idle" | "transitioning";

export interface SceneSetupContext {
  isCurrent: () => boolean;
}

const FIRST_DRAW_FRAME_WAIT_MS = 1_000;

export interface LabelOver {
  foot: Vector3;
  height: number;
}

export const sceneHexOf = (contractHex: HexPosition): HexPosition => {
  const normalized = Position.fromContract({ x: contractHex.col, y: contractHex.row }).getNormalized();
  return { col: normalized.x, row: normalized.y };
};

const openSheetTile = (scene: SceneName): HexPosition | null => {
  if (!framePlaces.partIn("sheet") || framePlaces.partIn("page")) return null;
  if (!window.matchMedia?.(HUD_QUERIES.desktop).matches) return null;
  const { selectedBuildingHex, selectedHex } = useUIStore.getState();
  if (scene === SceneName.Hexception)
    return selectedBuildingHex && { col: selectedBuildingHex.innerCol, row: selectedBuildingHex.innerRow };
  return selectedHex && sceneHexOf(selectedHex);
};

export abstract class HexagonScene {
  private sheetTileAtPress: HexPosition | null = null;
  protected animationsPaused = false;
  private frozenCycleProgress = 0;

  public setAnimationsPaused(paused: boolean): void {
    if (paused && !this.animationsPaused) this.frozenCycleProgress = this.state.cycleProgress || 0;
    this.animationsPaused = paused;
  }

  protected scene!: Scene;
  protected interactionOverlayScene!: Scene;
  protected camera!: PerspectiveCamera;
  protected inputManager!: InputManager;
  protected shortcutManager!: SceneShortcutManager;
  protected interactiveHexManager!: InteractiveHexManager;
  protected worldUpdateListener!: WorldUpdateListener;
  private cameraHolds = 0;
  protected highlightHexManager!: HighlightHexManager;
  protected locationManager!: LocationManager;
  protected visibilityManager!: CentralizedVisibilityManager;
  protected worldAtmosphereController!: WorldAtmosphereController;
  private lastCycleOverride: number | null = null;
  protected GUIFolder!: any;
  protected state!: AppStore;
  protected fog!: Fog;

  protected mainDirectionalLight!: DirectionalLight;
  protected hemisphereLight!: HemisphereLight;
  protected lightHelper?: DirectionalLightHelper;
  protected ambientPurpleLight!: AmbientLight;

  private weatherAtmosphereState?: WeatherState;
  private bolts?: ThunderBoltManager;
  private rainEffect!: RainEffect;
  private worldFx!: WorldFxRuntime;

  private groundMesh!: Mesh;
  private groundMeshTexture: Texture | null = null;
  private uiStateUnsubscribe?: () => void;
  private readonly lightHelperDebugState = { showLightHelper: false };
  private cameraViewListeners: Set<(view: CameraView) => void> = new Set();
  private cameraTransitionListeners: Set<(status: CameraTransitionStatus) => void> = new Set();

  protected cameraAngle = CAMERA_CONFIG.defaultAngle;
  protected currentCameraView = CameraView.Medium; // Content band resolved from the camera distance
  private animationCameraTarget: Vector3 = new Vector3();
  private animationVisibilityContext?: AnimationVisibilityContext;
  private readonly animationVisibilityDistance = 140;
  private cameraTransitionState = createCameraTransitionState();
  private cameraTransitionTimeline: gsap.core.Timeline | null = null;
  private cameraTransitionStatus: CameraTransitionStatus = "idle";
  protected shadowsEnabled = true;
  protected shadowMapSize = settledRenderProfile().visuals.shadowMapSize;
  private readonly shadowRefreshPolicy = new ShadowRefreshPolicy();
  private sceneOwnershipBootstrapped = false;
  private fogVisualsEnabled = false;
  private fogEnabledByUser = true;

  // Performance tuning options (optimized defaults for better FPS)
  protected animationDistanceThreshold = 80; // Distance beyond which animations are skipped

  constructor(
    protected sceneName: SceneName,
    protected controls: MapControls,
    protected game: SetupResult,
    private mouse: Vector2,
    protected readonly raycaster: Raycaster,
    protected sceneManager: SceneManager,
  ) {
    this.initializeScene();
    this.setupLighting();
  }

  protected bootstrapSceneOwnership(): void {
    if (this.sceneOwnershipBootstrapped) {
      return;
    }

    this.visibilityManager = new CentralizedVisibilityManager({
      debug: false,
      animationMaxDistance: this.animationVisibilityDistance,
    });
    this.visibilityManager.initialize(this.camera, this.controls);
    this.applyResolvedCameraView(this.currentCameraView);
    this.syncResolvedCameraViewFromDistance(this.controls.object.position.distanceTo(this.controls.target));
    this.setupInputHandlers();
    if (GRAPHICS_DEV_GUI_ENABLED) {
      try {
        this.setupGUI();
      } catch {
        // Dev GUI failures must not block scene startup.
      }
    }
    if (this.shouldCreateGroundMesh()) {
      this.createGroundMesh();
    }

    this.sceneOwnershipBootstrapped = true;
  }

  protected notifyControlsChanged(): void {
    publishCameraTransitionFrame({
      updateControls: () => this.controls.update(),
      syncDistanceVisuals: () => {
        this.syncDistanceVisuals();
        this.syncResolvedCameraViewFromDistance(this.controls.object.position.distanceTo(this.controls.target));
      },
      emitFallbackChange: () => {
        this.controls.dispatchEvent({ type: "change" });
      },
      markVisibilityDirty: () => {
        this.visibilityManager?.markDirty();
        const targetHex = this.hexSpace.hexForPosition(this.controls.target);
        this.shadowRefreshPolicy.markCameraCell(targetHex.col, targetHex.row);
      },
    });
  }

  private initializeScene(): void {
    this.scene = new Scene();
    this.interactionOverlayScene = new Scene();
    this.camera = this.controls.object as PerspectiveCamera;
    this.locationManager = new LocationManager();
    this.inputManager = new InputManager(
      this.sceneName,
      this.sceneManager,
      this.raycaster,
      this.mouse,
      this.camera,
      new TouchCameraNavigation(this.controls, {
        begin: () => this.beginTouchNavigation(),
        zoom: (distance) => this.applyTouchZoomDistance(distance),
        end: () => this.endTouchNavigation(),
        changed: () => this.notifyControlsChanged(),
      }),
    );
    const sceneTerrain: TerrainSurface = {
      sampleSurface: (x, z) => this.getTerrainSurface().sampleSurface(x, z),
      sampleHeight: (x, z) => this.getTerrainSurface().sampleHeight(x, z),
    };
    this.interactiveHexManager = new InteractiveHexManager(this.scene, sceneTerrain, this.hexSpace);
    this.worldUpdateListener = new WorldUpdateListener(this.game);
    this.highlightHexManager = new HighlightHexManager(this.scene, sceneTerrain, this.hexSpace);

    const sampleHeight = (x: number, z: number) => this.getTerrainSurface().sampleHeight(x, z);
    this.rainEffect = new RainEffect(this.scene, sampleHeight);
    if (settledGraphics()?.preferences.quality !== "low") this.bolts = new ThunderBoltManager(this.scene, sampleHeight);
    this.worldFx = createWorldFxRuntime({ camera: this.camera, scene: this.scene });
    this.scene.background = new Color(this.sceneName === SceneName.WorldMap ? TERRAIN_DEEP_FOG_COLOR : 0x2a1a3e);
    this.state = useUIStore.getState();
    this.fog = new Fog(FOG_CONFIG.color, FOG_CONFIG.near, FOG_CONFIG.far);
    this.fogVisualsEnabled = this.sceneName !== SceneName.WorldMap && !IS_FLAT_MODE;
    this.fogEnabledByUser = true;
    if (this.fogVisualsEnabled && this.fogEnabledByUser) {
      this.scene.fog = this.fog;
      const initialDistance = this.controls.object.position.distanceTo(this.controls.target);
      this.updateFogForDistance(initialDistance);
    }

    // subscribe to state changes
    this.uiStateUnsubscribe = useUIStore.subscribe(
      (state) => ({
        leftNavigationView: state.leftNavigationView,
        structureEntityId: state.structureEntityId,
        cycleProgress: state.cycleProgress,
        debugCycleProgressOverride: state.debugCycleProgressOverride,
        dayBaned: state.dayBaned,
      }),
      ({ leftNavigationView, structureEntityId, cycleProgress, debugCycleProgressOverride, dayBaned }) => {
        this.state.leftNavigationView = leftNavigationView;
        this.state.structureEntityId = structureEntityId;
        this.state.cycleProgress = cycleProgress;
        this.state.debugCycleProgressOverride = debugCycleProgressOverride;
        this.state.dayBaned = dayBaned;
      },
    );
  }

  protected disposeStateSyncSubscription(): void {
    if (!this.uiStateUnsubscribe) {
      return;
    }

    try {
      this.uiStateUnsubscribe();
    } catch (error) {
      console.warn("[HexagonScene] Failed to unsubscribe UI state listener", error);
    } finally {
      this.uiStateUnsubscribe = undefined;
    }
  }

  private setupLighting(): void {
    this.setupHemisphereLight();
    this.setupDirectionalLight();
    this.setupStormLighting();
    this.setupLightHelper();
    this.setupWorldAtmosphere();
  }

  private setupHemisphereLight(): void {
    this.hemisphereLight = new HemisphereLight(0x6a3a6a, 0xffffff, 1.2);
    this.scene.add(this.hemisphereLight);
  }

  private setupDirectionalLight(): void {
    this.mainDirectionalLight = new DirectionalLight(0x9966ff, 2.0);
    this.configureDirectionalLight();
    this.scene.add(this.mainDirectionalLight);
    this.scene.add(this.mainDirectionalLight.target);
  }

  private configureDirectionalLight(): void {
    configureWorldSunShadows(this.mainDirectionalLight, this.shadowsEnabled, this.shadowMapSize);
    // ShadowRefreshPolicy owns refreshes as the camera, sun and scene contents change.
    this.mainDirectionalLight.shadow.autoUpdate = false;
    this.mainDirectionalLight.shadow.needsUpdate = true;
    placeKeyLight(this.controls.target, this.mainDirectionalLight.position, this.mainDirectionalLight.target.position);
  }

  private setupStormLighting(): void {
    this.ambientPurpleLight = new AmbientLight(0x3a1a3a, 0.1);
    this.scene.add(this.ambientPurpleLight);
  }

  private setupLightHelper(): void {
    if (!GRAPHICS_DEV_GUI_ENABLED) {
      return;
    }

    this.lightHelper = new DirectionalLightHelper(this.mainDirectionalLight, 1);
  }

  private setupWorldAtmosphere(): void {
    this.worldAtmosphereController = new WorldAtmosphereController(
      this.scene,
      this.mainDirectionalLight,
      this.hemisphereLight,
      this.ambientPurpleLight,
      this.fog,
      this.sceneName === SceneName.Hexception ? "realmDay" : "day",
    );
  }

  private setupInputHandlers(): void {
    this.inputManager.addListener("mousemove", this.throttledMouseMove);
    this.inputManager.addListener("mousedown", this.handlePress.bind(this));
    this.inputManager.addListener("mousemove", this.handleDrag.bind(this));
    this.inputManager.addListener("mouseleave", this.handleMouseLeave.bind(this));
    this.inputManager.addListener("dblclick", this.handleDoubleClick.bind(this));
    this.inputManager.addListener("click", this.handleClick.bind(this));
    this.inputManager.addListener("contextmenu", this.handleRightClick.bind(this));
  }

  public setInputSurface(surface: HTMLElement): void {
    this.inputSurface = surface;
    this.inputManager.setSurface(surface);
  }

  public activateInputSurface(): void {
    this.inputManager.activate();
  }

  protected beginTouchNavigation(): void {}

  protected endTouchNavigation(): void {}

  protected applyTouchZoomDistance(distance: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target).setLength(distance);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  /**
   * While a flight animates this scene's camera (a scene flight, a dive through a spire), the flight is the camera's
   * only writer: the scene's own camera-driven work (zoom smoothing, refresh planning) stands down until every flight
   * holding the camera has handed it back through the returned call, each its own hold.
   */
  public holdCamera(): () => void {
    this.cameraHolds += 1;
    if (this.cameraHolds === 1) this.onCameraHeld(true);
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      this.cameraHolds -= 1;
      if (this.cameraHolds === 0) this.onCameraHeld(false);
    };
  }

  protected get cameraOwnedByFlight(): boolean {
    return this.cameraHolds > 0;
  }

  /** The camera passes into a flight's hands, or back from the last one. */
  protected onCameraHeld(_held: boolean): void {}

  public deactivateInputSurface(): void {
    this.inputManager.deactivate();
  }

  protected inputSurface: HTMLElement | null = null;

  private readonly throttledMouseMove = throttle(this.handleMouseMove.bind(this), 50);

  /** The pointer left the map for the HUD or the page: no tile is under it, and a throttled move must not say one is. */
  private handleMouseLeave(): void {
    this.throttledMouseMove.cancel();
    this.interactiveHexManager.clearHover();
    this.onHexagonMouseMove(null);
  }

  private handleMouseMove(event: MouseEvent, raycaster: Raycaster): void {
    if (isTouch(event)) return;
    if (event.buttons !== 0) {
      this.interactiveHexManager.clearHover();
      this.onHexagonMouseMove(null);
      return;
    }
    const hoveredHex = this.pickPointerHex(raycaster);
    this.interactiveHexManager.showHover(hoveredHex?.hexCoords ?? null);
    this.onHexagonMouseMove(hoveredHex);
  }

  /**
   * The tile under the pointer, the one a hover lights and a click or a right-click acts on: the tile of a thing drawn
   * under the pointer (`pickStandingThing`), whose model covers the tile behind it on screen, else the tile whose ground
   * the pointer is on.
   */
  protected pickPointerHex(raycaster: Raycaster): { hexCoords: HexPosition; position: Vector3 } | null {
    const standing = this.pickStandingThing(raycaster.ray);
    if (standing) return { hexCoords: standing, position: this.interactiveHexManager.surfacePosition(standing) };
    return this.interactiveHexManager.pick(raycaster);
  }

  /** The tile of the thing standing on the map that the pointer's ray meets first; none in a scene without such things. */
  protected pickStandingThing(_ray: Ray): HexPosition | null {
    void _ray;
    return null;
  }

  private handleDoubleClick(_event: MouseEvent, raycaster: Raycaster): void {
    useUIStore.getState().closeContextMenu();
    const clickedHex = this.pickPointerHex(raycaster);
    if (clickedHex) {
      this.onHexagonDoubleClick(clickedHex.hexCoords);
    }
  }

  private handlePress(event: MouseEvent, raycaster: Raycaster): void {
    if (event.button !== 0) return;
    this.sheetTileAtPress = openSheetTile(this.sceneName);
    this.onHexagonPress(this.pickPointerHex(raycaster)?.hexCoords ?? null);
  }

  private handleDrag(event: MouseEvent, raycaster: Raycaster): void {
    if ((event.buttons & 1) === 0) return;
    const hex = this.pickPointerHex(raycaster);
    if (hex) this.onHexagonDrag(hex.hexCoords);
  }

  protected onHexagonPress(_hexCoords: HexPosition | null): void {
    void _hexCoords;
  }

  protected onHexagonDrag(_hexCoords: HexPosition): void {
    void _hexCoords;
  }

  private handleClick(_event: MouseEvent, raycaster: Raycaster): void {
    useUIStore.getState().closeContextMenu();
    const tile = this.pickPointerHex(raycaster)?.hexCoords ?? null;
    const opened = this.sheetTileAtPress;
    this.sheetTileAtPress = null;
    if (opened && tile && opened.col === tile.col && opened.row === tile.row) return;
    this.onHexagonClick(tile);
  }

  private handleRightClick(event: MouseEvent, raycaster: Raycaster): void {
    const store = useUIStore.getState();
    store.closeContextMenu();
    this.onHexagonRightClick(event, this.pickPointerHex(raycaster)?.hexCoords ?? null);
  }

  private setupGUI(): void {
    this.GUIFolder = createGuiFolder(this.sceneName);
    this.setupSceneGUI();
    this.setupHemisphereLightGUI();
    this.setupDirectionalLightGUI();
    this.setupAmbientLightGUI();
    this.setupShadowGUI();
    this.setupFogGUI();
    this.setupPerformanceGUI();
    this.worldAtmosphereController.addGUIControls(this.GUIFolder);
  }

  private setupSceneGUI(): void {
    this.GUIFolder.addColor(this.scene, "background");
    this.GUIFolder.close();
  }

  private setupHemisphereLightGUI(): void {
    const hemisphereLightFolder = this.GUIFolder.addFolder("Hemisphere Light");
    hemisphereLightFolder.addColor(this.hemisphereLight, "color");
    hemisphereLightFolder.addColor(this.hemisphereLight, "groundColor");
    hemisphereLightFolder.add(this.hemisphereLight, "intensity", 0, 3, 0.1);
    hemisphereLightFolder.close();
  }

  private setupDirectionalLightGUI(): void {
    const directionalLightFolder = this.GUIFolder.addFolder("Directional Light");
    directionalLightFolder.addColor(this.mainDirectionalLight, "color");
    directionalLightFolder.add(this.mainDirectionalLight.position, "x", -20, 20, 0.1);
    directionalLightFolder.add(this.mainDirectionalLight.position, "y", -20, 20, 0.1);
    directionalLightFolder.add(this.mainDirectionalLight.position, "z", -20, 20, 0.1);
    directionalLightFolder.add(this.mainDirectionalLight, "intensity", 0, 5, 0.1);
    directionalLightFolder.add(this.mainDirectionalLight.target.position, "x", 0, 10, 0.1);
    directionalLightFolder.add(this.mainDirectionalLight.target.position, "y", 0, 10, 0.1);
    directionalLightFolder.add(this.mainDirectionalLight.target.position, "z", 0, 10, 0.1);
    directionalLightFolder.add(this.scene, "environmentIntensity", 0, 2, 0.01);
    this.addLightHelperGUI(directionalLightFolder);
    directionalLightFolder.close();
  }

  private addLightHelperGUI(directionalLightFolder: GUI): void {
    if (!this.lightHelper) {
      return;
    }

    directionalLightFolder
      .add(this.lightHelperDebugState, "showLightHelper")
      .name("Show Light Helper")
      .onChange((visible: boolean) => {
        this.setLightHelperVisible(visible);
      });
  }

  private setLightHelperVisible(visible: boolean): void {
    if (!this.lightHelper) {
      return;
    }

    if (visible) {
      this.scene.add(this.lightHelper);
      this.lightHelper.update();
      return;
    }

    this.scene.remove(this.lightHelper);
  }

  private setupShadowGUI(): void {
    const shadowFolder = this.GUIFolder.addFolder("Shadow");
    shadowFolder.add(this.mainDirectionalLight.shadow.camera, "left", -50, 50, 0.1);
    shadowFolder.add(this.mainDirectionalLight.shadow.camera, "right", -50, 50, 0.1);
    shadowFolder.add(this.mainDirectionalLight.shadow.camera, "top", -50, 50, 0.1);
    shadowFolder.add(this.mainDirectionalLight.shadow.camera, "bottom", -50, 50, 0.1);
    shadowFolder.add(this.mainDirectionalLight.shadow.camera, "far", 0, 50, 0.1);
    shadowFolder.add(this.mainDirectionalLight.shadow.camera, "near", 0, 50, 0.1);
    shadowFolder.add(this.mainDirectionalLight.shadow, "bias", -0.1, 0.1, 0.0015);
    shadowFolder.close();
  }

  private setupAmbientLightGUI(): void {
    const ambientLightFolder = this.GUIFolder.addFolder("Ambient Light");
    ambientLightFolder.addColor(this.ambientPurpleLight, "color");
    ambientLightFolder.add(this.ambientPurpleLight, "intensity", 0, 1, 0.01);
    ambientLightFolder.close();
  }

  private setupFogGUI(): void {
    const fogFolder = this.GUIFolder.addFolder("Fog");
    fogFolder.addColor(this.fog, "color").name("Color");
    fogFolder.add(this.fog, "near", 0, 100, 0.1).name("Near");
    fogFolder.add(this.fog, "far", 0, 100, 0.1).name("Far");

    // Add toggle for fog
    const fogParams = { enabled: this.fogEnabledByUser };
    fogFolder
      .add(fogParams, "enabled")
      .name("Enable Fog")
      .onChange((value: boolean) => {
        this.fogEnabledByUser = value;
        const distance = this.controls.object.position.distanceTo(this.controls.target);
        this.updateFogForDistance(distance);
      });

    fogFolder.close();
  }

  private setupPerformanceGUI(): void {
    const perfFolder = this.GUIFolder.addFolder("Performance");

    // Performance monitoring toggle
    const perfParams = {
      enabled: PerformanceMonitor.isEnabled(),
      simulatedHexes: PerformanceMonitor.getSimulatedHexCount(),
      logReport: () => {
        const matrixStats = MatrixPool.getInstance().getStats();
        PerformanceMonitor.logSummary(matrixStats);
      },
      exploreAllHexes: () => {
        this.simulateHexExploration(5000);
      },
      exploreHexes1k: () => {
        this.simulateHexExploration(1000);
      },
      exploreHexes9k: () => {
        this.simulateHexExploration(9000);
      },
      clearSimulation: () => {
        this.clearHexSimulation();
      },
    };

    perfFolder
      .add(perfParams, "enabled")
      .name("Enable Monitoring")
      .onChange((value: boolean) => {
        PerformanceMonitor.setEnabled(value);
      });

    perfFolder
      .add(perfParams, "simulatedHexes", 0, 15000, 100)
      .name("Simulated Hexes")
      .onChange((value: number) => {
        PerformanceMonitor.setSimulatedHexCount(value);
      });

    perfFolder.add(perfParams, "logReport").name("Log Performance Report");
    perfFolder.add(perfParams, "exploreHexes1k").name("Simulate 1K Hexes");
    perfFolder.add(perfParams, "exploreAllHexes").name("Simulate 5K Hexes");
    perfFolder.add(perfParams, "exploreHexes9k").name("Simulate 9K Hexes");
    perfFolder.add(perfParams, "clearSimulation").name("Clear Simulation");

    // Phase 1 Performance Optimizations
    const optimizeFolder = perfFolder.addFolder("Optimizations");

    optimizeFolder
      .add(this, "animationDistanceThreshold", 20, 200, 10)
      .name("Anim Distance")
      .onChange((value: number) => {
        console.log(`[Performance] Animation distance threshold: ${value}`);
      });

    // Stats button
    const statsParams = {
      logStats: () => {
        this.logRenderStats();
      },
    };
    optimizeFolder.add(statsParams, "logStats").name("Log Render Stats");

    optimizeFolder.open();
    perfFolder.close();
  }

  /**
   * Log rendering statistics for debugging performance
   */
  protected logRenderStats(): void {
    let totalMeshes = 0;
    let totalInstances = 0;
    this.scene.traverse((object) => {
      if (!(object instanceof Mesh) && !(object instanceof InstancedMesh)) return;
      totalMeshes += 1;
      totalInstances += object instanceof InstancedMesh ? object.count : 1;
    });

    console.info("[RenderStats]", { totalInstances, totalMeshes });
  }

  /**
   * Simulate hex exploration for performance testing
   * For WorldMap: renders a large grid of hexes centered on current camera target
   * For Hexception: adds hexes to the persistent collection
   */
  protected simulateHexExploration(hexCount: number): void {
    console.log(`Simulating exploration of ${hexCount} hexes...`);
    PerformanceMonitor.begin("simulateHexExploration");
    PerformanceMonitor.setSimulatedHexCount(hexCount);
    PerformanceMonitor.setSimulating(true);

    // Calculate grid dimensions to approximate hexCount
    // For a square-ish grid: width * height ≈ hexCount
    const gridSize = Math.ceil(Math.sqrt(hexCount));

    // Get current camera target position for centering
    const target = this.controls.target;
    const centerHex = this.hexSpace.hexForPosition(target);

    if (this.sceneName === SceneName.Hexception) {
      // For Hexception (persistent mode): use addHex + renderAllHexes
      const hexes: Array<{ col: number; row: number }> = [];
      let col = 0;
      let row = 0;
      let direction = 0;
      let ringSize = 1;
      let stepsInCurrentDirection = 0;
      let directionsCompleted = 0;

      hexes.push({ col: centerHex.col, row: centerHex.row });

      const directions = [
        { col: 1, row: 0 },
        { col: 0, row: 1 },
        { col: -1, row: 1 },
        { col: -1, row: 0 },
        { col: 0, row: -1 },
        { col: 1, row: -1 },
      ];

      col = centerHex.col;
      row = centerHex.row;

      while (hexes.length < hexCount) {
        col += directions[direction].col;
        row += directions[direction].row;
        hexes.push({ col, row });
        stepsInCurrentDirection++;

        if (stepsInCurrentDirection >= ringSize) {
          stepsInCurrentDirection = 0;
          direction = (direction + 1) % 6;
          directionsCompleted++;

          if (directionsCompleted >= 6) {
            directionsCompleted = 0;
            ringSize++;
          }
        }
      }

      hexes.forEach((hex) => {
        this.interactiveHexManager.addHex(hex);
      });
      this.interactiveHexManager.renderAllHexes();
    } else {
      // For WorldMap (non-persistent mode): use updateVisibleHexes with large window
      // This simulates having many hexes in the render window
      this.interactiveHexManager.updateVisibleHexes(centerHex.row, centerHex.col, gridSize, gridSize);
    }

    const duration = PerformanceMonitor.end("simulateHexExploration");
    console.log(`Simulated ${hexCount} hexes (${gridSize}x${gridSize} grid) in ${duration.toFixed(2)}ms`);

    // Log matrix pool stats
    const matrixStats = MatrixPool.getInstance().getStats();
    console.log(
      `Matrix Pool: ${matrixStats.inUse} in use, ${matrixStats.totalAllocated} allocated (${matrixStats.memoryEstimateMB.toFixed(2)}MB)`,
    );
  }

  /**
   * Clear simulated hex exploration
   */
  protected clearHexSimulation(): void {
    console.log("Clearing hex simulation...");
    PerformanceMonitor.setSimulatedHexCount(0);
    PerformanceMonitor.setSimulating(false);
    this.interactiveHexManager.clearHexes();
  }

  private setupGroundMeshGUI(): void {
    if (!this.GUIFolder) {
      return;
    }

    const groundMeshFolder = this.GUIFolder.addFolder("Ground Mesh");
    groundMeshFolder.add(this.groundMesh.material, "metalness", 0, 1, 0.01).name("Metalness");
    groundMeshFolder.add(this.groundMesh.material, "roughness", 0, 1, 0.01).name("Roughness");
    groundMeshFolder.close();
  }

  public getScene() {
    return this.scene;
  }

  public getInteractionOverlayScene() {
    return this.interactionOverlayScene;
  }

  public getCamera() {
    return this.camera;
  }

  public getTerrainSurface(): TerrainSurface {
    return FLAT_TERRAIN_SURFACE;
  }

  public getGroundLights(): GroundLights | null {
    return null;
  }

  public setEnvironment(texture: Texture, intensity: number = 1) {
    this.scene.environment = texture;
    this.scene.environmentIntensity = intensity;
  }

  public closeNavigationViews() {
    this.state.setLeftNavigationView(LeftView.None);
  }

  public applyRenderVisualProfile(features: RenderVisualProfile): void {
    const shadowsEnabledChanged = this.shadowsEnabled !== features.shadows;
    this.shadowsEnabled = features.shadows;
    if (features.shadowMapSize > 0) {
      this.shadowMapSize = features.shadowMapSize;
    }

    const nextFogEnabled = this.sceneName !== SceneName.WorldMap && !IS_FLAT_MODE && features.pixelRatio > 1;
    if (nextFogEnabled !== this.fogVisualsEnabled) {
      this.fogVisualsEnabled = nextFogEnabled;
      if (!this.fogVisualsEnabled) {
        this.scene.fog = null;
      }
    }

    if (this.mainDirectionalLight) {
      // The fixed visual profile is the only input allowed to change light topology; the
      // per-view part rides the intensity uniform (no shader rebuilds).
      this.mainDirectionalLight.castShadow = this.shadowsEnabled;
      this.setMainDirectionalShadowActive(this.shadowsEnabled && this.currentCameraView !== CameraView.Far);
      if (this.shadowMapSize > 0) {
        this.mainDirectionalLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
      }
    }

    if (shadowsEnabledChanged) {
      this.cameraViewListeners.forEach((listener) => listener(this.currentCameraView));
    }

    const distance = this.controls.object.position.distanceTo(this.controls.target);
    this.updateFogForDistance(distance);
  }

  public isNavigationViewOpen() {
    return this.state.leftNavigationView !== LeftView.None;
  }

  /**
   * How this scene turns its hexes into drawn positions and back. The world map draws through its floating origin;
   * the local realm scene overrides this with its own building lattice, which the world origin must never move.
   */
  protected get hexSpace(): HexSpace {
    return WORLD_HEX_SPACE;
  }

  protected hashCoordinates(x: number, y: number): number {
    // Simple hash function to generate a deterministic value between 0 and 1
    const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return hash - Math.floor(hash);
  }

  getLocationCoordinates() {
    const col = this.locationManager.getCol()!;
    const row = this.locationManager.getRow()!;
    const { x, z } = this.hexSpace.positionForHex({ col, row });
    return { col, row, x, z };
  }

  public isCrossLayerFlightTarget(): boolean {
    return false;
  }

  cameraAnimate(
    newPosition: Vector3,
    newTarget: Vector3,
    transitionDuration: number,
    onFinish?: () => void,
    options?: { ease?: string },
  ) {
    const camera = this.controls.object;
    const target = this.controls.target;
    this.cameraTransitionState = resolveCameraTransitionStart(this.cameraTransitionState);
    this.takeCamera();

    const duration = transitionDuration || 2;
    const transitionToken = this.cameraTransitionState.activeToken;
    if (transitionToken === null) {
      return;
    }
    const ease = options?.ease ?? "power3.inOut";
    this.setCameraTransitionStatus("transitioning");

    this.cameraTransitionTimeline = gsap.timeline({
      onUpdate: () => {
        this.notifyControlsChanged();
      },
      onComplete: () => {
        this.cameraTransitionState = resolveCameraTransitionCompletion(this.cameraTransitionState, transitionToken);
        this.cameraTransitionTimeline = null;
        this.setCameraTransitionStatus("idle");
        endCameraMove(this.controls, cancel);
        onFinish?.();
      },
    });

    this.cameraTransitionTimeline.to(
      camera.position,
      {
        duration,
        repeat: 0,
        x: newPosition.x,
        y: newPosition.y,
        z: newPosition.z,
        ease,
      },
      0,
    );

    this.cameraTransitionTimeline.to(
      target,
      {
        duration,
        repeat: 0,
        x: newTarget.x,
        y: newTarget.y,
        z: newTarget.z,
        ease,
      },
      0,
    );
    const cancel = () => {
      if (this.cameraTransitionState.activeToken !== transitionToken) return;
      this.cameraTransitionTimeline?.kill();
      this.cameraTransitionTimeline = null;
      this.cameraTransitionState = resolveCameraTransitionCompletion(this.cameraTransitionState, transitionToken);
      this.setCameraTransitionStatus("idle");
    };
    startCameraMove(this.controls, cancel);
    return cancel;
  }

  /**
   * Puts the camera at a pose at once, as the latest of its writers: a move still under way on the shared camera,
   * whichever scene started it (the map's minimap pan as the realm view sets up), is stopped first, its scene's
   * transition closed, so it cannot carry the camera on past this pose.
   */
  protected placeCamera(position: Vector3, target: Vector3): void {
    this.takeCamera();
    this.controls.target.copy(target);
    this.controls.object.position.copy(position);
    this.notifyControlsChanged();
  }

  /**
   * Takes the shared camera for a write: its move under way stops, through the cancel of whoever started it (a claim's
   * holder included), and any stray tween.
   */
  private takeCamera(): void {
    stopCameraMove(this.controls);
    this.cameraTransitionTimeline?.kill();
    this.cameraTransitionTimeline = null;
    gsap.killTweensOf(this.controls.object.position);
    gsap.killTweensOf(this.controls.target);
  }

  public moveCameraToXYZ(x: number, y: number, z: number, duration: number = 2) {
    const newTarget = new Vector3(x, y, z);
    const target = this.controls.target;
    const pos = this.controls.object.position;
    const deltaX = newTarget.x - target.x;
    const deltaZ = newTarget.z - target.z;

    const newPosition = IS_FLAT_MODE
      ? new Vector3(newTarget.x, pos.y, newTarget.z)
      : new Vector3(pos.x + deltaX, pos.y, pos.z + deltaZ);

    if (duration) {
      this.cameraAnimate(newPosition, newTarget, duration);
    } else {
      this.placeCamera(newPosition, newTarget);
    }
  }

  /**
   * Puts a point of this scene at the centre of the map's open area (openMapArea: between the HUD's columns, under its top
   * band and above its foot, a phone's open sheet included) instead of the screen's centre, which those cover, at the
   * same zoom and angle.
   */
  protected centerOnOpenMap(point: Vector3, label: LabelOver | null = null): void {
    this.moveCameraToXYZ(point.x, point.y, point.z, 0);
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const area = openMapArea(viewport);
    this.camera.updateMatrixWorld();
    const aimedAt = heightClearOfTop(area, label ? this.reachOver(point, label, viewport.height) : 0);
    const aim = new Vector2((area.left + area.right) / viewport.width - 1, 1 - (2 * aimedAt) / viewport.height);
    const raycaster = new Raycaster();
    raycaster.setFromCamera(aim, this.camera);
    const ground = raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -point.y), new Vector3());
    if (!ground) return;
    // The ground now under the open area's centre is where the point should be: move by the difference.
    this.moveCameraToXYZ(2 * point.x - ground.x, point.y, 2 * point.z - ground.z, 0);
  }

  private reachOver(point: Vector3, { foot, height }: LabelOver, viewportHeight: number): number {
    const rise = foot.clone().project(this.camera).y - point.clone().project(this.camera).y;
    return (rise * viewportHeight) / 2 + height;
  }

  /**
   * Moves the camera onto one of this scene's own hexes, keeping its view angle. The world map takes map positions
   * instead (moveCameraToMapPosition).
   */
  protected moveCameraToColRow(col: number, row: number, duration: number = 2) {
    const { x, y, z } = this.hexSpace.positionForHex({ col, row });
    this.moveCameraToXYZ(x, y, z, duration);
  }

  public getCameraTargetPosition(): Vector3 {
    return this.controls.target.clone();
  }

  public getCameraTargetHex(): HexPosition {
    return this.hexSpace.hexForPosition(this.controls.target);
  }

  private createGroundMesh() {
    const metalness = 0;
    const roughness = 0.66;

    const geometry = new PlaneGeometry(2668, 1390.35);
    const material = new MeshStandardMaterial({
      color: new Color(0x35445d),
      metalness: metalness,
      roughness: roughness,
      side: DoubleSide,
    });

    const mesh = new Mesh(geometry, material);
    mesh.rotation.set(Math.PI / 2, 0, Math.PI);
    const { x, z } = this.hexSpace.positionForHex({ col: 185, row: 150 });
    mesh.position.set(x, -0.05, z);
    mesh.receiveShadow = false;
    // disable raycast
    mesh.raycast = () => {};

    this.scene.add(mesh);
    this.groundMesh = mesh;
    this.groundMeshTexture = null;
    this.setupGroundMeshGUI();
  }

  private updateShadowRefresh(deltaTime: number): void {
    if (!this.mainDirectionalLight?.castShadow) {
      return;
    }

    fitSunShadowToView(this.mainDirectionalLight, this.camera);
    const { position, target, shadow } = this.mainDirectionalLight;
    this.shadowRefreshPolicy.observeSun([
      position.x,
      position.y,
      position.z,
      target.position.x,
      target.position.y,
      target.position.z,
      shadow.camera.left,
      shadow.camera.right,
      shadow.camera.top,
      shadow.camera.bottom,
    ]);
    if (this.shadowRefreshPolicy.consumeRefresh(deltaTime * 1000)) {
      this.mainDirectionalLight.shadow.needsUpdate = true;
    }
  }

  /**
   * The burst primitive (design §3.11): a dust burst at a world point, sized by the moment's intensity and halved when
   * the moment keeps repeating. Reduced motion plays no particles.
   */
  protected playBurst(position: Vector3, moment: string, intensity: Intensity): void {
    if (useWorldAppearanceStore.getState().reducedMotion) return;
    const count = burstParticles(intensity, momentSpeed(moment, intensity, Date.now()));
    this.worldFx.emit({ kind: "burst", count, position, seed: Date.now() >>> 0 });
  }

  protected playPowerUp(position: Vector3): void {
    if (useWorldAppearanceStore.getState().reducedMotion) return;
    this.worldFx.emit({ kind: "power-up", position });
  }

  protected playBlow(blow: Blow): void {
    if (useWorldAppearanceStore.getState().reducedMotion) return;
    this.worldFx.emit(blowCue(blow));
  }

  protected atmosphereEnvironment(): AtmosphereEnvironment {
    return "world";
  }

  update(deltaTime: number): void {
    PerformanceMonitor.recordFrame();
    PerformanceMonitor.begin("scene.update");
    this.visibilityManager?.beginFrame();
    this.bolts?.update(this.animationsPaused ? undefined : this.weatherAtmosphereState?.strike);

    if (this.animationsPaused) {
      this.worldAtmosphereController.update(this.frozenCycleProgress, this.controls.target, {
        snap: true,
        environment: this.atmosphereEnvironment(),
      });
      this.updateLights();
      this.updateShadowRefresh(deltaTime);
      PerformanceMonitor.end("scene.update");
      return;
    }

    PerformanceMonitor.begin("interactiveHexManager.update");
    this.interactiveHexManager.update(deltaTime);
    PerformanceMonitor.end("interactiveHexManager.update");

    this.updateLights();
    this.rainEffect.update(deltaTime, this.controls.target, this.weatherAtmosphereState);
    this.worldFx.update(deltaTime);

    if (this.shouldEnableStormEffects()) {
      this.updateStormEffects();
    }

    this.updateShadowRefresh(deltaTime);
    this.getGroundLights()?.burnDown(deltaTime);
    this.getGroundLights()?.follow(this.controls.target.x, this.controls.target.z);

    PerformanceMonitor.end("scene.update");
  }

  public getWeatherAtmosphereState(): Readonly<WeatherState> | undefined {
    return this.weatherAtmosphereState;
  }

  public setWeatherAtmosphereState(state?: WeatherState): void {
    this.weatherAtmosphereState = state ? { ...state } : undefined;
  }

  protected getAnimationDistanceForView(): number {
    switch (this.currentCameraView) {
      case CameraView.Close:
        return this.animationDistanceThreshold;
      case CameraView.Medium:
        return this.animationDistanceThreshold * 0.85;
      case CameraView.Far:
        return this.animationDistanceThreshold * 0.6;
      default:
        return this.animationDistanceThreshold;
    }
  }

  protected getAnimationVisibilityContext(): AnimationVisibilityContext | undefined {
    this.animationCameraTarget.copy(this.controls.target);

    if (!this.animationVisibilityContext) {
      this.animationVisibilityContext = {
        visibilityManager: this.visibilityManager,
        cameraPosition: this.animationCameraTarget,
        maxDistance: this.getAnimationDistanceForView(), // View-scaled threshold
      };
    } else {
      this.animationVisibilityContext.visibilityManager = this.visibilityManager;
      this.animationVisibilityContext.maxDistance = this.getAnimationDistanceForView();
    }

    return this.animationVisibilityContext;
  }

  private updateLights = throttle(() => {
    // Only manually update lights if the atmosphere controller is not managing them
    if (this.mainDirectionalLight && !this.worldAtmosphereController?.params?.enabled) {
      placeKeyLight(
        this.controls.target,
        this.mainDirectionalLight.position,
        this.mainDirectionalLight.target.position,
      );
      this.mainDirectionalLight.target.updateMatrixWorld();
    }
    if (this.lightHelper) this.lightHelper.update();
  }, 30);

  private updateStormEffects(): void {
    const cycleProgress = this.state.cycleProgress || 0;

    // Update world atmosphere with camera target for proper light positioning
    const cameraTarget = this.controls.target;
    const override = this.state.debugCycleProgressOverride;
    this.worldAtmosphereController.update(cycleProgress, cameraTarget, {
      snap: override !== null || override !== this.lastCycleOverride,
      environment: this.atmosphereEnvironment(),
      baned: this.state.dayBaned,
    });
    this.lastCycleOverride = override;

    const weatherState = this.weatherAtmosphereState;
    const stormDepth = weatherState ? Math.max(weatherState.intensity, weatherState.stormIntensity) : 0;
    const skyDarkness = weatherState?.skyDarkness ?? 0;
    const fogDensity = weatherState?.fogDensity ?? 0;
    const sunOcclusion = weatherState?.sunOcclusion ?? 0;

    if (stormDepth > 0.001) {
      this.worldAtmosphereController.applyWeatherModulation(
        skyDarkness,
        fogDensity,
        sunOcclusion,
        weatherState?.ambientBoost ?? 0,
      );
    }
  }

  protected shouldEnableStormEffects(): boolean {
    // Override this method in child classes to control storm effects
    return true;
  }

  protected shouldCreateGroundMesh(): boolean {
    return true;
  }

  // Abstract methods
  public destroy(): void {
    this.disposeStateSyncSubscription();

    // Dispose of ground mesh
    if (this.groundMesh) {
      this.scene.remove(this.groundMesh);
      this.groundMesh.geometry.dispose();
      if (Array.isArray(this.groundMesh.material)) {
        this.groundMesh.material.forEach((m) => m.dispose());
      } else {
        this.groundMesh.material.dispose();
      }
      // @ts-ignore
      this.groundMesh = null;
    }

    // Dispose of ground mesh texture (MeshStandardMaterial.dispose() does NOT auto-dispose textures)
    if (this.groundMeshTexture) {
      this.groundMeshTexture.dispose();
      this.groundMeshTexture = null;
    }

    // Clean up managers
    if (this.interactiveHexManager) {
      this.interactiveHexManager.destroy();
    }
    if (this.highlightHexManager) {
      this.highlightHexManager.dispose();
    }
    this.rainEffect?.dispose();
    this.bolts?.destroy();
    this.worldFx?.dispose();

    if (this.worldAtmosphereController) {
      this.worldAtmosphereController.dispose();
    }
    if (this.inputManager) {
      this.inputManager.destroy();
    }

    destroyHexagonSceneOwnedManagers({
      visibilityManager: this.visibilityManager,
    });

    // Clean up shortcuts
    if (this.shortcutManager) {
      this.shortcutManager.cleanup();
    }

    // Remove lights
    if (this.hemisphereLight) {
      this.scene.remove(this.hemisphereLight);
      // @ts-ignore
      this.hemisphereLight.dispose?.();
    }
    if (this.mainDirectionalLight) {
      this.scene.remove(this.mainDirectionalLight);
      this.scene.remove(this.mainDirectionalLight.target);
      this.mainDirectionalLight.dispose();
      if (this.mainDirectionalLight.shadow?.map) {
        this.mainDirectionalLight.shadow.map.dispose();
      }
    }
    if (this.ambientPurpleLight) {
      this.scene.remove(this.ambientPurpleLight);
      this.ambientPurpleLight.dispose();
    }

    // Clean up light helper
    if (this.lightHelper) {
      this.scene.remove(this.lightHelper);
      this.lightHelper.dispose();
    }

    // Clean up GUI folder if it exists
    if (this.GUIFolder) {
      this.GUIFolder.destroy();
    }

    // Clear listeners
    this.cameraViewListeners.clear();
    this.cameraTransitionListeners.clear();

    // Finally, clear the scene
    this.scene.clear();
    this.interactionOverlayScene.clear();
  }

  protected abstract onHexagonMouseMove(
    hex: {
      hexCoords: HexPosition;
      position: Vector3;
    } | null,
  ): void;
  protected abstract onHexagonDoubleClick(hexCoords: HexPosition): void;
  protected abstract onHexagonClick(hexCoords: HexPosition | null): void;
  protected abstract onHexagonRightClick(event: MouseEvent, hexCoords: HexPosition | null): void;

  public abstract setup(context?: SceneSetupContext): void | Promise<void>;
  public prepareWhileFlying(): void {}
  public async prepareAhead(): Promise<void> {}
  /** Resolves once the scene has something worth showing; a flight holds the outgoing frame until then. */
  public whenPresentable(): Promise<void> {
    return Promise.resolve();
  }

  private resolveDrawnFrame?: () => void;

  public onFrameRendered(): void {
    this.resolveDrawnFrame?.();
    this.resolveDrawnFrame = undefined;
  }

  protected drawWithShadows(): Promise<boolean> {
    this.mainDirectionalLight.shadow.needsUpdate = true;
    return new Promise((resolve) => {
      const framesStopped = setTimeout(() => resolve(false), FIRST_DRAW_FRAME_WAIT_MS);
      this.resolveDrawnFrame = () => {
        clearTimeout(framesStopped);
        resolve(true);
      };
    });
  }

  public abstract moveCameraToURLLocation(): void;
  public abstract onSwitchOff(nextSceneName?: SceneName): void;

  public getCurrentCameraView(): CameraView {
    return this.currentCameraView;
  }

  public getShadowsEnabled(): boolean {
    return this.shadowsEnabled;
  }

  public addCameraViewListener(listener: (view: CameraView) => void) {
    this.cameraViewListeners.add(listener);
    // Immediately notify the listener of the current view
    listener(this.currentCameraView);
  }

  public removeCameraViewListener(listener: (view: CameraView) => void) {
    this.cameraViewListeners.delete(listener);
  }

  public addCameraTransitionListener(listener: (status: CameraTransitionStatus) => void) {
    this.cameraTransitionListeners.add(listener);
    listener(this.cameraTransitionStatus);
  }

  public removeCameraTransitionListener(listener: (status: CameraTransitionStatus) => void) {
    this.cameraTransitionListeners.delete(listener);
  }

  /** The far plane and the fog follow the camera's distance, whatever moved it: a pinch, a wheel or a transition. */
  protected syncDistanceVisuals(): void {
    const distance = this.controls.object.position.distanceTo(this.controls.target);
    this.updateCameraClipPlanesForDistance(distance);
    this.updateFogForDistance(distance);
  }

  private updateCameraClipPlanesForDistance(distance: number): void {
    const minNear = 0.1;
    const maxNear = 1.5;
    const minFar = 50;
    const farMultiplier = 3.5;

    const desiredNear = Math.min(maxNear, Math.max(minNear, distance * 0.02));
    // The far plane follows the zoom distance so the whole-world view is never clipped.
    const desiredFar = Math.max(minFar, distance * farMultiplier);

    // Guard against the camera's live planes, not a scene-local cache: the camera is
    // shared across scenes, so a cache goes stale whenever another scene retunes it
    // (e.g. hexception's close zoom before a worldmap resume snaps back to Far).
    if (Math.abs(desiredNear - this.camera.near) < 0.005 && Math.abs(desiredFar - this.camera.far) < 0.5) {
      return;
    }

    this.camera.near = desiredNear;
    this.camera.far = desiredFar;
    this.camera.updateProjectionMatrix();
  }

  private updateFogForDistance(distance: number): void {
    if (!this.fogVisualsEnabled || !this.fogEnabledByUser) {
      if (this.scene.fog) {
        this.scene.fog = null;
      }
      return;
    }

    if (!this.scene.fog) {
      this.scene.fog = this.fog;
    }

    // Fog starts just beyond the camera target and swallows the far plane, at every zoom distance.
    const desiredNear = Math.max(FOG_CONFIG.near, distance * 1.35);
    const desiredFar = Math.max(desiredNear + 1, Math.min(this.camera.far, distance * 3.1));

    if (Math.abs(desiredNear - this.fog.near) < 0.5 && Math.abs(desiredFar - this.fog.far) < 0.5) {
      return;
    }

    this.fog.near = desiredNear;
    this.fog.far = desiredFar;
  }

  protected get sunShadowStrength(): number {
    return 1;
  }

  /**
   * Fade/freeze the main shadow WITHOUT touching light topology. Toggling
   * `castShadow` on the light invalidates every material's shader graph — a
   * multi-second whole-scene rebuild on zoom transitions. `shadow.intensity`
   * is a live uniform in the node renderer, and freezing `autoUpdate` skips
   * the shadow-map render while faded.
   */
  protected setMainDirectionalShadowActive(active: boolean): void {
    if (!this.mainDirectionalLight) {
      return;
    }
    const shadow = this.mainDirectionalLight.shadow;
    shadow.intensity = active ? this.sunShadowStrength : 0;
    shadow.autoUpdate = false;
    if (active) shadow.needsUpdate = true;
  }

  private applyResolvedCameraView(view: CameraView): void {
    if (!this.mainDirectionalLight) {
      return;
    }

    if (this.sceneName === SceneName.WorldMap) {
      return;
    }

    // castShadow stays pinned to the visual profile (rare changes only) —
    // per-view shadow presence is expressed through the intensity uniform.
    this.mainDirectionalLight.castShadow = this.shadowsEnabled;
    switch (view) {
      case CameraView.Close:
      case CameraView.Medium:
        this.setMainDirectionalShadowActive(this.shadowsEnabled);
        break;
      case CameraView.Far:
        this.setMainDirectionalShadowActive(false);
        break;
    }
  }

  protected syncResolvedCameraViewFromDistance(distance: number): void {
    const nextView = resolveWorldmapZoomBand({
      currentBand: this.currentCameraView,
      distance,
    });
    if (nextView === this.currentCameraView) {
      return;
    }

    this.currentCameraView = nextView;
    runWithFrameWorkOwner("zoom:camera-view", () => {
      this.applyResolvedCameraView(nextView);
    });
    // Listeners carry their own owner markers (the worldmap fan-out splits
    // into terrain-detail / shadows / overlays) so the band-flip cost is
    // attributable per surface, not as one blob.
    this.cameraViewListeners.forEach((listener) => listener(nextView));
  }

  protected isCameraTransitionInProgress(): boolean {
    return this.cameraTransitionStatus === "transitioning";
  }

  private setCameraTransitionStatus(status: CameraTransitionStatus): void {
    if (this.cameraTransitionStatus === status) {
      return;
    }

    this.cameraTransitionStatus = status;
    this.cameraTransitionListeners.forEach((listener) => listener(status));
  }
}

const isTouch = (event: MouseEvent): boolean => (event as PointerEvent).pointerType === "touch";
