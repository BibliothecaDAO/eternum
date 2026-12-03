import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { reportRendererDeviceLoss, reportRendererFrameFailure, reportRendererRecoveryFailure } =
  await import("./renderer-failure-reporting");

describe("renderer failure reporting", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs a structured frame error", () => {
    reportRendererFrameFailure(new RangeError("writeBuffer range is invalid"), {
      activeMode: "webgpu",
      repeatCount: 0,
      sceneName: "map",
    });

    expect(console.error).toHaveBeenCalledWith(
      '[RendererFailure] kind="frame_error" renderer_mode="webgpu" scene="map" repeat_count=0 report_interval=60 error="writeBuffer range is invalid"',
    );
  });

  it("logs every device loss even when recovery is not attempted", () => {
    const event = {
      activeMode: "webgl2-fallback" as const,
      message: "fallback context lost",
    };

    reportRendererDeviceLoss(event, { recoveryAttempted: false });
    reportRendererDeviceLoss(event, { recoveryAttempted: false });

    expect(console.error).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenLastCalledWith(
      '[RendererFailure] kind="device_lost" renderer_mode="webgl2-fallback" recovery_attempted="no" error="fallback context lost"',
    );
  });

  it("logs a fallback initialization failure as its own kind", () => {
    reportRendererRecoveryFailure(new Error("fallback init failed"), "webgpu");

    expect(console.error).toHaveBeenCalledWith(
      '[RendererFailure] kind="recovery_failed" renderer_mode="webgpu" error="fallback init failed"',
    );
  });
});
