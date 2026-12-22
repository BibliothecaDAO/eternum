import type { AspectId } from "@bibliothecadao/types";

import { Color, PerspectiveCamera, Scene } from "three";

import { drawFirstTimeInSteps } from "@/three/first-draw-steps";
import { resolveRendererTargetPixelRatio } from "@/three/renderer-display-runtime";
import {
  advanceRaceWorld,
  createRaceWorld,
  disposeRaceWorld,
  fitRaceWorld,
  type RaceWorld,
  settleRaceWorld,
  standTowers,
} from "@/three/race/aspect-race-scene";
import {
  projectRacePlateAnchors,
  type RaceDeep,
  type RaceTowerEntry,
  SEASON_RACE_LOOKS,
} from "@/three/race/aspect-race-world";
import { type RaceBackendInput, runRaceLoop, startRaceBackend } from "@/three/race/race-backend";
import type { UiStageSize } from "@/three/ui/ui-canvas";
import { UiStage } from "@/three/ui/ui-stage";
import type { UiView } from "@/three/ui/ui-view";

export interface TowerFoot {
  aspectId: AspectId;
  x: number;
  y: number;
}

export interface SeasonStageInput extends Omit<RaceBackendInput, "size"> {
  host: HTMLElement;
  surface: HTMLElement;
  view: UiView;
  layout: keyof typeof SEASON_RACE_LOOKS;
  deep: RaceDeep;
  standings: readonly RaceTowerEntry[];
  finishHeight: number;
  onTowerFeet(feet: readonly TowerFoot[]): void;
  onSceneShown(): void;
  onError(cause: unknown): void;
}

export interface SeasonStage {
  setStandings(standings: readonly RaceTowerEntry[], finishHeight: number): void;
  setPaused(paused: boolean): void;
  dispose(): void;
}

const SCENE_NAME = "season";
const SHARPEST_INTERFACE_RATIO = 3;
const SCENE_RESTS_FOR_SECONDS = 0.5;
const FOOT_RANGE = [3, 97] as const;

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export async function mountSeasonStage(input: SeasonStageInput): Promise<SeasonStage> {
  const { host, surface, view, onError } = input;
  const look = SEASON_RACE_LOOKS[input.layout];
  const canvasSize = (): [width: number, height: number] => [
    Math.max(1, host.clientWidth),
    Math.max(1, host.clientHeight),
  ];
  const { backend, display } = await startRaceBackend({ ...input, size: canvasSize }, { antialias: false });
  const stageSize = (): UiStageSize => {
    const [width, height] = canvasSize();
    const outer = host.getBoundingClientRect();
    const inner = surface.getBoundingClientRect();
    return {
      width,
      height,
      ratio: resolveRendererTargetPixelRatio({
        devicePixelRatio: window.devicePixelRatio,
        cap: SHARPEST_INTERFACE_RATIO,
      }),
      sceneRatio: display.pixelRatio,
      origin: [inner.left - outer.left, inner.top - outer.top],
    };
  };
  const stage = new UiStage(backend, view, stageSize());
  const discard = () => {
    stage.dispose();
    backend.dispose();
  };
  const sky = new Scene();
  sky.background = new Color(look.fog.color);
  const camera = new PerspectiveCamera();
  let world: RaceWorld | null = null;
  let sceneShown = false;
  let sceneIsStale = true;
  let stillFor = SCENE_RESTS_FOR_SECONDS;
  let disposed = false;
  let { standings, finishHeight } = input;

  const showTowerFeet = () => {
    if (!world) return;
    const size = stageSize();
    input.onTowerFeet(
      projectRacePlateAnchors(world.camera, world.entries, world.towerHeights, FOOT_RANGE).map((anchor) => ({
        aspectId: anchor.aspectId,
        x: (anchor.leftPercent / 100) * size.width - size.origin[0],
        y: (anchor.topPercent / 100) * size.height - size.origin[1],
      })),
    );
  };
  const draw = (seconds: number) => {
    sceneIsStale = false;
    if (!world || !sceneShown) return stage.render(sky, camera, SCENE_NAME);
    if (display.seasonMovesAtRest) advanceRaceWorld(world, seconds);
    else settleRaceWorld(world);
    stage.render(world.scene, world.camera, SCENE_NAME);
  };
  const advance = (seconds: number) => {
    view.advance(seconds);
    stillFor = view.atRest ? stillFor + seconds : 0;
    if (sceneIsStale || (display.seasonMovesAtRest && stillFor >= SCENE_RESTS_FOR_SECONDS)) draw(seconds);
    else if (!view.atRest) stage.present(SCENE_NAME);
  };
  const fit = () => {
    const size = stageSize();
    stage.resize(size);
    if (world) fitRaceWorld(world, look, size.width / size.height);
    showTowerFeet();
    sceneIsStale = true;
  };
  const openScene = async () => {
    const [width, height] = canvasSize();
    const built = await createRaceWorld({
      deep: input.deep,
      standings,
      finishHeight,
      renderer: stage.sceneCompiler,
      display,
      look,
      aspect: width / height,
    });
    if (disposed) return disposeRaceWorld(built);
    world = built;
    standTowers(built, standings, finishHeight);
    fit();
    await drawFirstTimeInSteps(built.scene, async () => {
      if (disposed) return false;
      built.sun.shadow.needsUpdate = true;
      stage.renderScene(built.scene, built.camera);
      await nextFrame();
      return !disposed;
    });
    if (disposed) return;
    sceneShown = true;
    sceneIsStale = true;
    input.onSceneShown();
  };

  const sizes = new ResizeObserver(fit);
  sizes.observe(host);
  sizes.observe(surface);

  let stopLoop: (() => void) | null = null;
  const canvas = backend.renderer.domElement;
  host.append(canvas);
  fit();
  draw(0);
  void openScene().catch((cause: unknown) => {
    if (!disposed) onError(cause);
  });

  return {
    setStandings: (shown, height) => {
      standings = shown;
      finishHeight = height;
      if (!world) return;
      standTowers(world, standings, finishHeight);
      sceneIsStale = true;
      showTowerFeet();
    },
    setPaused: (paused) => {
      if (paused === (stopLoop === null)) return;
      stopLoop?.();
      sceneIsStale = true;
      stopLoop = paused ? null : runRaceLoop(display.maxFps, advance, onError);
    },
    dispose: () => {
      disposed = true;
      stopLoop?.();
      sizes.disconnect();
      if (world) disposeRaceWorld(world);
      discard();
      canvas.remove();
    },
  };
}
