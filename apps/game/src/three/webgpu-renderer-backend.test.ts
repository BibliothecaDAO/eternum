import { PCFShadowMap } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { snapshotRendererDiagnostics, syncRendererBackendDiagnostics } from "./renderer-diagnostics";
import { GraphicsBlockedError, RendererInitTimeoutError } from "./renderer-backend";
import { getGameEntryTimelineSnapshot } from "@/ui/layouts/game-entry-timeline";
import { createWebGPURendererBackend } from "./webgpu-renderer-backend";
import { createRenderableOverlayScene } from "./renderer-overlay-passes.test-fixture";

const drawsThrough = (renderer: {
  compileAsync?(object: unknown, camera: unknown, targetScene?: unknown): Promise<unknown>;
  render(scene: unknown, camera: unknown): void;
}) => ({
  compileObjectAsync: async (object: unknown, camera: unknown, targetScene: unknown) => {
    await renderer.compileAsync?.(object, camera, targetScene);
  },
  render: (scene: unknown, camera: unknown) => renderer.render(scene, camera),
  dispose: () => {},
});

const threeWebGpuMock = vi.hoisted(() => ({
  rendererParameters: [] as Array<{ forceWebGL: boolean; powerPreference?: string }>,
}));

vi.mock("three/webgpu", async (importOriginal) => ({
  ...(await importOriginal<typeof import("three/webgpu")>()),
  WebGPURenderer: class {
    constructor(parameters: { forceWebGL: boolean }) {
      threeWebGpuMock.rendererParameters.push(parameters);
      Object.assign(this, createRendererSurface(parameters.forceWebGL ? "webgl2-fallback" : "webgpu"), {
        init: vi.fn(async () => {}),
      });
    }
  },
}));

beforeEach(() => {
  vi.stubGlobal("window", {
    innerHeight: 720,
    innerWidth: 1280,
  });
  vi.stubGlobal("document", {
    createElement: vi.fn(() => Object.assign(new EventTarget(), { nodeName: "CANVAS" })),
  });
  threeWebGpuMock.rendererParameters.length = 0;
});

function createRendererSurface(activeMode: "webgpu" | "webgl2-fallback" = "webgpu") {
  return {
    autoClear: false,
    backend: { isWebGPUBackend: activeMode === "webgpu" },
    debug: { onNodeBuilderCreated: null },
    clear: vi.fn(),
    clearDepth: vi.fn(),
    dispose: vi.fn(),
    domElement: document.createElement("canvas"),
    info: {
      memory: { geometries: 0, textures: 0 },
      render: { calls: 0, triangles: 0 },
      reset: vi.fn(),
    },
    render: vi.fn(),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    shadowMap: {
      enabled: false,
      type: 0,
    },
    toneMapping: 0,
    toneMappingExposure: 0,
  };
}

