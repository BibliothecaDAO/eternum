import { VISIT_REPORT_PATH } from "@realms-world/identity";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { markSceneRequested } from "@/game-entry/scene-request";
import { createRendererInitDiagnostics } from "@/three/renderer-backend";
import { syncRendererBackendDiagnostics } from "@/three/renderer-diagnostics";
import { markGameEntryMilestone } from "@/ui/layouts/game-entry-timeline";
import { countFrame, pauseFrameCount, reportVisitOnLeave } from "./visit-report";

let now = 0;
const sendBeacon = vi.fn<(url: string, body: string) => boolean>(() => true);
const turn = (visibilityState: DocumentVisibilityState) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibilityState);
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { sendBeacon }));
  vi.stubGlobal(
    "performance",
    Object.assign(Object.create(performance), { now: () => now, mark: () => undefined, getEntriesByType: () => [] }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("sends one message a visit, when the page is first hidden, with the first start and every frame drawn", () => {
  reportVisitOnLeave(true);
  now = 2_000;
  markSceneRequested();
  syncRendererBackendDiagnostics(
    createRendererInitDiagnostics({
      activeMode: "webgl2-fallback",
      buildMode: "webgpu-auto",
      fallbackReason: "webgpu-init-error:the adapter's own words",
      requestedMode: "webgpu-auto",
    }),
  );
  for (const at of [3_000, 3_016, 8_116, 8_166]) countFrame(at);
  now = 9_500;
  markGameEntryMilestone("world-interactive");
  pauseFrameCount();
  for (const at of [60_000, 60_051]) countFrame(at);
  now = 70_000;
  markSceneRequested();
  markGameEntryMilestone("world-interactive");

  turn("visible");
  expect(sendBeacon).not.toHaveBeenCalled();
  turn("hidden");
  turn("visible");
  turn("hidden");

  expect(sendBeacon.mock.calls.map(([url, body]) => ({ url, ...JSON.parse(body) }))).toEqual([
    {
      url: VISIT_REPORT_PATH,
      engine: "webgl2-fallback",
      fallbackReason: "webgpu-init-error",
      phone: true,
      startMs: 7_500,
      longestFrameMs: 5_100,
      frames: 4,
      slowFrames: 2,
    },
  ]);
});
