import { Schema } from "effect";

export const VISIT_REPORT_PATH = "/api/visit-report";
export const VISIT_REPORT_BYTES = 512;

export const VisitReport = Schema.Struct({
  engine: Schema.optional(Schema.Literals(["webgpu", "webgl2-fallback"])),
  fallbackReason: Schema.optional(
    Schema.Literals([
      "webgpu-compatibility-only",
      "webgpu-device-lost",
      "webgpu-init-error",
      "webgpu-init-timeout",
      "webgpu-silent-fallback",
    ]),
  ),
  phone: Schema.Boolean,
  startMs: Schema.optional(Schema.Int),
  longestFrameMs: Schema.Int,
  frames: Schema.Int,
  slowFrames: Schema.Int,
});
export type VisitReport = typeof VisitReport.Type;
