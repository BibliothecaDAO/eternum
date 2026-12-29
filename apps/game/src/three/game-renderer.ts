import { configManager } from "@bibliothecadao/eternum";
import { resetGameEnd } from "./effects/endgame/state";
import { mistRolls, useDayEndStore } from "@/hooks/store/use-day-end-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { DEV_MODE_ENABLED } from "@/utils/dev-mode";
import { GRAPHICS_DEV_GUI_ENABLED, createGraphicsGuiLifetime, createGuiFolder } from "@/three/utils/gui-manager";
import { IS_MOBILE } from "@/ui/config";
import type { GameClientSetup as SetupResult } from "@bibliothecadao/eternum/game-client";
import { countFrame, pauseFrameCount, reportVisitOnLeave } from "@/observability/visit-report";
import { recordGameEntryDuration } from "@/ui/layouts/game-entry-timeline";
import { trackGuiFolder, type TrackableGuiFolder } from "./utils/gui-folder-lifecycle";
import {
  createRendererFrameFailureCircuit,
  runRendererAnimationTick,
  type RendererFrameFailureCircuit,
} from "./renderer-animation-runtime";
import { resizeRendererDisplay } from "./renderer-display-runtime";
import { type RendererSurfaceLike } from "./renderer-backend";
import { type AppScreen, openAppScreen } from "./app-screen";
import { createRendererFoundationRuntime } from "./renderer-foundation-runtime";
import { runRendererFrame } from "./renderer-frame-runtime";
import { discardGpuBackendFrame, startGpuBackendFrame } from "./gpu-backend-hot-path-instrumentation";
import type { RendererInteractionRuntime } from "./renderer-interaction-runtime";
import { settledRenderProfile } from "./render-profile";
import { prepareGameRendererScenes } from "./renderer-scene-orchestration";
import { destroyRendererRuntime } from "./renderer-destroy-runtime";
import { bootstrapRendererStartupRuntime } from "./renderer-startup-runtime";
import { resolveRendererRouteSceneFromHref } from "./renderer-route-runtime";
import type { RendererSessionRuntime } from "./renderer-session-runtime";
import type { RendererSupportRuntimeRegistry } from "./renderer-support-runtime-registry";
import { createGameRendererRuntimeAssembly, type GameRendererRuntimeState } from "./game-renderer-runtime-assembly";
import { getRendererDiagnosticActiveMode } from "./renderer-diagnostics";
import { reportRendererFrameFailure } from "./renderer-failure-reporting";
import type { SceneManager } from "@/three/scene-manager";
import type HUDScene from "@/three/scenes/hud-scene";
import type HexceptionScene from "@/three/scenes/hexception";
import type WorldmapScene from "@/three/scenes/worldmap";
import type { TransitionManager } from "@/three/managers/transition-manager";
import { createPipelineCompiler } from "@/three/pipeline-compiler";

const GRAPHICS_DEV_ENABLED = DEV_MODE_ENABLED;

export default class GameRenderer {
  private readonly sessionRuntime: RendererSessionRuntime<HUDScene>;
  private readonly supportRuntimeRegistry: RendererSupportRuntimeRegistry;
  private screen?: AppScreen;
  private renderer!: RendererSurfaceLike;
  private interactionRuntime!: RendererInteractionRuntime;
  private camera!: RendererInteractionRuntime["camera"];
  private readonly pipelineCompiler = createPipelineCompiler({
    getRenderer: () => this.screen?.compiler,
    getCamera: () => this.camera,
  });
  private raycaster!: RendererInteractionRuntime["raycaster"];
  private mouse!: RendererInteractionRuntime["pointer"];
  private controls!: NonNullable<RendererInteractionRuntime["controls"]>;

  // Components
  private transitionManager!: TransitionManager;

  // Scenes
  private worldmapScene!: WorldmapScene;
  private hexceptionScene!: HexceptionScene;
  private hudScene!: HUDScene;

