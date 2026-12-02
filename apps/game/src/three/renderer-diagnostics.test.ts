import { beforeEach, describe, expect, it, vi } from "vitest";

let diagnostics: typeof import("./renderer-diagnostics");

describe("renderer-diagnostics", () => {
  beforeEach(async () => {
    vi.stubGlobal("window", {});
    vi.resetModules();
    diagnostics = await import("./renderer-diagnostics");
  });

  it("tracks backend mode, fallback reason, scene name, and error counters", () => {
    diagnostics.syncRendererBackendDiagnostics({
      activeMode: "webgl2-fallback",
      buildMode: "webgpu-auto",
      fallbackReason: "webgpu-device-lost",
      initTimeMs: 42,
      requestedMode: "webgpu-auto",
    });
    diagnostics.setRendererDiagnosticCapabilities({
      supportsBloom: false,
      supportsChromaticAberration: false,
      supportsColorGrade: false,
      supportsEnvironmentIbl: false,
      supportsToneMappingControl: true,
      supportsVignette: false,
      supportsWideLines: false,
    });
    diagnostics.setRendererDiagnosticDegradations([
      {
        detail: "webgpu backend does not own PMREM-based environment yet",
        feature: "environmentIbl",
        reason: "unsupported-backend",
      },
      {
        feature: "bloom",
        reason: "disabled-by-profile",
      },
    ]);
    diagnostics.setRendererDiagnosticSceneName("worldmap");

    expect(diagnostics.snapshotRendererDiagnostics()).toEqual({
      activeMode: "webgl2-fallback",
      adapterInfo: null,
      buildMode: "webgpu-auto",
      capabilities: {
        supportsBloom: false,
        supportsChromaticAberration: false,
        supportsColorGrade: false,
        supportsEnvironmentIbl: false,
        supportsToneMappingControl: true,
        supportsVignette: false,
        supportsWideLines: false,
      },
      degradations: [
        {
          detail: "webgpu backend does not own PMREM-based environment yet",
          feature: "environmentIbl",
          reason: "unsupported-backend",
        },
        {
          feature: "bloom",
          reason: "disabled-by-profile",
        },
      ],
      fallbackReason: "webgpu-device-lost",
      gpuTelemetry: {
        activeMode: "webgl2-fallback",
        deviceLossMessage: null,
        deviceStatus: "unknown",
        initTimeMs: 42,
        lastUncapturedErrorMessage: null,
        uncapturedErrorCount: 0,
      },
      initTimeMs: 42,
      requestedMode: "webgpu-auto",
      sceneName: "worldmap",
      startupTimings: {},
    });
  });

  it("mirrors the latest diagnostics snapshot onto the debug window", () => {
    diagnostics.syncRendererBackendDiagnostics({
      activeMode: "webgl2-fallback",
      buildMode: "webgpu-force-webgl",
      fallbackReason: "webgpu-device-lost",
      initTimeMs: 12,
      requestedMode: "webgpu-force-webgl",
    });
    diagnostics.setRendererDiagnosticCapabilities({
      supportsBloom: true,
      supportsChromaticAberration: true,
      supportsColorGrade: true,
      supportsEnvironmentIbl: true,
      supportsToneMappingControl: true,
      supportsVignette: true,
      supportsWideLines: false,
    });

    expect((window as { __rendererDiagnostics?: unknown }).__rendererDiagnostics).toEqual({
      activeMode: "webgl2-fallback",
      adapterInfo: null,
      buildMode: "webgpu-force-webgl",
      capabilities: {
        supportsBloom: true,
        supportsChromaticAberration: true,
        supportsColorGrade: true,
        supportsEnvironmentIbl: true,
        supportsToneMappingControl: true,
        supportsVignette: true,
        supportsWideLines: false,
      },
      degradations: [],
      fallbackReason: "webgpu-device-lost",
      gpuTelemetry: {
        activeMode: "webgl2-fallback",
        deviceLossMessage: null,
        deviceStatus: "unknown",
        initTimeMs: 12,
        lastUncapturedErrorMessage: null,
        uncapturedErrorCount: 0,
      },
      initTimeMs: 12,
      requestedMode: "webgpu-force-webgl",
      sceneName: null,
      startupTimings: {},
    });
  });

  it("publishes device readiness atomically with initialized WebGPU diagnostics", () => {
    diagnostics.syncRendererBackendDiagnostics({
      activeMode: "webgpu",
      buildMode: "webgpu-auto",
      deviceStatus: "ready",
      fallbackReason: null,
      initTimeMs: 12,
      requestedMode: "webgpu-auto",
    });

    expect(diagnostics.snapshotRendererDiagnostics().gpuTelemetry).toMatchObject({
      activeMode: "webgpu",
      deviceStatus: "ready",
      initTimeMs: 12,
    });
  });

  // Phase 3.6: setRendererDiagnosticSceneName runs every rendered frame, but the
  // scene name almost never changes. Skip the deep window snapshot when it is
  // unchanged instead of re-mirroring ~1000 times/second.
  it("does not re-mirror the window diagnostics when the scene name is unchanged", () => {
    diagnostics.setRendererDiagnosticSceneName("worldmap");
    const firstMirror = (window as { __rendererDiagnostics?: unknown }).__rendererDiagnostics;
    diagnostics.setRendererDiagnosticSceneName("worldmap");
    expect((window as { __rendererDiagnostics?: unknown }).__rendererDiagnostics).toBe(firstMirror);
  });

  it("re-mirrors the window diagnostics when the scene name changes", () => {
    diagnostics.setRendererDiagnosticSceneName("worldmap");
    const firstMirror = (window as { __rendererDiagnostics?: unknown }).__rendererDiagnostics;
    diagnostics.setRendererDiagnosticSceneName("hexception");
    const secondMirror = (window as { __rendererDiagnostics?: { sceneName?: string } }).__rendererDiagnostics;
    expect(secondMirror).not.toBe(firstMirror);
    expect(secondMirror?.sceneName).toBe("hexception");
  });
});
