import { configureRendererColorOutput } from "./renderer-color-output";
import { MapFinish } from "./map-finish";
import type { WebGPURenderer } from "three/webgpu";
import { GameMapMaterialLibrary } from "./effects/game-map-material-library";
import { VERBOSE_LOGS_ENABLED, verboseLog } from "@/utils/dev-mode";

import type { RendererSurfaceLike } from "./renderer-backend";
import { markRendererDiagnosticDeviceLost, recordRendererDiagnosticUncapturedError } from "./renderer-diagnostics";
import { reportRendererValidationError } from "./renderer-failure-reporting";
import type { GraphicsDevice } from "./graphics-preferences";
import { compilesShadersSynchronously } from "./pipeline-compiler";
import {
  createRendererBackendCapabilities,
  canDraw3d,
  createRendererInitDiagnostics,
  GraphicsBlockedError,
  RendererInitTimeoutError,
  type RendererAdapterInfo,
  type RendererActiveMode,
  type RendererBackend,
  type RendererDeviceLostEvent,
  type RendererFramePipeline,
  type RendererFallbackReason,
} from "./renderer-backend";
import type { RendererBuildMode } from "./renderer-build-mode";
import { recordRendererStartupTiming } from "./perf/renderer-startup-telemetry";
import { renderRendererOverlayPasses } from "./renderer-overlay-passes";
import { instrumentGpuBackendHotPaths } from "./gpu-backend-hot-path-instrumentation";
import { ownRendererWork, type OwnedRenderer } from "./renderer-work-owners";

interface WebGPURendererSurface extends RendererSurfaceLike {
  init(): Promise<void>;
  outputBufferType?: number;
  /** Three's own report of a lost GPU, from either backend: WebGPU's lost device, WebGL's lost context. */
  onDeviceLost?: (info: RendererDeviceLostInfo) => void;
}

interface CreatedWebGPURenderer {
  renderer: WebGPURendererSurface;
}

interface InitializedRendererLane extends CreatedWebGPURenderer {
  activeMode: RendererActiveMode;
  adapterInfo?: RendererAdapterInfo;
  fallbackReason?: RendererFallbackReason;
  device?: WebGPURendererDevice;
  releaseDeviceDiagnostics: () => void;
}

interface RendererDeviceLostInfo {
  message?: string;
}

interface WebGpuDeviceUncapturedErrorEvent {
  error?: {
    message?: string;
  };
}

interface WebGPURendererDevice {
  adapterInfo?: RendererAdapterInfo;
  limits?: { maxStorageBuffersInVertexStage?: number };
  addEventListener?: (type: "uncapturederror", listener: (event: WebGpuDeviceUncapturedErrorEvent) => void) => void;
  removeEventListener?: (type: "uncapturederror", listener: (event: WebGpuDeviceUncapturedErrorEvent) => void) => void;
}

interface WebGPURendererBackendDependencies {
  createRenderer(input: {
    forceWebGL: boolean;
    isMobileDevice: boolean;
    pixelRatio: number;
    signal: AbortSignal;
  }): Promise<CreatedWebGPURenderer>;
  createFinish(renderer: RendererSurfaceLike): SceneFinish;
  now(): number;
  canDraw3d(): boolean;
}

type SceneFinish = Pick<MapFinish, "compileObjectAsync" | "render" | "dispose"> & Partial<Pick<MapFinish, "setLens">>;

interface WebGpuRendererModules {
  threeWebGPUModule: typeof import("three/webgpu");
}