describe("createWebGPURendererBackend", () => {
  it("advertises only the renderer capabilities it actually implements", () => {
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1.5, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(),
        now: vi.fn(() => 100),
      },
    );

    expect(backend.capabilities).toEqual({
      supportsBloom: true,
      supportsChromaticAberration: false,
      supportsColorGrade: true,
      supportsEnvironmentIbl: false,
      supportsToneMappingControl: true,
      supportsVignette: true,
      supportsWideLines: false,
    });
  });

  it("falls back once and disposes the failed WebGPU renderer when initialization rejects", async () => {
    const webGpuRenderer = Object.assign(createRendererSurface(), {
      init: vi.fn(async () => {
        throw new TypeError("init failed");
      }),
    });
    const webGlRenderer = Object.assign(createRendererSurface("webgl2-fallback"), {
      init: vi.fn(async () => {}),
    });
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async ({ forceWebGL }) => ({
          renderer: forceWebGL ? webGlRenderer : webGpuRenderer,
        })),
        now: vi.fn(() => 0),
      },
    );

    await expect(backend.initialize()).resolves.toEqual(
      expect.objectContaining({
        activeMode: "webgl2-fallback",
        fallbackReason: "webgpu-init-error:TypeError",
      }),
    );

    expect(webGpuRenderer.dispose).toHaveBeenCalledTimes(1);
    expect(webGlRenderer.dispose).not.toHaveBeenCalled();
    expect(backend.renderer).toBe(webGlRenderer);
  });

  it.each([
    { requestedMode: "webgpu-auto" as const, lanes: "WebGPU, then WebGL2," },
    { requestedMode: "webgpu-force-webgl" as const, lanes: "WebGL2" },
  ])("names a browser that gives no 3D context when $requestedMode fails on $lanes", async ({ requestedMode }) => {
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async () => ({
          renderer: Object.assign(createRendererSurface(), {
            init: vi.fn(async () => {
              throw new Error("no context");
            }),
          }),
        })),
        now: vi.fn(() => 0),
        canDraw3d: () => false,
      },
    );

    await expect(backend.initialize()).rejects.toBeInstanceOf(GraphicsBlockedError);
  });

  it("keeps the WebGL2 lane's own failure when the browser does give a 3D context", async () => {
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async () => ({
          renderer: Object.assign(createRendererSurface(), {
            init: vi.fn(async () => {
              throw new Error("shader compile failed");
            }),
          }),
        })),
        now: vi.fn(() => 0),
        canDraw3d: () => true,
      },
    );

    const failure = await backend.initialize().catch((error: unknown) => error);
    expect(failure).not.toBeInstanceOf(GraphicsBlockedError);
    expect(failure).toEqual(new Error("shader compile failed"));
  });

  it("reports and remembers Three's silent WebGL2 fallback from a WebGPU request", async () => {
    const renderer = Object.assign(createRendererSurface("webgl2-fallback"), { init: vi.fn(async () => {}) });
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async () => ({ renderer })),
        now: vi.fn(() => 0),
      },
    );

    await expect(backend.initialize()).resolves.toEqual(
      expect.objectContaining({
        activeMode: "webgl2-fallback",
        fallbackReason: "webgpu-silent-fallback",
      }),
    );
  });

  it("hands a stalled WebGPU lane over to WebGL2 instead of failing bootstrap", async () => {
    vi.useFakeTimers();
    const webGpuRenderer = Object.assign(createRendererSurface(), {
      init: vi.fn(() => new Promise<void>(() => {})),
    });
    const webGlRenderer = Object.assign(createRendererSurface("webgl2-fallback"), {
      init: vi.fn(async () => {}),
    });
    const createRenderer = vi.fn(async ({ forceWebGL }: { forceWebGL: boolean }) =>
      forceWebGL
        ? { activeMode: "webgl2-fallback" as const, renderer: webGlRenderer }
        : { activeMode: "webgpu" as const, renderer: webGpuRenderer },
    );
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      { createRenderer, now: vi.fn(() => 0) },
    );

    const initPromise = backend.initialize();
    await vi.advanceTimersByTimeAsync(3_200);

    await expect(initPromise).resolves.toEqual(
      expect.objectContaining({ activeMode: "webgl2-fallback", fallbackReason: "webgpu-init-timeout" }),
    );
    expect(createRenderer.mock.calls.map(([input]) => input.forceWebGL)).toEqual([false, true]);
    expect(webGpuRenderer.dispose).toHaveBeenCalledTimes(1);
    expect(backend.renderer).toBe(webGlRenderer);
    vi.useRealTimers();
  });

  it("releases a device created after initialization timed out without replacing the fallback", async () => {
    vi.useFakeTimers();
    let finishInit!: () => void;
    let hasDevice = false;
    const destroyDevice = vi.fn();
    const gpuRenderer = Object.assign(createRendererSurface(), {
      init: () =>
        new Promise<void>((resolve) => {
          finishInit = () => {
            hasDevice = true;
            resolve();
          };
        }),
      dispose: vi.fn(() => {
        if (hasDevice) destroyDevice();
      }),
    });
    const glRenderer = Object.assign(createRendererSurface("webgl2-fallback"), { init: vi.fn(async () => {}) });
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: async ({ forceWebGL }) => ({ renderer: forceWebGL ? glRenderer : gpuRenderer }),
      },
    );
    const initialization = backend.initialize();
    await vi.advanceTimersByTimeAsync(3_200);
    await initialization;
    expect(destroyDevice).not.toHaveBeenCalled();
    finishInit();
    await vi.advanceTimersByTimeAsync(0);
    expect(destroyDevice).toHaveBeenCalledOnce();
    expect(backend.renderer).toBe(glRenderer);
    vi.useRealTimers();
  });

  it("gives up when the WebGL2 lane stalls as well", async () => {
    vi.useFakeTimers();
    const renderers: Array<ReturnType<typeof createRendererSurface> & { init: () => Promise<void> }> = [];
    const createRenderer = vi.fn(async ({ forceWebGL }: { forceWebGL: boolean }) => {
      const renderer = Object.assign(createRendererSurface(), { init: vi.fn(() => new Promise<void>(() => {})) });
      renderers.push(renderer);
      return { activeMode: forceWebGL ? ("webgl2-fallback" as const) : ("webgpu" as const), renderer };
    });
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      { createRenderer, now: vi.fn(() => 0) },
    );

    const initPromise = backend.initialize();
    const initExpectation = expect(initPromise).rejects.toThrow(RendererInitTimeoutError);
    await vi.advanceTimersByTimeAsync(18_200);

    await initExpectation;
    expect(renderers).toHaveLength(2);
    renderers.forEach((renderer) => expect(renderer.dispose).toHaveBeenCalledTimes(1));
    expect(backend.renderer).toBeUndefined();
    vi.useRealTimers();
  });

  it("does not retry a stalled lane that was already WebGL2", async () => {
    vi.useFakeTimers();
    const renderer = Object.assign(createRendererSurface("webgl2-fallback"), {
      init: vi.fn(() => new Promise<void>(() => {})),
    });
    const createRenderer = vi.fn(async () => ({ activeMode: "webgl2-fallback" as const, renderer }));
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-force-webgl" },
      { createRenderer, now: vi.fn(() => 0) },
    );

    const initPromise = backend.initialize();
    const initExpectation = expect(initPromise).rejects.toThrow("Renderer startup timed out after 15000ms");
    await vi.advanceTimersByTimeAsync(15_000);

    await initExpectation;
    expect(createRenderer).toHaveBeenCalledTimes(1);
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(backend.renderer).toBeUndefined();
    vi.useRealTimers();
  });

  it.each([false, true])("boots WebGPU with supported PCF shadows (mobile: %s)", async (isMobileDevice) => {
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        now: vi.fn(() => 0),
      },
    );

    const diagnostics = await backend.initialize();

    expect(threeWebGpuMock.rendererParameters).toEqual([{ forceWebGL: false, powerPreference: "high-performance" }]);
    expect(diagnostics).toEqual(expect.objectContaining({ activeMode: "webgpu", fallbackReason: null }));
    expect(backend.renderer?.shadowMap).toEqual({ enabled: true, type: PCFShadowMap });
  });

  it("falls back when WebGPU renderer creation never resolves", async () => {
    vi.useFakeTimers();
    let receivedSignal: AbortSignal | undefined;
    const webGlRenderer = Object.assign(createRendererSurface("webgl2-fallback"), { init: vi.fn(async () => {}) });
    const createRenderer = vi.fn(({ forceWebGL, signal }: { forceWebGL: boolean; signal: AbortSignal }) => {
      if (forceWebGL) {
        return Promise.resolve({ renderer: webGlRenderer });
      }

      return new Promise<never>(() => {
        receivedSignal = signal;
      });
    });
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createRenderer,
        now: vi.fn().mockReturnValueOnce(0).mockReturnValue(3_200),
      },
    );

    const initPromise = backend.initialize();
    await vi.advanceTimersByTimeAsync(3_200);

    await expect(initPromise).resolves.toEqual(
      expect.objectContaining({ activeMode: "webgl2-fallback", fallbackReason: "webgpu-init-timeout" }),
    );
    expect(receivedSignal?.aborted).toBe(true);
    expect(createRenderer.mock.calls.map(([input]) => input.forceWebGL)).toEqual([false, true]);
    expect(getGameEntryTimelineSnapshot().durations).toEqual({
      "renderer-init-webgpu-backend-total": 3200,
      "renderer-init-webgpu-renderer-init": 0,
    });
    vi.useRealTimers();
  });

  it("disposes a renderer that resolves after the total startup timeout", async () => {
    vi.useFakeTimers();
    const renderer = Object.assign(createRendererSurface(), {
      init: vi.fn(async () => {}),
    });
    const webGlRenderer = Object.assign(createRendererSurface("webgl2-fallback"), { init: vi.fn(async () => {}) });
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(({ forceWebGL, signal }: { forceWebGL: boolean; signal: AbortSignal }) => {
          if (forceWebGL) {
            return Promise.resolve({ renderer: webGlRenderer });
          }

          return new Promise<{ renderer: typeof renderer }>((resolve) => {
            setTimeout(() => {
              expect(signal.aborted).toBe(true);
              resolve({ renderer });
            }, 3_300);
          });
        }),
        now: vi
          .fn(() => 0)
          .mockReturnValueOnce(0)
          .mockReturnValueOnce(3_200),
      },
    );

    const initPromise = backend.initialize();
    await vi.advanceTimersByTimeAsync(3_200);
    await expect(initPromise).resolves.toEqual(
      expect.objectContaining({ activeMode: "webgl2-fallback", fallbackReason: "webgpu-init-timeout" }),
    );
    await vi.advanceTimersByTimeAsync(100);

    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("attaches device-loss diagnostics to the real device created during renderer initialization", async () => {
    const onDeviceLost = vi.fn();
    const device = Object.assign(new EventTarget(), {
      adapterInfo: {
        architecture: "ampere",
        description: "NVIDIA GeForce RTX 3070 Laptop GPU",
        isFallbackAdapter: false,
        vendor: "nvidia",
      },
    });
    const stopDrawing = vi.fn();
    const renderer = Object.assign(createRendererSurface(), {
      backend: { device: undefined as typeof device | undefined, isWebGPUBackend: true },
      init: vi.fn(async () => {
        renderer.backend.device = device;
      }),
      onDeviceLost: stopDrawing as (info: { message?: string }) => void,
    });
    const backend = createWebGPURendererBackend(
      {
        postProcessingOn: () => true,
        isMobileDevice: false,
        onDeviceLost,
        pixelRatio: 1,
        requestedMode: "webgpu-auto",
      },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async () => ({
          activeMode: "webgpu" as const,
          renderer,
        })),
        now: vi
          .fn(() => 10)
          .mockReturnValueOnce(10)
          .mockReturnValueOnce(15),
      },
    );

    syncRendererBackendDiagnostics(await backend.initialize());
    expect(snapshotRendererDiagnostics().activeMode).toBe("webgpu");
    expect(snapshotRendererDiagnostics().adapterInfo).toEqual(device.adapterInfo);
    expect(
      (window as typeof window & { __rendererDiagnostics?: { adapterInfo?: unknown } }).__rendererDiagnostics
        ?.adapterInfo,
    ).toEqual(device.adapterInfo);
    expect(snapshotRendererDiagnostics().gpuTelemetry.deviceStatus).toBe("ready");

    const uncapturedError = new Event("uncapturederror");
    Object.defineProperty(uncapturedError, "error", { value: { message: "validation failed" } });
    device.dispatchEvent(uncapturedError);
    expect(snapshotRendererDiagnostics().gpuTelemetry).toMatchObject({
      lastUncapturedErrorMessage: "validation failed",
      uncapturedErrorCount: 1,
    });

    // As three's WebGPU backend reports a lost device.
    renderer.onDeviceLost({ message: "device lost during frame" });

    expect(stopDrawing).toHaveBeenCalledWith({ message: "device lost during frame" });
    expect(snapshotRendererDiagnostics()).toMatchObject({
      activeMode: null,
      fallbackReason: "webgpu-device-lost",
      gpuTelemetry: {
        activeMode: "webgpu",
        deviceLossMessage: "device lost during frame",
        deviceStatus: "lost",
      },
    });
    expect(onDeviceLost).toHaveBeenCalledWith({
      activeMode: "webgpu",
      message: "device lost during frame",
    });
  });

  it("reports a lost WebGL context, as a phone takes one from a tab in the background", async () => {
    const onDeviceLost = vi.fn();
    const stopDrawing = vi.fn();
    const renderer = Object.assign(createRendererSurface("webgl2-fallback"), {
      init: vi.fn(async () => {}),
      onDeviceLost: stopDrawing as (info: { message?: string }) => void,
    });
    const backend = createWebGPURendererBackend(
      {
        postProcessingOn: () => true,
        isMobileDevice: true,
        onDeviceLost,
        pixelRatio: 1,
        requestedMode: "webgpu-force-webgl",
      },
      { createFinish: drawsThrough, createRenderer: vi.fn(async () => ({ renderer })), now: vi.fn(() => 10) },
    );

    syncRendererBackendDiagnostics(await backend.initialize());
    // As three's WebGL backend reports the canvas's webglcontextlost.
    renderer.onDeviceLost({ message: "Unknown reason" });

    expect(stopDrawing).toHaveBeenCalledOnce();
    expect(onDeviceLost).toHaveBeenCalledWith({ activeMode: "webgl2-fallback", message: "Unknown reason" });
    expect(snapshotRendererDiagnostics().gpuTelemetry.deviceStatus).toBe("lost");
  });

  it("boots the automatic lane and reports native webgpu", async () => {
    const renderer = createRendererSurface();
    const init = vi.fn(async () => {});
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1.5, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async ({ forceWebGL }) => ({
          activeMode: forceWebGL ? ("webgl2-fallback" as const) : ("webgpu" as const),
          renderer: Object.assign(renderer, { init }),
        })),
        now: vi
          .fn()
          .mockReturnValueOnce(100)
          .mockReturnValueOnce(110)
          .mockReturnValueOnce(120)
          .mockReturnValueOnce(124)
          .mockReturnValue(124),
      },
    );

    const diagnostics = await backend.initialize();

    expect(init).toHaveBeenCalledTimes(1);
    expect(renderer.setPixelRatio).toHaveBeenCalledWith(1.5);
    expect(renderer.setSize).toHaveBeenCalledWith(window.innerWidth, window.innerHeight);
    expect(diagnostics).toEqual({
      activeMode: "webgpu",
      buildMode: "webgpu-auto",
      fallbackReason: null,
      initTimeMs: 24,
      requestedMode: "webgpu-auto",
    });
  });

  it("uses the forced webgl fallback lane when requested", async () => {
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-force-webgl" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async ({ forceWebGL }) => ({
          activeMode: forceWebGL ? ("webgl2-fallback" as const) : ("webgpu" as const),
          renderer: Object.assign(createRendererSurface("webgl2-fallback"), {
            init: vi.fn(async () => {}),
          }),
        })),
        now: vi
          .fn(() => 50)
          .mockReturnValueOnce(50)
          .mockReturnValueOnce(55),
      },
    );

    const diagnostics = await backend.initialize();

    expect(diagnostics.activeMode).toBe("webgl2-fallback");
    expect(diagnostics.requestedMode).toBe("webgpu-force-webgl");
  });

  it("reports when automatic selection uses WebGL2 because WebGPU is unavailable", async () => {
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async () => ({
          renderer: Object.assign(createRendererSurface("webgl2-fallback"), {
            init: vi.fn(async () => {}),
          }),
        })),
        now: vi.fn(() => 50),
      },
    );

    await expect(backend.initialize()).resolves.toEqual(
      expect.objectContaining({
        activeMode: "webgl2-fallback",
        fallbackReason: "webgpu-silent-fallback",
      }),
    );
  });

  it("draws Low's frames straight to the screen, with no post chain made", async () => {
    const renderer = Object.assign(createRendererSurface(), { init: vi.fn(async () => {}) });
    const createFinish = vi.fn(drawsThrough);
    const backend = createWebGPURendererBackend(
      { isMobileDevice: false, pixelRatio: 1, postProcessingOn: () => false, requestedMode: "webgpu-auto" },
      {
        createFinish,
        createRenderer: vi.fn(async () => ({ activeMode: "webgpu" as const, renderer })),
        now: vi.fn(() => 0),
      },
    );
    await backend.initialize();
    backend.renderFrame({
      mainCamera: { id: "main-camera" } as never,
      mainScene: { id: "main-scene" } as never,
      overlayPasses: [],
    });
    expect(createFinish).not.toHaveBeenCalled();
    expect(renderer.render).toHaveBeenCalledWith({ id: "main-scene" }, { id: "main-camera" });
  });

  it("never sizes the drawing buffer past the device's texture limit, at any window or pixel ratio", async () => {
    const renderer = Object.assign(createRendererSurface(), {
      backend: { isWebGPUBackend: true, device: { limits: { maxTextureDimension2D: 8192 } } },
      init: vi.fn(async () => {}),
    });
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async () => ({ activeMode: "webgpu" as const, renderer })),
        now: vi.fn(() => 0),
      },
    );
    await backend.initialize();
    const drawingBuffer = () => {
      const ratio = renderer.setPixelRatio.mock.lastCall![0] as number;
      const [width, height] = renderer.setSize.mock.lastCall! as [number, number];
      return [Math.floor(width * ratio), Math.floor(height * ratio)];
    };

    backend.applyRenderVisuals({ pixelRatio: 2, shadows: true, width: 3840, height: 2160 });
    expect(drawingBuffer()).toEqual([7680, 4320]);
    backend.applyRenderVisuals({ pixelRatio: 3, shadows: true, width: 3840, height: 2160 });
    expect(Math.max(...drawingBuffer())).toBeLessThanOrEqual(8192);
    backend.applyRenderVisuals({ pixelRatio: 1, shadows: true, width: 1440, height: 900 });
    backend.resize(9146, 5081);
    expect(Math.max(...drawingBuffer())).toBeLessThanOrEqual(8192);
    backend.resize(1440, 900);
    expect(drawingBuffer()).toEqual([1440, 900]);
  });

  it("owns quality, resize, frame rendering, and disposal once initialized", async () => {
    const renderer = createRendererSurface();
    const clearPolicies: boolean[] = [];
    renderer.render.mockImplementation(() => clearPolicies.push(renderer.autoClear));
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async () => ({
          activeMode: "webgpu" as const,
          renderer: Object.assign(renderer, {
            init: vi.fn(async () => {}),
          }),
        })),
        now: vi.fn(() => 0),
      },
    );

    await backend.initialize();

    backend.applyRenderVisuals({
      pixelRatio: 1.5,
      shadows: true,
      width: 640,
      height: 360,
    });
    backend.resize(800, 450);
    const overlayScene = createRenderableOverlayScene("overlay-scene");
    backend.renderFrame({
      mainCamera: { id: "main-camera" } as never,
      mainScene: { id: "main-scene" } as never,
      overlayPasses: [
        {
          camera: { id: "overlay-camera" } as never,
          scene: overlayScene as never,
        },
      ],
    });
    backend.dispose();

    expect(renderer.setPixelRatio).toHaveBeenCalledWith(1.5);
    expect(renderer.shadowMap.enabled).toBe(true);
    expect(renderer.setSize).toHaveBeenNthCalledWith(3, 640, 360);
    expect(renderer.setSize).toHaveBeenNthCalledWith(4, 800, 450);
    expect(renderer.info.reset).toHaveBeenCalledTimes(1);
    expect(renderer.clear).not.toHaveBeenCalled();
    expect(clearPolicies).toEqual([true, false]);
    expect(renderer.autoClear).toBe(false);
    expect(renderer.clearDepth).toHaveBeenCalledTimes(1);
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(backend.renderer).toBeUndefined();
  });

  it("recovers from a transient webgpu depth texture frame failure by resizing and retrying once", async () => {
    const renderer = createRendererSurface();
    const clearPolicies: boolean[] = [];
    renderer.render = vi
      .fn()
      .mockImplementationOnce(() => {
        clearPolicies.push(renderer.autoClear);
        throw new TypeError("Cannot read properties of null (reading 'depthTexture')");
      })
      .mockImplementation(() => clearPolicies.push(renderer.autoClear));
    const backend = createWebGPURendererBackend(
      { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async () => ({
          activeMode: "webgpu" as const,
          renderer: Object.assign(renderer, {
            init: vi.fn(async () => {}),
          }),
        })),
        now: vi.fn(() => 0),
      },
    );

    await backend.initialize();

    expect(() =>
      backend.renderFrame({
        mainCamera: { id: "main-camera" } as never,
        mainScene: { id: "main-scene" } as never,
      }),
    ).not.toThrow();

    expect(renderer.setSize).toHaveBeenCalledWith(window.innerWidth, window.innerHeight);
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(clearPolicies).toEqual([true, true]);
    expect(renderer.autoClear).toBe(false);
    expect(renderer.clear).not.toHaveBeenCalled();
  });

  it.each(["webgpu", "webgl2-fallback"] as const)(
    "restores the %s clear policy when a frame cannot be recovered",
    async (activeMode) => {
      const renderer = createRendererSurface(activeMode);
      const failure = new Error("Frame failed");
      renderer.render.mockImplementation(() => {
        expect(renderer.autoClear).toBe(true);
        throw failure;
      });
      const backend = createWebGPURendererBackend(
        { postProcessingOn: () => true, isMobileDevice: false, pixelRatio: 1, requestedMode: "webgpu-auto" },
        {
          createFinish: drawsThrough,
          createRenderer: vi.fn(async () => ({
            activeMode,
            renderer: Object.assign(renderer, { init: vi.fn(async () => {}) }),
          })),
          now: vi.fn(() => 0),
        },
      );
      await backend.initialize();

      expect(() => backend.renderFrame({ mainCamera: {} as never, mainScene: {} as never })).toThrow(failure);
      expect(renderer.autoClear).toBe(false);
      expect(renderer.clear).not.toHaveBeenCalled();
    },
  );
});

