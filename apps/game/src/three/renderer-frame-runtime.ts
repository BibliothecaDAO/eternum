import type { WeatherPlace } from "./managers/weather-front";
import { advanceGameEnd } from "./effects/endgame/state";
import type { endgameFrame } from "./effects/endgame/sequence";
import type { Camera, Scene } from "three";
import { runWithFrameWorkOwner } from "./frame-work-owner";
import { markPresentedResults } from "./presented-results";
import { setRendererDiagnosticSceneName } from "./renderer-diagnostics";
import type { MatchDisplay } from "./app-screen";
import type { RendererOverlayPass } from "./renderer-backend";
import { SceneName } from "./types";

interface RendererFrameSceneController {
  syncWeatherPlace(): WeatherPlace | undefined;
  getInteractionOverlayScene(): Scene;
  getScene(): Scene;
  onFrameRendered?(atMs: number): void;
  isReadyToRender?(): boolean;
  setWeatherAtmosphereState(weatherState: unknown): void;
  setAnimationsPaused?(paused: boolean): void;
  update(deltaTime: number): void;
}

interface RendererFrameHudController {
  getCamera(): Camera;
  getScene(): Scene;
  getWeatherState(): unknown;
  settle(deltaTime: number): void;
  update(deltaTime: number, cycleProgress: number, place: WeatherPlace | undefined, reducedMotion: boolean): void;
}

interface ResolvedRendererFrame {
  overlayPasses: RendererOverlayPass[];
  scene: Scene;
  sceneController: RendererFrameSceneController;
  sceneName: SceneName;
}

interface RunRendererFrameInput {
  display: Pick<MatchDisplay, "advance" | "renderFrame">;
  camera: Camera;
  captureStatsSample: () => void;
  currentScene: SceneName | undefined;
  currentTime: number;
  cycleProgress: number;
  reducedMotion: boolean;
  deltaTime: number;
  gameEnd: { gameId: number; ended: boolean };
  hexceptionScene: RendererFrameSceneController;
  hudScene: RendererFrameHudController;
  now?: () => number;
  worldmapScene: RendererFrameSceneController & {
    advanceGameEnd(frame: ReturnType<typeof endgameFrame>, delta: number): void;
  };
}

export function runRendererFrame(input: RunRendererFrameInput): boolean {
  const endgame = advanceGameEnd(input.gameEnd.gameId, input.gameEnd.ended, input.deltaTime);
  input.worldmapScene.advanceGameEnd(endgame, input.deltaTime);
  const resolvedFrame = resolveRendererFrame({
    camera: input.camera,
    currentScene: input.currentScene,
    hexceptionScene: input.hexceptionScene,
    hudScene: input.hudScene,
    worldmapScene: input.worldmapScene,
  });
  if (!resolvedFrame) {
    return false;
  }

  const place = resolvedFrame.sceneController.syncWeatherPlace();
  if (endgame.finished) input.hudScene.settle(input.deltaTime);
  else input.hudScene.update(input.deltaTime, input.cycleProgress, place, input.reducedMotion);
  const weatherState = input.hudScene.getWeatherState();
  resolvedFrame.sceneController.setAnimationsPaused?.(endgame.finished);
  resolvedFrame.sceneController.setWeatherAtmosphereState(weatherState);
  resolvedFrame.sceneController.update(input.deltaTime);
  // Keep the transition frame while asynchronous preparation owns the incoming scene.
  // Drawing it now would synchronously compile pipelines that are still being prepared.
  if (resolvedFrame.sceneController.isReadyToRender?.() === false) return false;

  input.display.advance(input.deltaTime);
  renderResolvedRendererFrame({
    display: input.display,
    camera: input.camera,
    resolvedFrame,
  });
  markPresentedResults();
  resolvedFrame.sceneController.onFrameRendered?.(input.now?.() ?? performance.now());
  input.captureStatsSample();

  return true;
}

function resolveRendererFrame(input: {
  camera: Camera;
  currentScene: SceneName | undefined;
  hexceptionScene: RendererFrameSceneController;
  hudScene: RendererFrameHudController;
  worldmapScene: RendererFrameSceneController;
}): ResolvedRendererFrame | null {
  if (!input.currentScene) {
    return null;
  }

  const sceneController = resolveActiveSceneController({
    currentScene: input.currentScene,
    hexceptionScene: input.hexceptionScene,
    worldmapScene: input.worldmapScene,
  });
  return {
    overlayPasses: resolveRendererFrameOverlayPasses({
      camera: input.camera,
      hudScene: input.hudScene,
      sceneController,
    }),
    scene: sceneController.getScene(),
    sceneController,
    sceneName: input.currentScene,
  };
}

function resolveActiveSceneController(input: {
  currentScene: SceneName;
  hexceptionScene: RendererFrameSceneController;
  worldmapScene: RendererFrameSceneController;
}): RendererFrameSceneController {
  const isWorldMap = input.currentScene === SceneName.WorldMap;

  if (isWorldMap) {
    return input.worldmapScene;
  }

  return input.hexceptionScene;
}

function resolveRendererFrameOverlayPasses(input: {
  camera: Camera;
  hudScene: RendererFrameHudController;
  sceneController: RendererFrameSceneController;
}): RendererOverlayPass[] {
  return [
    {
      camera: input.camera,
      name: "world-interaction",
      scene: input.sceneController.getInteractionOverlayScene(),
    },
    {
      camera: input.hudScene.getCamera(),
      name: "hud",
      scene: input.hudScene.getScene(),
    },
  ];
}

function renderResolvedRendererFrame(input: {
  display: Pick<MatchDisplay, "advance" | "renderFrame">;
  camera: Camera;
  resolvedFrame: ResolvedRendererFrame;
}): void {
  runWithFrameWorkOwner("render:backend", () =>
    input.display.renderFrame({
      mainCamera: input.camera,
      mainScene: input.resolvedFrame.scene,
      overlayPasses: input.resolvedFrame.overlayPasses,
      sceneName: input.resolvedFrame.sceneName,
    }),
  );
  setRendererDiagnosticSceneName(input.resolvedFrame.sceneName);
}