async function createDefaultWebGPURenderer(input: {
  forceWebGL: boolean;
  isMobileDevice: boolean;
  pixelRatio: number;
  signal: AbortSignal;
}): Promise<CreatedWebGPURenderer> {
  const moduleImportStartedAt = performance.now();
  const { threeWebGPUModule } = await loadWebGpuRendererModules(input.signal);
  recordRendererStartupTiming("webgpu-module-import", performance.now() - moduleImportStartedAt);

  const { HalfFloatType, PCFShadowMap, UnsignedByteType, WebGPURenderer } =
    threeWebGPUModule as typeof import("three/webgpu");

  throwIfAborted(input.signal);
  const forceWebGL = input.forceWebGL;
  const rendererCreateStartedAt = performance.now();
  const renderer = new WebGPURenderer({
    forceWebGL,
    powerPreference: "high-performance",
  }) as unknown as WebGPURendererSurface & {
    library: GameMapMaterialLibrary;
  };
  renderer.library = new GameMapMaterialLibrary();

  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  configureRendererColorOutput(renderer);
  renderer.info.autoReset = false;

  if ("outputBufferType" in renderer) {
    renderer.outputBufferType = input.isMobileDevice ? UnsignedByteType : HalfFloatType;
  }
  recordRendererStartupTiming("webgpu-renderer-create", performance.now() - rendererCreateStartedAt);

  if (import.meta.env.DEV || VERBOSE_LOGS_ENABLED) {
    instrumentWebGpuBackendHotPaths(renderer);
  }

  return {
    renderer,
  };
}

// Method-level attribution remains an explicit debug/logging opt-in so the
// production frame tracker does not add wrapper overhead for ordinary players.
function instrumentWebGpuBackendHotPaths(renderer: WebGPURendererSurface): void {
  const backend = (renderer as unknown as { backend?: Record<string, unknown> }).backend;
  if (backend) {
    instrumentGpuBackendHotPaths(backend);
  }
}

function sendInstanceMatricesAsAttributes(renderer: WebGPURendererSurface): void {
  const capabilities = (
    renderer as unknown as { backend?: { capabilities?: { getUniformBufferLimit?: () => number } } }
  ).backend?.capabilities;
  if (capabilities?.getUniformBufferLimit) capabilities.getUniformBufferLimit = () => 0;
}

const defaultDependencies: WebGPURendererBackendDependencies = {
  createRenderer: createDefaultWebGPURenderer,
  createFinish: (renderer) => new MapFinish(renderer as unknown as WebGPURenderer),
  now: () => performance.now(),
  canDraw3d,
};

// Native initialization takes under 700 ms in the NVIDIA startup captures after
// removing the animated loading background. Bound a stalled driver.
const WEBGPU_BACKEND_STARTUP_TIMEOUT_MS = 3_200;
// WebGL2 has no fallback behind it. Preserve the previous ceiling as a last-resort
// stall detector instead of turning ordinary slow starts into hard bootstrap failures.
const WEBGL2_BACKEND_STARTUP_TIMEOUT_MS = 15_000;
let webGpuFrameRecoveryWarned = false;
let webGpuRendererModulesPromise: Promise<WebGpuRendererModules> | null = null;

const WEBGPU_RENDERER_BACKEND_CAPABILITIES = createRendererBackendCapabilities({
  supportsBloom: true,
  supportsChromaticAberration: false,
  supportsColorGrade: true,
  supportsEnvironmentIbl: false,
  supportsToneMappingControl: true,
  supportsVignette: true,
  supportsWideLines: false,
});

async function importWebGpuRendererModules(): Promise<WebGpuRendererModules> {
  // Let the real renderer request its adapter once; do not import the capability addon
  // whose top-level adapter await can block module evaluation.
  const threeWebGPUModule = await import("three/webgpu");
  return { threeWebGPUModule: threeWebGPUModule as typeof import("three/webgpu") };
}

async function loadWebGpuRendererModules(signal?: AbortSignal): Promise<WebGpuRendererModules> {
  throwIfAborted(signal);
  if (!webGpuRendererModulesPromise) {
    webGpuRendererModulesPromise = importWebGpuRendererModules().catch((error) => {
      webGpuRendererModulesPromise = null;
      throw error;
    });
  }

  const modules = await webGpuRendererModulesPromise;
  throwIfAborted(signal);
  return modules;
}

/** Which backend three actually built; debug renderers report it instead of re-asking the browser. */
export function resolveWebGpuRendererActiveMode(renderer: unknown): RendererActiveMode {
  const backend = (renderer as { backend?: { isWebGPUBackend?: boolean } }).backend;
  return backend?.isWebGPUBackend ? "webgpu" : "webgl2-fallback";
}