const startOnDevice = async (maxStorageBuffersInVertexStage: number) => {
  const device = Object.assign(new EventTarget(), { limits: { maxStorageBuffersInVertexStage } });
  const webGpuRenderer = Object.assign(createRendererSurface(), {
    backend: { device: undefined as typeof device | undefined, isWebGPUBackend: true },
    init: vi.fn(async () => {
      webGpuRenderer.backend.device = device;
    }),
  });
  const webGlRenderer = Object.assign(createRendererSurface("webgl2-fallback"), { init: vi.fn(async () => {}) });
  const backend = createWebGPURendererBackend(
    { postProcessingOn: () => true, isMobileDevice: true, pixelRatio: 1, requestedMode: "webgpu-auto" },
    {
      createFinish: drawsThrough,
      createRenderer: vi.fn(async ({ forceWebGL }: { forceWebGL: boolean }) => ({
        renderer: forceWebGL ? webGlRenderer : webGpuRenderer,
      })),
      now: vi.fn(() => 10),
    },
  );
  const diagnostics = await backend.initialize();
  return { diagnostics, device, webGpuRenderer, renderer: backend.renderer };
};

it("starts on WebGL2 where WebGPU offers only its compatibility level, with no storage buffers in vertex shaders", async () => {
  const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { diagnostics, webGpuRenderer, renderer } = await startOnDevice(0);

  expect(diagnostics).toMatchObject({ activeMode: "webgl2-fallback", fallbackReason: "webgpu-compatibility-only" });
  expect(webGpuRenderer.dispose).toHaveBeenCalledTimes(1);
  expect(renderer).not.toBe(webGpuRenderer);
  warnings.mockRestore();
});

