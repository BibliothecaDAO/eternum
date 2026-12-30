import { VISIT_REPORT_PATH, type VisitReport } from "@realms-world/identity";

import type { RendererFallbackReason } from "@/three/renderer-backend";
import { snapshotRendererDiagnostics } from "@/three/renderer-diagnostics";
import { GAME_ENTRY_TIMELINE_EVENT_NAME, getGameEntryTimelineSnapshot } from "@/ui/layouts/game-entry-timeline";

const SLOW_FRAME_MS = 50;

let isWatching = false;
let startMs: number | undefined;
let lastFrameAt: number | undefined;
let longestFrameMs = 0;
let frames = 0;
let slowFrames = 0;

export function reportVisitOnLeave(phone: boolean): void {
  if (isWatching) return;
  isWatching = true;
  addEventListener(GAME_ENTRY_TIMELINE_EVENT_NAME, keepFirstStart);
  const sendOnceHidden = () => {
    if (document.visibilityState !== "hidden") return;
    document.removeEventListener("visibilitychange", sendOnceHidden);
    sendVisit(phone);
  };
  document.addEventListener("visibilitychange", sendOnceHidden);
}

export function countFrame(at: number): void {
  if (lastFrameAt !== undefined) {
    const frameMs = at - lastFrameAt;
    frames += 1;
    if (frameMs > SLOW_FRAME_MS) slowFrames += 1;
    longestFrameMs = Math.max(longestFrameMs, frameMs);
  }
  lastFrameAt = at;
}

export function pauseFrameCount(): void {
  lastFrameAt = undefined;
}

function keepFirstStart(): void {
  const { milestones } = getGameEntryTimelineSnapshot();
  const reachedAt = (name: string) => milestones.find((milestone) => milestone.name === name)?.timestamp;
  const playableAt = reachedAt("world-interactive");
  if (playableAt === undefined) return;
  startMs = Math.round(playableAt - (reachedAt("entry-requested") ?? 0));
  removeEventListener(GAME_ENTRY_TIMELINE_EVENT_NAME, keepFirstStart);
}

function sendVisit(phone: boolean): void {
  const { activeMode, fallbackReason } = snapshotRendererDiagnostics();
  const visit: VisitReport = {
    engine: activeMode ?? undefined,
    fallbackReason: reasonWithoutItsText(fallbackReason),
    phone,
    startMs,
    longestFrameMs: Math.round(longestFrameMs),
    frames,
    slowFrames,
  };
  navigator.sendBeacon(VISIT_REPORT_PATH, JSON.stringify(visit));
}

function reasonWithoutItsText(reason: RendererFallbackReason): VisitReport["fallbackReason"] {
  if (reason === null) return undefined;
  return isInitError(reason) ? "webgpu-init-error" : reason;
}

const isInitError = (reason: string): reason is `webgpu-init-error:${string}` =>
  reason.startsWith("webgpu-init-error:");