export function preloadWebGpuRendererModules(): void {
  void loadWebGpuRendererModules().catch(() => {
    // A later real renderer init will retry because the cached promise resets on failure.
  });
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return;
  }

  throw signal.reason;
}

function createWebGpuStartupTimeoutError(
  timeoutMs: number,
  timedOutMode: RendererActiveMode | null = null,
): RendererInitTimeoutError {
  return new RendererInitTimeoutError(`Renderer startup timed out after ${timeoutMs}ms`, timedOutMode);
}

function resolveWebGpuInitFailureReason(error: unknown): Exclude<RendererFallbackReason, null> {
  if (error instanceof RendererInitTimeoutError) {
    return "webgpu-init-timeout";
  }

  const errorClass = error instanceof Error && error.name ? error.name : "UnknownError";
  return `webgpu-init-error:${errorClass}`;
}

const offersCompatibilityOnly = (device: WebGPURendererDevice | undefined): boolean =>
  device?.limits?.maxStorageBuffersInVertexStage === 0;

function resolveWebGpuRendererDevice(renderer: WebGPURendererSurface): WebGPURendererDevice | undefined {
  const rendererWithBackend = renderer as WebGPURendererSurface & {
    backend?: {
      device?: WebGPURendererDevice;
    };
  };

  return rendererWithBackend.backend?.device;
}

const drawsPlain = (renderer: RendererSurfaceLike): SceneFinish => ({
  compileObjectAsync: async (object, camera, targetScene) => {
    await renderer.compileAsync?.(object, camera, targetScene);
  },
  render: (scene, camera) => renderer.render(scene, camera),
  dispose: () => {},
});

function readMaxTextureSize(renderer: RendererSurfaceLike): number | undefined {
  const { backend } = renderer as RendererSurfaceLike & {
    backend?: { device?: { limits?: { maxTextureDimension2D?: number } }; gl?: WebGL2RenderingContext };
  };
  return backend?.device?.limits?.maxTextureDimension2D ?? backend?.gl?.getParameter(backend.gl.MAX_TEXTURE_SIZE);
}

function fitPixelRatioToDevice(pixelRatio: number, width: number, height: number, maxTextureSize?: number): number {
  return maxTextureSize === undefined ? pixelRatio : Math.min(pixelRatio, maxTextureSize / Math.max(width, height, 1));
}

function resolveWebGpuAdapterInfo(device?: WebGPURendererDevice): RendererAdapterInfo | undefined {
  const adapterInfo = device?.adapterInfo;
  if (!adapterInfo) {
    return undefined;
  }

  return {
    architecture: adapterInfo.architecture ?? "",
    description: adapterInfo.description ?? "",
    isFallbackAdapter: adapterInfo.isFallbackAdapter,
    vendor: adapterInfo.vendor ?? "",
  };
}

/**
 * Watches the renderer's GPU: WebGPU's uncaptured errors, and a lost GPU on either backend. Both reach three's
 * `onDeviceLost` (WebGPU's lost device, WebGL's lost context, which a phone takes from a tab it puts in the background);
 * three's own handler still runs, so nothing draws to the lost GPU, and the game hears of it once, whichever backend lost it.
 */
function attachRendererDeviceDiagnostics(input: {
  renderer: WebGPURendererSurface;
  activeMode: RendererActiveMode;
  device?: WebGPURendererDevice;
  onDeviceLost?: (event: RendererDeviceLostEvent) => void;
}): () => void {
  let disposed = false;
  let reported = false;
  const handleUncapturedError = (event: WebGpuDeviceUncapturedErrorEvent) => {
    if (disposed) {
      return;
    }

    recordRendererDiagnosticUncapturedError(event.error?.message);
    if (reported) return;
    reported = true;
    reportRendererValidationError(event.error?.message, input.activeMode);
  };

  input.device?.addEventListener?.("uncapturederror", handleUncapturedError);
  const stopDrawing = input.renderer.onDeviceLost?.bind(input.renderer);
  input.renderer.onDeviceLost = (info) => {
    stopDrawing?.(info);
    if (disposed) {
      return;
    }

    markRendererDiagnosticDeviceLost(info.message);
    input.onDeviceLost?.({
      activeMode: input.activeMode,
      message: info.message,
    });
  };

  return () => {
    disposed = true;
    input.device?.removeEventListener?.("uncapturederror", handleUncapturedError);
  };
}

