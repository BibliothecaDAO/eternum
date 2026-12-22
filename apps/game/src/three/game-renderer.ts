import { configManager } from "@bibliothecadao/eternum";
import { resetGameEnd } from "./effects/endgame/state";
import { mistRolls, useDayEndStore } from "@/hooks/store/use-day-end-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { DEV_MODE_ENABLED } from "@/utils/dev-mode";
import { GRAPHICS_DEV_GUI_ENABLED, createGraphicsGuiLifetime, createGuiFolder } from "@/three/utils/gui-manager";
import { IS_MOBILE } from "@/ui/config";
import type { GameClientSetup as SetupResult } from "@bibliothecadao/eternum/game-client";
import { env } from "../../env";
import { countFrame, pauseFrameCount, reportVisitOnLeave } from "@/observability/visit-report";
import { recordGameEntryDuration } from "@/ui/layouts/game-entry-timeline";
import { configureGltfTextureSupport } from "./utils/";
import { trackGuiFolder, type TrackableGuiFolder } from "./utils/gui-folder-lifecycle";
import {
  createRendererFrameFailureCircuit,
  runRendererAnimationTick,
  type RendererFrameFailureCircuit,
} from "./renderer-animation-runtime";
import { resolveRendererTargetPixelRatio, resizeRendererDisplay } from "./renderer-display-runtime";
import { type RendererSurfaceLike } from "./renderer-backend";
import { initializeRendererBackendRuntime } from "./renderer-backend-runtime";
import { rebootAfterDeviceLoss } from "./renderer-device-loss-recovery";
import { createRendererFoundationRuntime } from "./renderer-foundation-runtime";
import { runRendererFrame } from "./renderer-frame-runtime";
import { discardGpuBackendFrame, startGpuBackendFrame } from "./gpu-backend-hot-path-instrumentation";
import type { RendererInteractionRuntime } from "./renderer-interaction-runtime";
import type { RendererLabelRuntime } from "./renderer-label-runtime";
import { settleGraphics, settledRenderProfile } from "./render-profile";
import { prepareGameRendererScenes } from "./renderer-scene-orchestration";
import { destroyRendererRuntime } from "./renderer-destroy-runtime";
import { bootstrapRendererStartupRuntime } from "./renderer-startup-runtime";
import { resolveRendererRouteSceneFromHref } from "./renderer-route-runtime";
import type { RendererSessionRuntime } from "./renderer-session-runtime";
import type { RendererSupportRuntimeRegistry } from "./renderer-support-runtime-registry";
import type { RendererBackend, RendererDeviceLostEvent } from "./renderer-backend";
import { createGameRendererRuntimeAssembly, type GameRendererRuntimeState } from "./game-renderer-runtime-assembly";
import { getRendererDiagnosticActiveMode } from "./renderer-diagnostics";
import {
  reportRendererDeviceLoss,
  reportRendererFrameFailure,
  reportRendererRecoveryFailure,
} from "./renderer-failure-reporting";
import type { SceneManager } from "@/three/scene-manager";
import type HUDScene from "@/three/scenes/hud-scene";
import type HexceptionScene from "@/three/scenes/hexception";
import type WorldmapScene from "@/three/scenes/worldmap";
import type { TransitionManager } from "@/three/managers/transition-manager";
import { createPipelineCompiler } from "@/three/pipeline-compiler";
import { GameInterface } from "@/three/game-ui/game-interface";

const GRAPHICS_DEV_ENABLED = DEV_MODE_ENABLED;

