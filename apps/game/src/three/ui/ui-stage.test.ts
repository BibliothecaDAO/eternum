import { type Camera, type Object3D, Scene, type RenderTarget } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { spinner } from "./parts/spinner";
import { type UiLayer, UiStage } from "./ui-stage";
import type { UiPainter } from "./ui-view";

afterEach(() => vi.restoreAllMocks());

const PAGE = { left: 0, top: 0, right: 100, bottom: 100 };
const place = { mainScene: new Scene(), mainCamera: {} as Camera, sceneName: "home" };

const stageThat = (keepsDrawing: boolean) => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({})) as never);
  let target: RenderTarget | null = null;
  const kept: RenderTarget[] = [];
  const renderer = {
    autoClear: false,
    shadowMap: { enabled: true },
    initTexture: () => {},
    copyTextureToTexture: () => {},
    getRenderTarget: () => target,
    setRenderTarget: (next: RenderTarget | null) => void (target = next),
    render: (_scene: Object3D, _camera: Camera) => void (target && kept.push(target)),
  };
  let stale = false;
  let draw: UiLayer["draw"] = () => {};
  const layer: UiLayer = {
    draw: (painter) => draw(painter),
    takeStale: () => {
      const was = stale;
      stale = false;
      return was;
    },
  };
  const stage = new UiStage({
    backend: { renderer, applyRenderVisuals: () => {}, renderFrame: () => {} } as never,
    layers: () => [layer],
    size: { width: 100, height: 100, ratio: 2, sceneRatio: 1, origin: [0, 0] },
    sceneSamples: 0,
    keepsDrawing,
  });
  return {
    drawnIn: (frames: number) => {
      kept.length = 0;
      for (let frame = 0; frame < frames; frame += 1) stage.renderFrame(place);
      return kept.map(({ width, height }) => [width, height]);
    },
    change: (next: (painter: UiPainter) => void) => {
      stale = true;
      draw = next;
    },
  };
};

it("draws a still interface once at the screen's own size, and again only when it changes", () => {
  const { drawnIn, change } = stageThat(true);
  expect(drawnIn(5)).toEqual([[200, 200]]);
  expect(drawnIn(5)).toEqual([]);
  change(() => {});
  expect(drawnIn(5)).toEqual([[200, 200]]);
});

it("keeps drawing while something waits with a turning ring, and rests once it is gone", () => {
  const { drawnIn, change } = stageThat(true);
  const ring = spinner([1, 1, 1, 1], 20);
  if (ring.kind !== "ring") throw new Error("the spinner is no ring");
  change((painter) => painter.ring(0, 0, ring, PAGE));
  expect(drawnIn(5)).toHaveLength(5);
  change(() => {});
  drawnIn(1);
  expect(drawnIn(5)).toEqual([]);
});

it("keeps no drawing where the interface moves", () => {
  expect(stageThat(false).drawnIn(5)).toEqual([]);
});