function isRecoverableWebGpuFrameError(error: unknown): boolean {
  if (!(error instanceof TypeError)) {
    return false;
  }

  return error.message.includes("depthTexture");
}

function logRecoverableWebGpuFrameError(error: TypeError): void {
  if (webGpuFrameRecoveryWarned) {
    return;
  }

  webGpuFrameRecoveryWarned = true;
  console.warn("[WebGPURendererBackend] Recovered from a transient WebGPU frame failure", error);
}

async function waitForWebGpuBackendStartup(input: {
  abortController: AbortController;
  clearTimeoutFn?: typeof clearTimeout;
  disposeCreatedRenderer: () => void;
  resolveTimedOutMode: () => RendererActiveMode | null;
  setTimeoutFn?: typeof setTimeout;
  startupPromise: Promise<InitializedRendererLane>;
  timeoutMs: number;
}): Promise<InitializedRendererLane> {
  const setTimeoutFn = input.setTimeoutFn ?? setTimeout;
  const clearTimeoutFn = input.clearTimeoutFn ?? clearTimeout;
  let timeoutError: RendererInitTimeoutError | undefined;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const guardedStartupPromise = input.startupPromise.then((lane) => {
    if (timeoutError) {
      input.disposeCreatedRenderer();
      throw timeoutError;
    }

    return lane;
  });
  void guardedStartupPromise.catch(() => {
    // The race may already have rejected on timeout. Keep late async failures contained.
  });

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeoutFn(() => {
      timeoutError = createWebGpuStartupTimeoutError(input.timeoutMs, input.resolveTimedOutMode());
      input.abortController.abort(timeoutError);
      input.disposeCreatedRenderer();
      reject(timeoutError);
    }, input.timeoutMs);
  });

  try {
    return await Promise.race([guardedStartupPromise, timeoutPromise]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeoutFn(timeoutId);
    }
  }
}

function renderMainFrameWithRecovery(
  renderer: RendererSurfaceLike,
  finish: SceneFinish,
  pipeline: RendererFramePipeline,
  sizeToWindow: () => void,
): void {
  renderer.info.reset();

  try {
    renderClearedMainScene(renderer, finish, pipeline);
    return;
  } catch (error) {
    if (!isRecoverableWebGpuFrameError(error)) {
      throw error;
    }

    recordRendererDiagnosticUncapturedError((error as TypeError).message);
    logRecoverableWebGpuFrameError(error as TypeError);
    sizeToWindow();

    try {
      renderClearedMainScene(renderer, finish, pipeline);
    } catch (retryError) {
      recordRendererDiagnosticUncapturedError(retryError instanceof Error ? retryError.message : String(retryError));
    }
  }
}

function renderClearedMainScene(
  renderer: RendererSurfaceLike,
  finish: SceneFinish,
  pipeline: RendererFramePipeline,
): void {
  const previousAutoClear = renderer.autoClear;
  renderer.autoClear = true;
  try {
    finish.render(pipeline.mainScene, pipeline.mainCamera);
  } finally {
    renderer.autoClear = previousAutoClear;
  }
}