  private lastTime: number = 0;
  private lastFrameTime: number = 0;
  private animationFrameHandle: number | null = null;
  private isAnimationLoopRunning = false;
  private game: SetupResult;
  private sceneManager!: SceneManager;
  private guiFolders: TrackableGuiFolder[] = [];
  private readonly graphicsGui = createGraphicsGuiLifetime();
  private readonly isMobileDevice = IS_MOBILE;
  private readonly screenTaken: Promise<void>;
  private rendererFrameFailureCircuit?: RendererFrameFailureCircuit;
  private readonly handleWindowResize = () => this.onWindowResize();

  constructor(
    gameContext: SetupResult,
    private readonly wantsLessMotion: () => boolean,
  ) {
    this.game = gameContext;

    const runtimeAssembly = createGameRendererRuntimeAssembly({
      addWindowListener: (type, listener) => window.addEventListener(type, listener),
      createFolder: (name) => trackGuiFolder(this.guiFolders, createGuiFolder(name)),
      isGraphicsDevEnabled: !!GRAPHICS_DEV_ENABLED,
      isMobileDevice: this.isMobileDevice,
      ownPage: (owns) => this.ownPage(owns),
      rendererOwner: this,
      resolveRuntimeState: () => this.resolveRuntimeState(),
      windowObject: window,
      windowResizeListener: this.handleWindowResize,
    });
    this.supportRuntimeRegistry = runtimeAssembly.supportRuntimeRegistry;
    this.sessionRuntime = runtimeAssembly.sessionRuntime;
    reportVisitOnLeave(this.isMobileDevice);
    this.screenTaken = this.takeScreen();
    // The handshake overlaps world sync; initScene still receives any initialization failure.
    void this.screenTaken.catch(() => undefined);
    this.initializeFoundationRuntime();
  }

  private resolveRuntimeState(): GameRendererRuntimeState {
    return {
      display: this.screen?.matchDisplay,
      controls: this.controls,
      hexceptionScene: this.hexceptionScene,
      hudScene: this.hudScene,
      renderer: this.renderer,
      sceneManager: this.sceneManager,
      transitionManager: this.transitionManager,
      worldmapScene: this.worldmapScene,
    };
  }

  private initializeFoundationRuntime() {
    const foundationRuntime = createRendererFoundationRuntime();

    this.interactionRuntime = foundationRuntime.interactionRuntime;
    this.camera = foundationRuntime.camera;
    this.raycaster = foundationRuntime.raycaster;
    this.mouse = foundationRuntime.pointer;
  }

  private async takeScreen(): Promise<void> {
    const screen = await openAppScreen(this.isMobileDevice, this.wantsLessMotion);
    if (this.isDestroyed) return;
    this.screen = screen;
    this.renderer = screen.renderer;
  }

  private hasPreparedRendererScenes(): boolean {
    return Boolean(this.sceneManager && this.worldmapScene && this.hexceptionScene && this.hudScene);
  }

  initStats() {
    this.sessionRuntime.initializeMonitoring();
  }

  // Stats Recording — delegated to StatsRecorder
  public startStatsRecording() {
    this.sessionRuntime.startStatsRecording();
  }

  public stopStatsRecording() {
    return this.sessionRuntime.stopStatsRecording();
  }

  public exportStatsRecording() {
    this.sessionRuntime.exportStatsRecording();
  }

  async initScene() {
    // Each `recordGameEntryDuration` call below surfaces in the boot debug
    // panel as `renderer-init-<step>` so a slow cold-reload pinpoints the
    // exact sub-step (backend handshake vs scene construction vs HUD vs
    // animate kickoff) instead of being hidden inside the `renderer-init`
    // aggregate.
    const backendStart = performance.now();
    await Promise.all([this.screenTaken, this.graphicsGui.ready]);
    recordGameEntryDuration("renderer-init-backend-await", performance.now() - backendStart);

    if (this.isDestroyed) {
      return;
    }
    if (GRAPHICS_DEV_GUI_ENABLED) {
      await this.supportRuntimeRegistry.getControlBridge().setupGuiControls(() => !this.isDestroyed);
    }
    if (this.isDestroyed) return;
    this.sessionRuntime.startListeners();
    const initialSceneName = resolveRendererRouteSceneFromHref({
      href: window.location.href,
    });

    const measure = (label: string, fn: () => void) => {
      const start = performance.now();
      fn();
      recordGameEntryDuration(`renderer-init-${label}`, performance.now() - start);
    };

    bootstrapRendererStartupRuntime({
      animate: () => measure("animate-start", () => this.animate()),
      attachInteractionRuntime: () => measure("attach-interaction", () => this.attachInteractionRuntime()),
      initializeHudScene: () =>
        measure("hud-scene", () => {
          this.hudScene = this.sessionRuntime.createHudScene();
        }),
      initialSceneName,
      isDestroyed: this.isDestroyed,
      prepareScenes: () => measure("prepare-scenes", () => this.prepareScenes()),
      syncRouteFromLocation: () => measure("sync-route", () => this.sessionRuntime.syncRouteFromLocation()),
    });
  }

