import { env } from "../../../env";
import { readGraphicsPreferences } from "@/three/graphics-preferences";
import { resolveRendererAnimationFrameState } from "@/three/renderer-animation-runtime";
import type { RendererBackend, RendererDeviceLostEvent, RendererSurfaceLike } from "@/three/renderer-backend";
import { initializeRendererBackendRuntime } from "@/three/renderer-backend-runtime";
import { resolveRendererTargetPixelRatio } from "@/three/renderer-display-runtime";
import { configureGltfTextureSupport } from "@/three/utils/utils";
import { raceDisplay, type RaceDisplay } from "./race-display";

export interface RaceBackendInput {
  isMobileDevice: boolean;
  search: string;
  size(): [width: number, height: number];
  onDeviceLost?(event: RendererDeviceLostEvent): void;
}

const MAX_FRAME_DELTA_SECONDS = 0.05;

export async function startRaceBackend(
  input: RaceBackendInput,
  { antialias }: { antialias: boolean },
): Promise<{ backend: RendererBackend & { renderer: RendererSurfaceLike }; display: RaceDisplay }> {
  let display: RaceDisplay | undefined;
  const { backend, renderer } = await initializeRendererBackendRuntime({
    envBuildMode: env.VITE_PUBLIC_RENDERER_BUILD_MODE,
    isMobileDevice: input.isMobileDevice,
    onDeviceLost: input.onDeviceLost,
    pixelRatio: resolveRendererTargetPixelRatio({ devicePixelRatio: window.devicePixelRatio, cap: 1 }),
    settleGraphics: (device) => {
      display = raceDisplay(device, readGraphicsPreferences(localStorage, device), window.devicePixelRatio);
    },
    search: input.search,
    view: { antialias, setsCanvasStyle: false, size: input.size },
  });
  if (!display) throw new Error("The race's renderer started without settling its display");
  const [width, height] = input.size();
  backend.applyRenderVisuals({ pixelRatio: display.pixelRatio, shadows: display.shadows, width, height });
  configureGltfTextureSupport(renderer);
  return { backend, display };
}

export function runRaceLoop(
  maxFps: number,
  draw: (seconds: number) => void,
  onError?: (error: unknown) => void,
): () => void {
  let timing = { lastTime: 0, lastFrameTime: 0 };
  let frame = requestAnimationFrame(function tick(time) {
    frame = requestAnimationFrame(tick);
    const state = resolveRendererAnimationFrameState({ ...timing, getCurrentTime: () => time, targetFPS: maxFps });
    timing = state;
    if (state.shouldSkipFrame) return;
    try {
      draw(Math.min(MAX_FRAME_DELTA_SECONDS, state.deltaTime));
    } catch (error) {
      cancelAnimationFrame(frame);
      onError?.(error);
    }
  });
  return () => cancelAnimationFrame(frame);
}
