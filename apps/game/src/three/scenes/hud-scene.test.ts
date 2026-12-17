import { configManager } from "@bibliothecadao/eternum";
import { PerspectiveCamera, Scene } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioManager } from "@/audio/core/AudioManager";
import { createStorage } from "@/audio/core/media-doubles.test-fixture";
import { markWorldInteractive } from "@/game-entry/world-interactive";
import { resetGameEnd } from "@/three/effects/endgame/state";
import { AmbienceManager } from "@/three/managers/ambience-manager";
import { runRendererFrame } from "@/three/renderer-frame-runtime";
import type { SceneManager } from "@/three/scene-manager";
import { SceneName } from "@/three/types";
import { type HeardAmbience, hearAmbience } from "@/ui/features/frontier/ambience/ambience-heard.test-fixture";
import { frontierAmbience } from "@/ui/features/frontier/ambience/frontier-ambience";
import { GAME_FAMILIES } from "../../../../../config/source/common/native-preset-modes";
import HUDScene from "./hud-scene";

const sceneIn = (mode: keyof typeof GAME_FAMILIES) => {
  vi.spyOn(configManager, "getFamily").mockReturnValue(GAME_FAMILIES[mode]);
  return new HUDScene({} as SceneManager);
};

beforeEach(() => {
  vi.stubGlobal("window", { innerWidth: 1920, innerHeight: 1080 });
  vi.stubGlobal("localStorage", createStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the HUD scene's ambience", () => {
  it("runs today's time-of-day layers outside Frontier, as before, and never Frontier's beds", () => {
    const layers = vi.spyOn(AmbienceManager.prototype, "update");
    const layersGone = vi.spyOn(AmbienceManager.prototype, "dispose");
    const beds = vi.spyOn(frontierAmbience, "update");
    const bedsStopped = vi.spyOn(frontierAmbience, "stop");
    const scene = sceneIn("blitz");
    scene.update(0.016, 40);
    const weather = scene.getWeatherState();

    expect(layers).toHaveBeenCalledWith(40, weather.type, 0.016, weather.rainIntensity, weather.stormIntensity);
    expect(beds).not.toHaveBeenCalled();
    scene.destroy();
    expect(layersGone).toHaveBeenCalledTimes(1);
    expect(bedsStopped).not.toHaveBeenCalled();
  });

  it("runs Frontier's beds in Frontier with the weather each frame, and none of today's layers", () => {
    const layers = vi.spyOn(AmbienceManager.prototype, "update");
    const beds = vi.spyOn(frontierAmbience, "update");
    const bedsStopped = vi.spyOn(frontierAmbience, "stop");
    const scene = sceneIn("frontier");
    scene.update(0.016, 40);

    expect(layers).not.toHaveBeenCalled();
    expect(beds).toHaveBeenCalledWith(0.016, scene.getWeatherState());
    scene.destroy();
    expect(bedsStopped).toHaveBeenCalledTimes(1);
  });
});

describe("the season's end, as the renderer's frames play it", () => {
  const GAME = 4242;
  const camera = new PerspectiveCamera();
  const world = {
    getCurrentCameraView: () => undefined,
    getInteractionOverlayScene: () => new Scene(),
    getScene: () => new Scene(),
    hasActiveLabelAnimations: () => false,
    setWeatherAtmosphereState: () => {},
    update: () => {},
    advanceGameEnd: () => {},
  };
  /** Frames of 0.1 s each, the game ended or not, every bed's load answered before the next. */
  const frames = async (scene: HUDScene, hear: HeardAmbience, count: number, ended: boolean) => {
    for (let frame = 0; frame < count; frame += 1) {
      runRendererFrame({
        backend: { renderer: {}, renderFrame: () => {} } as never,
        camera,
        captureStatsSample: () => {},
        currentScene: SceneName.WorldMap,
        currentTime: 0,
        cycleProgress: 50,
        deltaTime: 0.1,
        gameEnd: { gameId: GAME, ended },
        worldmapScene: world,
        hexceptionScene: world,
        hudScene: scene,
        labelRuntime: { render: () => {}, shouldRender: () => false },
      });
      await hear.loaded();
      hear.advance(0.1);
    }
  };
  let hear: HeardAmbience;
  let scene: HUDScene;

  beforeEach(async () => {
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    markWorldInteractive();
    hear = await hearAmbience();
    scene = sceneIn("frontier");
    frontierAmbience.setPlace({ area: "surface", hour: null, realmLevel: null });
  });

  afterEach(() => {
    scene.destroy();
    frontierAmbience.setPlace(null);
    AudioManager.getInstance().dispose();
    resetGameEnd();
  });

  it("holds Frontier's beds through the end's veil, then fades them out over 3 s once the world stands still, and stops them", async () => {
    const seasonOver = vi.spyOn(configManager, "isGameOver").mockReturnValue(false);
    await frames(scene, hear, 40, false);
    expect(hear.sounding()).toEqual([{ bed: "ambient.frontier.surface", share: expect.closeTo(1, 10) }]);

    seasonOver.mockReturnValue(true);
    await frames(scene, hear, 85, true);
    expect(hear.sounding()).toEqual([{ bed: "ambient.frontier.surface", share: expect.closeTo(1, 10) }]);
    // The veil settles 9 s after the end and the world stands still: 1.5 s on, the bed is half way out.
    await frames(scene, hear, 20, true);
    expect(hear.sounding()).toEqual([{ bed: "ambient.frontier.surface", share: expect.closeTo(0.5, 1) }]);
    await frames(scene, hear, 25, true);
    expect(hear.sources()).toEqual([]);
  });

  it("holds them while the world stands still at a Frontier day's end, as before", async () => {
    vi.spyOn(configManager, "isGameOver").mockReturnValue(false);
    await frames(scene, hear, 40, false);
    await frames(scene, hear, 130, true);
    expect(hear.sounding()).toEqual([{ bed: "ambient.frontier.surface", share: expect.closeTo(1, 10) }]);
  });
});