  private attachInteractionRuntime() {
    if (!this.interactionRuntime) {
      this.initializeFoundationRuntime();
    }

    this.interactionRuntime.attachSurface(this.renderer.domElement);
    if (!this.interactionRuntime.controls) {
      throw new Error("GameRenderer: Failed to attach renderer interaction runtime");
    }

    this.controls = this.interactionRuntime.controls;
  }

  prepareScenes() {
    prepareGameRendererScenes({
      applySceneRegistry: (registry) => this.assignRendererSceneRegistry(registry),
      controls: this.controls,
      game: this.game,
      effectsBridgeRuntime: this.supportRuntimeRegistry.ensureEffectsBridge(),
      inputSurface: this.renderer.domElement,
      compilePipelines: this.pipelineCompiler,
      mouse: this.mouse,
      renderVisuals: settledRenderProfile().visuals,
      raycaster: this.raycaster,
    });
  }

  private assignRendererSceneRegistry(input: {
    hexceptionScene: HexceptionScene;
    sceneManager: SceneManager;
    transitionManager: TransitionManager;
    worldmapScene: WorldmapScene;
  }) {
    this.transitionManager = input.transitionManager;
    this.sceneManager = input.sceneManager;
    this.worldmapScene = input.worldmapScene;
    this.hexceptionScene = input.hexceptionScene;
  }

  onWindowResize() {
    resizeRendererDisplay({
      display: this.screen!.matchDisplay,
      camera: this.camera,
      getContainer: () => document.getElementById("three-container"),
      hudScene: this.hudScene,
      windowHeight: window.innerHeight,
      windowWidth: window.innerWidth,
    });
    // The realm view fits its farthest zoom to the screen's shape: a phone turned there refits it at once.
    this.hexceptionScene?.followScreenShape();
  }

  animate() {
    if (this.isAnimationLoopRunning) {
      return;
    }

    this.isAnimationLoopRunning = true;
    this.runAnimationFrame(performance.now());
  }

  private runAnimationFrame(frameTime: number): void {
    const shouldStopAnimationLoop = this.shouldStopAnimationLoop();
    if (!shouldStopAnimationLoop) {
      startGpuBackendFrame();
    }

    const timing = runRendererAnimationTick({
      getCurrentTime: () => frameTime,
      getCycleProgress: () => useUIStore.getState().cycleProgress || 0,
      isDestroyed: shouldStopAnimationLoop,
      lastTime: this.lastTime,
      lastFrameTime: this.lastFrameTime,
      logDestroyed: (message) => {
        if (this.isDestroyed) {
          console.warn(message);
        }
      },
      onFrameError: (error) => this.handleRendererFrameError(error),
      onFrameSuccess: () => this.getRendererFrameFailureCircuit().recordSuccess(),
      renderFrame: ({ currentTime, cycleProgress, deltaTime }) => {
        const sceneName = this.sceneManager?.getRenderingScene();
        const rendered = runRendererFrame({
          display: this.screen!.matchDisplay,
          camera: this.camera,
          captureStatsSample: () => this.sessionRuntime.captureStatsSample(),
          currentScene: sceneName,
          reducedMotion: this.wantsLessMotion(),
          gameEnd: {
            gameId: configManager.getActiveGameId(),
            // The game end's veil also rolls at a Frontier day's end, from the turn until the screen is black.
            ended:
              (configManager.isGameOver() && configManager.raceWinner() === null) ||
              mistRolls(useDayEndStore.getState()),
          },
          currentTime,
          cycleProgress,
          deltaTime,
          hexceptionScene: this.hexceptionScene,
          hudScene: this.hudScene,
          worldmapScene: this.worldmapScene,
        });

        if (rendered) countFrame(currentTime);
        if (rendered && sceneName) this.transitionManager.onFrameRendered(this.renderer.domElement, sceneName);
        return rendered;
      },
      requestNextFrame: () => this.scheduleNextAnimationFrame(),
      updateControls: () => {
        this.controls?.update();
      },
      updateStatsPanel: () => this.sessionRuntime.updateStatsPanel(),
    });
    this.lastTime = timing.lastTime;
    this.lastFrameTime = timing.lastFrameTime;

    if (shouldStopAnimationLoop) {
      this.stopAnimationLoop();
    }
  }

