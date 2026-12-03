import type { RendererActiveMode } from "../renderer-backend";

interface RendererGpuTelemetrySnapshot {
  activeMode: RendererActiveMode | null;
  deviceLossMessage: string | null;
  deviceStatus: "lost" | "ready" | "unknown";
  initTimeMs: number | null;
  lastUncapturedErrorMessage: string | null;
  uncapturedErrorCount: number;
}

const createRendererGpuTelemetryState = (): RendererGpuTelemetrySnapshot => ({
  activeMode: null,
  deviceLossMessage: null,
  deviceStatus: "unknown",
  initTimeMs: null,
  lastUncapturedErrorMessage: null,
  uncapturedErrorCount: 0,
});

let rendererGpuTelemetryState = createRendererGpuTelemetryState();

export function recordRendererInitTelemetry(input: { activeMode: RendererActiveMode; initTimeMs: number }): void {
  rendererGpuTelemetryState = {
    ...rendererGpuTelemetryState,
    activeMode: input.activeMode,
    deviceLossMessage: null,
    deviceStatus: "unknown",
    initTimeMs: input.initTimeMs,
    lastUncapturedErrorMessage: null,
    uncapturedErrorCount: 0,
  };
}

export function markRendererGpuDeviceReady(): void {
  rendererGpuTelemetryState = {
    ...rendererGpuTelemetryState,
    deviceLossMessage: null,
    deviceStatus: "ready",
  };
}

export function markRendererGpuDeviceLost(message?: string): void {
  rendererGpuTelemetryState = {
    ...rendererGpuTelemetryState,
    deviceLossMessage: message ?? null,
    deviceStatus: "lost",
  };
}

export function recordRendererGpuUncapturedError(message?: string): void {
  rendererGpuTelemetryState = {
    ...rendererGpuTelemetryState,
    lastUncapturedErrorMessage: message ?? null,
    uncapturedErrorCount: rendererGpuTelemetryState.uncapturedErrorCount + 1,
  };
}

export function snapshotRendererGpuTelemetry(): RendererGpuTelemetrySnapshot {
  return { ...rendererGpuTelemetryState };
}

export function resetRendererGpuTelemetry(): void {
  rendererGpuTelemetryState = createRendererGpuTelemetryState();
}