type RendererBackendRuntime = RendererBackend & { renderer: RendererSurfaceLike };
export default class GameRenderer {
  private labelRuntime!: RendererLabelRuntime;
  private readonly sessionRuntime: RendererSessionRuntime<HUDScene>;
  private readonly supportRuntimeRegistry: RendererSupportRuntimeRegistry;
  private backend!: RendererBackendRuntime;
  private renderer!: RendererSurfaceLike;
  private gameInterface!: GameInterface;
  private interactionRuntime!: RendererInteractionRuntime;
  private camera!: RendererInteractionRuntime["camera"];
  // Reads the live backend at call time: the backend can be replaced after a device loss.
  private readonly pipelineCompiler = createPipelineCompiler({
    getRenderer: () => this.gameInterface?.compiler,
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
  private backendInitializationPromise?: Promise<void>;
  private isRecoveringFromDeviceLoss = false;
  private isRendererRecoveryPaused = false;
  private rendererFrameFailureCircuit?: RendererFrameFailureCircuit;
  private readonly handleWindowResize = () => this.onWindowResize();

  constructor(gameContext: SetupResult) {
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
    this.backendInitializationPromise = this.initializeRendererBackend();
    // The handshake overlaps world sync; initScene still receives any initialization failure.
    void this.backendInitializationPromise.catch(() => undefined);
    this.initializeFoundationRuntime();
  }

  private resolveRuntimeState(): GameRendererRuntimeState {
    return {
      display: this.gameInterface,
      controls: this.controls,
      hexceptionScene: this.hexceptionScene,
      hudScene: this.hudScene,
      labelRuntime: this.labelRuntime,
      renderer: this.renderer,
      sceneManager: this.sceneManager,
      transitionManager: this.transitionManager,
      worldmapScene: this.worldmapScene,
    };
  }

  private initializeFoundationRuntime() {
    const foundationRuntime = createRendererFoundationRuntime({
      isMobileDevice: this.isMobileDevice,
      onControlsChange: () => {
        this.supportRuntimeRegistry.getControlBridge().handleInteractionChange();
      },
    });

    this.interactionRuntime = foundationRuntime.interactionRuntime;
    this.labelRuntime = foundationRuntime.labelRuntime;
    this.camera = foundationRuntime.camera;
    this.raycaster = foundationRuntime.raycaster;
    this.mouse = foundationRuntime.pointer;
  }

  private async initializeRendererBackend(): Promise<void> {
    const { backend, renderer } = await initializeRendererBackendRuntime({
      envBuildMode: env.VITE_PUBLIC_RENDERER_BUILD_MODE,
      isMobileDevice: this.isMobileDevice,
      onDeviceLost: (event) => this.handleRendererDeviceLost(event),
      pixelRatio: resolveRendererTargetPixelRatio({ devicePixelRatio: window.devicePixelRatio, cap: 1 }),
      settleGraphics,
      search: window.location.search,
    });
    if (this.isDestroyed) {
      backend.dispose();
      return;
    }
    this.backend = backend;
    this.renderer = renderer;
    this.gameInterface = new GameInterface({
      backend,
      size: { width: window.innerWidth, height: window.innerHeight },
      sceneRatio: resolveRendererTargetPixelRatio({
        devicePixelRatio: window.devicePixelRatio,
        cap: settledRenderProfile().visuals.pixelRatio,
      }),
    });
    configureGltfTextureSupport(renderer);
  }

  private handleRendererDeviceLost(event: RendererDeviceLostEvent): void {
    reportRendererDeviceLoss(event, {
      recoveryAttempted: this.canRebootAfterDeviceLoss(),
    });
    this.recoverFromRendererDeviceLoss(event);
  }

  private canRebootAfterDeviceLoss(): boolean {
    return !this.isDestroyed && !this.isRecoveringFromDeviceLoss;
  }

  private recoverFromRendererDeviceLoss(event: RendererDeviceLostEvent): void {
    if (!this.canRebootAfterDeviceLoss()) return;
    this.isRecoveringFromDeviceLoss = true;
    this.isRendererRecoveryPaused = true;
    discardGpuBackendFrame();
    try {
      rebootAfterDeviceLoss(event.activeMode, window);
    } catch (error) {
      // Never resume drawing with the lost device or retry navigation in a loop.
      reportRendererRecoveryFailure(error, event.activeMode);
    }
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
    await Promise.all([this.backendInitializationPromise, this.graphicsGui.ready]);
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
      document,
      initializeHudScene: () =>
        measure("hud-scene", () => {
          this.hudScene = this.sessionRuntime.createHudScene();
        }),
      initialSceneName,
      isDestroyed: this.isDestroyed,
      prepareScenes: () => measure("prepare-scenes", () => this.prepareScenes()),
      rendererDomElement: this.renderer.domElement,
      syncRouteFromLocation: () => measure("sync-route", () => this.sessionRuntime.syncRouteFromLocation()),
      warn: (message) => console.warn(message),
    });
  }

  private attachInteractionRuntime() {
    if (!this.interactionRuntime) {
      this.initializeFoundationRuntime();
    }

    this.gameInterface.standIn(document.body);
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
      markLabelsDirty: () => this.labelRuntime?.markDirty(),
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
      display: this.gameInterface,
      camera: this.camera,
      getContainer: () => document.getElementById("three-container"),
      hudScene: this.hudScene,
      labelRuntime: this.labelRuntime,
      markLabelsDirty: () => this.supportRuntimeRegistry.getControlBridge().markLabelsDirty(),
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
    this.runAnimationFrame();
  }

  private runAnimationFrame(): void {
    const shouldStopAnimationLoop = this.shouldStopAnimationLoop();
    if (!shouldStopAnimationLoop) {
      startGpuBackendFrame();
    }

    const timing = runRendererAnimationTick({
      getCurrentTime: () => performance.now(),
      getCycleProgress: () => useUIStore.getState().cycleProgress || 0,
      isDestroyed: shouldStopAnimationLoop,
      isLabelRuntimeReady: this.labelRuntime?.isReady() ?? false,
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
          display: this.gameInterface,
          camera: this.camera,
          captureStatsSample: () => this.sessionRuntime.captureStatsSample(),
          currentScene: sceneName,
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
          labelRuntime: this.labelRuntime,
          worldmapScene: this.worldmapScene,
        });

        if (rendered) countFrame(currentTime);
        if (rendered && sceneName) this.transitionManager.onFrameRendered(this.renderer.domElement, sceneName);
        return rendered;
      },
      requestNextFrame: () => this.scheduleNextAnimationFrame(),
      targetFPS: settledRenderProfile().maxFps,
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

    this.animationFrameHandle = requestAnimationFrame(() => {
      this.animationFrameHandle = null;
      if (this.isAnimationLoopRunning) {
        this.runAnimationFrame();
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
    return this.isDestroyed || this.isRendererRecoveryPaused || this.isOffPage;
  }

  private isOffPage = false;

  /**
   * The page is the renderer's only inside a match (the route runtime decides). Off it, the canvas leaves the
   * document's flow, so no app page draws the game under its own content, and the loop stops; back on it, both return.
   */
  private ownPage(owns: boolean): void {
    this.isOffPage = !owns;
    if (this.renderer) this.renderer.domElement.style.display = owns ? "" : "none";
    this.gameInterface?.setShown(owns);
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

    this.gameInterface?.dispose();
    destroyRendererRuntime({
      backend: this.backend,
      controls: this.controls,
      effectsBridgeRuntime: this.supportRuntimeRegistry.getEffectsBridge(),
      guiFolders: this.guiFolders ?? [],
      handleWindowResize: this.handleWindowResize,
      interactionRuntime: this.interactionRuntime,
      labelRuntime: this.labelRuntime,
      monitoringRuntime: this.supportRuntimeRegistry.getMonitoring(),
      removeWindowListener: (type, listener) => window.removeEventListener(type, listener),
      renderer: this.renderer,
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
