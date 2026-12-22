import { PerspectiveCamera, Scene } from "three";
import { expect, it } from "vitest";

import { runRendererFrame } from "./renderer-frame-runtime";
import { SceneName } from "./types";

const frameDrawing = (drawMap: () => void) => {
  const shown: string[] = [];
  const camera = new PerspectiveCamera();
  const world = {
    getCurrentCameraView: () => undefined,
    getInteractionOverlayScene: () => new Scene(),
    getScene: () => new Scene(),
    hasActiveLabelAnimations: () => false,
    setWeatherAtmosphereState: () => {},
    update: () => {},
    advanceGameEnd: () => {},
    onFrameRendered: () => shown.push("plates"),
  };
  const run = () =>
    runRendererFrame({
      backend: {
        renderer: {},
        renderFrame: () => {
          drawMap();
          shown.push("map");
        },
      } as never,
      camera,
      captureStatsSample: () => {},
      currentScene: SceneName.WorldMap,
      currentTime: 0,
      cycleProgress: 0,
      deltaTime: 1 / 60,
      gameEnd: { gameId: 1, ended: false },
      worldmapScene: world,
      hexceptionScene: world,
      hudScene: {
        getCamera: () => camera,
        getScene: () => new Scene(),
        getWeatherState: () => ({ intensity: 0, stormIntensity: 0 }),
        update: () => {},
        settle: () => {},
      },
      labelRuntime: { render: () => shown.push("labels"), shouldRender: () => true },
    });
  return { shown, run };
};

it("places the map's labels and plates only once the map is drawn", () => {
  const { shown, run } = frameDrawing(() => {});
  run();
  expect(shown).toEqual(["map", "labels", "labels", "plates"]);
});

it("leaves every label where the last drawn frame put it when a frame fails to draw", () => {
  const { shown, run } = frameDrawing(() => {
    throw new Error("device lost");
  });
  expect(run).toThrow("device lost");
  expect(shown).toEqual([]);
});
