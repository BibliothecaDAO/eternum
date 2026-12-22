import type { RendererBackend, RendererSurfaceLike } from "@/three/renderer-backend";
import {
  advanceRaceWorld,
  createRaceWorld,
  disposeRaceWorld,
  fitRaceWorld,
  settleRaceWorld,
  type RaceWorld,
  standTowers,
} from "./aspect-race-scene";
import {
  HOME_RACE_LOOK,
  projectRacePlateAnchors,
  type RaceDeep,
  type RaceTowerEntry,
  type TowerPlateAnchor,
} from "./aspect-race-world";
import { type RaceBackendInput, runRaceLoop, startRaceBackend } from "./race-backend";
import type { RaceDisplay } from "./race-display";

export interface AspectRaceRendererHandle {
  readonly canvas: HTMLCanvasElement;
  setStandings(entries: readonly RaceTowerEntry[], finishHeight: number): void;
  setPaused(paused: boolean): void;
  dispose(): void;
}

export interface MountAspectRaceRendererInput extends RaceBackendInput {
  standings: readonly RaceTowerEntry[];
  finishHeight: number;
  deep: RaceDeep;
  onAnchors?(anchors: readonly TowerPlateAnchor[]): void;
  onError?(error: unknown): void;
}

interface RaceRuntime extends RaceWorld {
  backend: RendererBackend & { renderer: RendererSurfaceLike };
  display: RaceDisplay;
  finishHeight: number;
  paused: boolean;
  disposed: boolean;
}

export async function mountAspectRaceRenderer(input: MountAspectRaceRendererInput): Promise<AspectRaceRendererHandle> {
  const runtime = await createRaceRuntime(input);
  const publishAnchors = () => {
    input.onAnchors?.(projectRacePlateAnchors(runtime.camera, runtime.entries, runtime.towerHeights));
  };
  const renderOnce = () => {
    if (runtime.disposed) return;
    if (!runtime.display.movesAtRest) settleRaceWorld(runtime);
    renderRace(runtime);
  };
  const standsStill = () => runtime.paused || !runtime.display.movesAtRest;
  let stopLoop = () => {};
  const syncLoop = () => {
    stopLoop();
    stopLoop =
      standsStill() || runtime.disposed
        ? () => {}
        : runRaceLoop(
            runtime.display.maxFps,
            (seconds) => {
              advanceRaceWorld(runtime, seconds);
              renderRace(runtime);
            },
            input.onError,
          );
  };

  const canvas = runtime.backend.renderer.domElement;
  const resizeObserver = observeCanvas(canvas, () => {
    if (!canvas.isConnected) return;
    resizeRaceView(canvas, runtime);
    publishAnchors();
    if (standsStill()) renderOnce();
  });

  publishAnchors();
  renderOnce();

  return {
    canvas,
    setStandings: (entries, finishHeight) => {
      if (runtime.disposed) return;
      runtime.finishHeight = finishHeight;
      standTowers(runtime, entries, finishHeight);
      publishAnchors();
      if (standsStill()) renderOnce();
    },
    setPaused: (paused) => {
      if (runtime.disposed || runtime.paused === paused) return;
      runtime.paused = paused;
      syncLoop();
      if (!paused && standsStill()) renderOnce();
    },
    dispose: () => {
      if (runtime.disposed) return;
      runtime.disposed = true;
      syncLoop();
      resizeObserver.disconnect();
      disposeRaceWorld(runtime);
      runtime.backend.dispose();
    },
  };
}

async function createRaceRuntime(input: MountAspectRaceRendererInput): Promise<RaceRuntime> {
  const [width, height] = input.size();
  const { backend, display } = await startRaceBackend(input, { antialias: true });

  try {
    const world = await createRaceWorld({
      ...input,
      renderer: backend.renderer,
      display,
      look: HOME_RACE_LOOK,
      aspect: width / height,
    });
    return { ...world, backend, display, finishHeight: input.finishHeight, paused: true, disposed: false };
  } catch (error) {
    backend.dispose();
    throw error;
  }
}

function renderRace({ backend, scene, camera }: RaceRuntime): void {
  backend.renderFrame({ mainScene: scene, mainCamera: camera, sceneName: "race" });
}

function observeCanvas(canvas: HTMLCanvasElement, onResize: () => void): ResizeObserver {
  const observer = new ResizeObserver(onResize);
  observer.observe(canvas);
  return observer;
}

function resizeRaceView(canvas: HTMLCanvasElement, runtime: RaceRuntime): void {
  if (runtime.disposed) return;
  const [width, height] = canvasSize(canvas);
  runtime.backend.resize(width, height);
  fitRaceWorld(runtime, HOME_RACE_LOOK, width / height);
}

function canvasSize(canvas: HTMLCanvasElement): [width: number, height: number] {
  const bounds = canvas.getBoundingClientRect();
  return [Math.max(1, Math.floor(bounds.width)), Math.max(1, Math.floor(bounds.height))];
}