it("stays on WebGPU where the device reads storage buffers in vertex shaders", async () => {
  const { diagnostics, renderer, webGpuRenderer } = await startOnDevice(8);

  expect(diagnostics).toMatchObject({ activeMode: "webgpu", fallbackReason: null });
  expect(renderer).toBe(webGpuRenderer);
});

it("reports the device's first GPU validation error loudly, once", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const { device } = await startOnDevice(8);
  const validationError = (message: string) =>
    Object.defineProperty(new Event("uncapturederror"), "error", { value: { message } });

  device.dispatchEvent(validationError("bind group layout is invalid"));
  device.dispatchEvent(validationError("pipeline layout is invalid"));

  const reports = errors.mock.calls.filter(([line]) => String(line).includes('kind="validation_error"'));
  expect(reports).toEqual([
    ['[RendererFailure] kind="validation_error" renderer_mode="webgpu" error="bind group layout is invalid"'],
  ]);
  errors.mockRestore();
});

it("asks for the post chain with the device the chosen backend draws with: core WebGPU never compiles one at a time", async () => {
  const devices: unknown[] = [];
  const startedOn = async (lane: "webgpu" | "webgl2-fallback", parallel: unknown, vertexStorage: number) => {
    const device = Object.assign(new EventTarget(), { limits: { maxStorageBuffersInVertexStage: vertexStorage } });
    const webGpuRenderer = Object.assign(createRendererSurface(), {
      backend: { device: undefined as typeof device | undefined, isWebGPUBackend: true },
      init: vi.fn(async () => {
        webGpuRenderer.backend.device = device;
      }),
    });
    const webGlRenderer = Object.assign(createRendererSurface("webgl2-fallback"), {
      backend: { isWebGPUBackend: false, parallel },
      init: vi.fn(async () => {}),
    });
    const backend = createWebGPURendererBackend(
      {
        isMobileDevice: true,
        pixelRatio: 1,
        postProcessingOn: (seen) => {
          devices.push(seen);
          return false;
        },
        requestedMode: lane === "webgpu" ? "webgpu-auto" : "webgpu-force-webgl",
      },
      {
        createFinish: drawsThrough,
        createRenderer: vi.fn(async ({ forceWebGL }: { forceWebGL: boolean }) => ({
          renderer: forceWebGL ? webGlRenderer : webGpuRenderer,
        })),
        now: vi.fn(() => 10),
      },
    );
    await backend.initialize();
  };
  const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});

  await startedOn("webgpu", null, 8);
  await startedOn("webgpu", null, 0);
  await startedOn("webgl2-fallback", { COMPLETION_STATUS_KHR: 0x91b1 }, 8);

  expect(devices).toEqual([
    { drawsWithWebGpu: true, compilesShadersSynchronously: false, isPhone: true },
    { drawsWithWebGpu: false, compilesShadersSynchronously: true, isPhone: true },
    { drawsWithWebGpu: false, compilesShadersSynchronously: false, isPhone: true },
  ]);
  warnings.mockRestore();
});