  private scheduleNextAnimationFrame(): void {
    if (!this.isAnimationLoopRunning || typeof this.animationFrameHandle === "number") {
      return;
    }

    this.animationFrameHandle = requestAnimationFrame((frameTime) => {
      this.animationFrameHandle = null;
      if (this.isAnimationLoopRunning) {
        this.runAnimationFrame(frameTime);
      }
    });
  }

  private stopAnimationLoop(): void {
    if (typeof this.animationFrameHandle === "number") {
      cancelAnimationFrame(this.animationFrameHandle);
      this.animationFrameHandle = null;
    }
    this.isAnimationLoopRunning = false;
    pauseFrameCount();
  }

  private handleRendererFrameError(error: unknown): void {
    discardGpuBackendFrame();
    const failure = this.getRendererFrameFailureCircuit().recordFailure(error);
    if (!failure.shouldReport) {
      return;
    }

    reportRendererFrameFailure(error, {
      activeMode: getRendererDiagnosticActiveMode(),
      repeatCount: failure.repeatCount,
      sceneName: this.sceneManager?.getCurrentScene(),
    });
  }

  private getRendererFrameFailureCircuit(): RendererFrameFailureCircuit {
    this.rendererFrameFailureCircuit ??= createRendererFrameFailureCircuit();
    return this.rendererFrameFailureCircuit;
  }

  private isDestroyed = false;

  private shouldStopAnimationLoop(): boolean {
    return this.isDestroyed || this.screen?.isLost || this.isOffPage;
  }

  private isOffPage = false;

  /**
   * The page is the renderer's only inside a match (the route runtime decides). Off it, the canvas leaves the
   * document's flow, so no app page draws the game under its own content, and the loop stops; back on it, both return.
   */
  private ownPage(owns: boolean): void {
    this.isOffPage = !owns;
    this.screen?.standMatch(owns);
    if (owns && !this.isDestroyed) this.animate();
  }

  public destroy(): void {
    // Prevent multiple destroy calls
    if (this.isDestroyed) {
      console.warn("GameRenderer already destroyed, skipping cleanup");
      return;
    }
    resetGameEnd();

    this.isDestroyed = true;
    this.stopAnimationLoop();
    discardGpuBackendFrame();

    this.screen?.standMatch(false);
    destroyRendererRuntime({
      controls: this.controls,
      effectsBridgeRuntime: this.supportRuntimeRegistry.getEffectsBridge(),
      guiFolders: this.guiFolders ?? [],
      handleWindowResize: this.handleWindowResize,
      interactionRuntime: this.interactionRuntime,
      monitoringRuntime: this.supportRuntimeRegistry.getMonitoring(),
      removeWindowListener: (type, listener) => window.removeEventListener(type, listener),
      routeRuntime: this.supportRuntimeRegistry.getRoute(),
      scenes: {
        hexceptionScene: this.hexceptionScene,
        hudScene: this.hudScene,
        worldmapScene: this.worldmapScene,
      },
      transitionManager: this.transitionManager,
    });
    this.graphicsGui.dispose();
  }
}