export function createWebGPURendererBackend(
  options: {
    isMobileDevice: boolean;
    onDeviceLost?: (event: RendererDeviceLostEvent) => void;
    pixelRatio: number;
    postProcessingOn: (device: GraphicsDevice) => boolean;
    requestedMode: RendererBuildMode;
  },
  dependencies: Partial<WebGPURendererBackendDependencies> = defaultDependencies,
): RendererBackend {
  const resolvedDependencies = {
    ...defaultDependencies,
    ...dependencies,
  } satisfies WebGPURendererBackendDependencies;
  let renderer: RendererSurfaceLike | undefined;
  let finish: SceneFinish | undefined;
  let requestedPixelRatio = options.pixelRatio;
  let maxTextureSize: number | undefined;
  const sizeRenderer = (width: number, height: number) => {
    if (!renderer) return;
    renderer.setPixelRatio(fitPixelRatioToDevice(requestedPixelRatio, width, height, maxTextureSize));
    renderer.setSize(width, height);
  };
  let cleanupDeviceDiagnostics: (() => void) | undefined;

  const startRendererLane = async (forceWebGL: boolean): Promise<InitializedRendererLane> => {
    const startupTimeoutMs = forceWebGL ? WEBGL2_BACKEND_STARTUP_TIMEOUT_MS : WEBGPU_BACKEND_STARTUP_TIMEOUT_MS;
    const abortController = new AbortController();
    let createdRenderer: CreatedWebGPURenderer | undefined;
    let releaseDeviceDiagnostics: (() => void) | undefined;
    const disposeCreatedRenderer = () => {
      releaseDeviceDiagnostics?.();
      releaseDeviceDiagnostics = undefined;
      createdRenderer?.renderer.dispose();
      createdRenderer = undefined;
    };

    const startupPromise = (async (): Promise<InitializedRendererLane> => {
      createdRenderer = await resolvedDependencies.createRenderer({
        forceWebGL,
        isMobileDevice: options.isMobileDevice,
        pixelRatio: options.pixelRatio,
        signal: abortController.signal,
      });
      if (abortController.signal.aborted) {
        disposeCreatedRenderer();
        throwIfAborted(abortController.signal);
      }

      try {
        createdRenderer.renderer.setPixelRatio(options.pixelRatio);
        createdRenderer.renderer.setSize(window.innerWidth, window.innerHeight);
        const rendererInitStartedAt = resolvedDependencies.now();
        const initializingRenderer = createdRenderer.renderer;
        try {
          await initializingRenderer.init();
        } finally {
          // Adapter/device requests cannot be cancelled. Dispose again if init creates
          // GPU resources after the timeout already disposed the incomplete renderer.
          if (abortController.signal.aborted) initializingRenderer.dispose();
        }
        throwIfAborted(abortController.signal);
        recordRendererStartupTiming("webgpu-renderer-init", resolvedDependencies.now() - rendererInitStartedAt);
        sendInstanceMatricesAsAttributes(createdRenderer.renderer);
        ownRendererWork(createdRenderer.renderer as unknown as OwnedRenderer);

        const activeMode = resolveWebGpuRendererActiveMode(createdRenderer.renderer);
        const device = activeMode === "webgpu" ? resolveWebGpuRendererDevice(createdRenderer.renderer) : undefined;
        const adapterInfo = resolveWebGpuAdapterInfo(device);
        releaseDeviceDiagnostics = attachRendererDeviceDiagnostics({
          renderer: createdRenderer.renderer,
          activeMode,
          device,
          onDeviceLost: options.onDeviceLost,
        });
        return { ...createdRenderer, activeMode, adapterInfo, device, releaseDeviceDiagnostics };
      } catch (error) {
        disposeCreatedRenderer();
        throw error;
      }
    })();

    return waitForWebGpuBackendStartup({
      abortController,
      disposeCreatedRenderer,
      resolveTimedOutMode: () => (forceWebGL ? "webgl2-fallback" : "webgpu"),
      startupPromise,
      timeoutMs: startupTimeoutMs,
    });
  };

  const startWebGl2Lane = async (): Promise<InitializedRendererLane> => {
    try {
      return await startRendererLane(true);
    } catch (error) {
      if (error instanceof RendererInitTimeoutError || resolvedDependencies.canDraw3d()) throw error;
      throw new GraphicsBlockedError(error);
    }
  };

  const startRendererLaneWithWebGlFallback = async (): Promise<InitializedRendererLane> => {
    const forceWebGL = options.requestedMode === "webgpu-force-webgl";
    try {
      const lane = await (forceWebGL ? startWebGl2Lane() : startRendererLane(false));
      if (lane.activeMode === "webgpu" && offersCompatibilityOnly(lane.device)) {
        return startWebGlInstead(lane);
      }
      if (lane.activeMode === "webgpu") {
        return { ...lane, fallbackReason: null };
      }

      if (!forceWebGL) {
        return { ...lane, fallbackReason: "webgpu-silent-fallback" };
      }

      return { ...lane, fallbackReason: null };
    } catch (error) {
      if (forceWebGL) {
        throw error;
      }

      const fallbackReason = resolveWebGpuInitFailureReason(error);
      console.warn(`[WebGPURendererBackend] WebGPU init failed (${fallbackReason}); continuing on WebGL2`);
      verboseLog("[RendererDebug]", {
        error,
        event: "webgpu-init-failed",
        fallbackReason,
      });
      return { ...(await startWebGl2Lane()), fallbackReason };
    }
  };

  const startWebGlInstead = async (compatibilityLane: InitializedRendererLane): Promise<InitializedRendererLane> => {
    compatibilityLane.releaseDeviceDiagnostics();
    compatibilityLane.renderer.dispose();
    console.warn("[WebGPURendererBackend] WebGPU offers only its compatibility level here; continuing on WebGL2");
    return { ...(await startWebGl2Lane()), fallbackReason: "webgpu-compatibility-only" };
  };

  return {
    capabilities: WEBGPU_RENDERER_BACKEND_CAPABILITIES,
    get renderer() {
      return renderer;
    },
    applyRenderVisuals(input) {
      if (!renderer) {
        return;
      }

      requestedPixelRatio = input.pixelRatio;
      renderer.shadowMap.enabled = input.shadows;
      sizeRenderer(input.width, input.height);
    },
    async compileObjectAsync(object, camera, targetScene) {
      if (!finish) {
        return;
      }
      await finish.compileObjectAsync(object, camera, targetScene);
    },
    dispose() {
      cleanupDeviceDiagnostics?.();
      cleanupDeviceDiagnostics = undefined;
      finish?.dispose();
      finish = undefined;
      renderer?.dispose();
      renderer = undefined;
    },
    async initialize() {
      const startTime = resolvedDependencies.now();

      try {
        const lane = await startRendererLaneWithWebGlFallback();
        cleanupDeviceDiagnostics?.();
        cleanupDeviceDiagnostics = lane.releaseDeviceDiagnostics;
        renderer = lane.renderer;
        maxTextureSize = readMaxTextureSize(lane.renderer);
        sizeRenderer(window.innerWidth, window.innerHeight);
        const device = {
          compilesShadersSynchronously: compilesShadersSynchronously(lane.renderer),
          isPhone: options.isMobileDevice,
        };
        finish = options.postProcessingOn(device)
          ? resolvedDependencies.createFinish(lane.renderer)
          : drawsPlain(lane.renderer);

        return createRendererInitDiagnostics({
          activeMode: lane.activeMode,
          adapterInfo: lane.adapterInfo,
          buildMode: options.requestedMode,
          deviceStatus: lane.activeMode === "webgpu" && lane.device ? "ready" : undefined,
          fallbackReason: lane.fallbackReason,
          initTimeMs: resolvedDependencies.now() - startTime,
          requestedMode: options.requestedMode,
        });
      } finally {
        recordRendererStartupTiming("webgpu-backend-total", resolvedDependencies.now() - startTime);
      }
    },
    renderFrame(pipeline: RendererFramePipeline) {
      if (!renderer || !finish) return;
      const previousTarget = renderer.getRenderTarget?.();
      const previousMRT = renderer.getMRT?.();
      renderer.setRenderTarget?.(null);
      renderer.setMRT?.(null);
      try {
        renderMainFrameWithRecovery(renderer, finish, pipeline, () =>
          sizeRenderer(window.innerWidth, window.innerHeight),
        );
        renderRendererOverlayPasses(renderer, pipeline);
      } finally {
        renderer.setRenderTarget?.(previousTarget ?? null);
        renderer.setMRT?.(previousMRT ?? null);
      }
    },
    resize(width: number, height: number) {
      sizeRenderer(width, height);
    },
    setLens(lens) {
      finish?.setLens?.(lens);
    },
  };
}
