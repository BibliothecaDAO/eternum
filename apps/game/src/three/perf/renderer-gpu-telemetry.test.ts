import { beforeEach, describe, expect, it } from "vitest";

import {
  recordRendererInitTelemetry,
  resetRendererGpuTelemetry,
  snapshotRendererGpuTelemetry,
} from "./renderer-gpu-telemetry";

describe("renderer-gpu-telemetry", () => {
  beforeEach(() => {
    resetRendererGpuTelemetry();
  });

  it("captures init telemetry in a resettable snapshot", () => {
    recordRendererInitTelemetry({
      activeMode: "webgpu",
      initTimeMs: 24,
    });

    expect(snapshotRendererGpuTelemetry()).toEqual({
      activeMode: "webgpu",
      deviceLossMessage: null,
      deviceStatus: "unknown",
      initTimeMs: 24,
      lastUncapturedErrorMessage: null,
      uncapturedErrorCount: 0,
    });
  });

  it("resets back to an empty telemetry snapshot", () => {
    recordRendererInitTelemetry({
      activeMode: "webgl2-fallback",
      initTimeMs: 12,
    });

    resetRendererGpuTelemetry();

    expect(snapshotRendererGpuTelemetry()).toEqual({
      activeMode: null,
      deviceLossMessage: null,
      deviceStatus: "unknown",
      initTimeMs: null,
      lastUncapturedErrorMessage: null,
      uncapturedErrorCount: 0,
    });
  });
});
