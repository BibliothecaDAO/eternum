import { Camera, Object3D, Scene, type RenderTarget } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { createPipelineCompiler, type PipelineCompilingRenderer } from "@/three/pipeline-compiler";

import { spinner } from "./parts/spinner";
import { type UiLayer, UiStage } from "./ui-stage";
import type { UiPainter } from "./ui-view";

afterEach(() => vi.restoreAllMocks());

const PAGE = { left: 0, top: 0, right: 100, bottom: 100 };
const place = { mainScene: new Scene(), mainCamera: {} as Camera, sceneName: "home" };

const stageThat = (keepsDrawing: boolean, page = { width: 100, height: 100, ratio: 2 }) => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({})) as never);
  let target: RenderTarget | null = null;
  const kept: { width: number; height: number }[] = [];
  const ready = new Set<RenderTarget>();
  const refused: string[] = [];
  const makeReady = (picture: RenderTarget) => {
    ready.add(picture);
    picture.addEventListener("dispose", () => ready.delete(picture));
  };
  const renderer = {
    autoClear: false,
    shadowMap: { enabled: true },
    initTexture: () => {},
    copyTextureToTexture: () => {},
    initRenderTarget: makeReady,
    compileAsync: async (...[, , , onProgress]: Parameters<NonNullable<PipelineCompilingRenderer["compileAsync"]>>) => {
      const picture = target;
      if (picture) makeReady(picture);
      for (const loaded of [1, 4]) {
        await Promise.resolve();
        if (picture && !ready.has(picture)) refused.push(`piece ${loaded}`);
        onProgress?.({ loaded, total: 4 });
      }
    },
    getRenderTarget: () => target,
    setRenderTarget: (next: RenderTarget | null) => void (target = next),
    render: (_scene: Object3D, _camera: Camera) => {
      if (!target) return;
      const { x, y, z, w } = target.scissor;
      expect([x + z <= target.width, y + w <= target.height]).toEqual([true, true]);
      kept.push({ width: z, height: w });
    },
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
  const overlays: UiLayer[] = [];
  const stage = new UiStage({
    backend: { renderer, applyRenderVisuals: () => {}, renderFrame: () => {} } as never,
    layers: () => [layer, ...overlays],
    size: { ...page, sceneRatio: 1, origin: [0, 0] },
    sceneSamples: 0,
    keepsDrawing,
  });
  return {
    stage,
    overlays,
    refused,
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

it("requires a frame until every waiting screen can lift", async () => {
  const { stage } = stageThat(true);
  const frames = [stage.nextPaint(), stage.nextPaint()];
  expect(stage.needsPaint).toBe(true);
  stage.present(place.sceneName);
  await Promise.all(frames);
  expect(stage.needsPaint).toBe(false);
  stage.dispose();
});

it("draws a still interface once at the screen's own size, and again only when it changes", () => {
  const { drawnIn, change } = stageThat(true);
  expect(drawnIn(5)).toEqual([[200, 200]]);
  expect(drawnIn(5)).toEqual([]);
  change(() => {});
  expect(drawnIn(5)).toEqual([]);
});

it("never draws past a kept interface whose size is no whole number of pixels", () => {
  expect(stageThat(true, { width: 411, height: 731, ratio: 2.625 }).drawnIn(1)).toEqual([[1078, 1918]]);
});

it("draws again only the parts of a kept interface that changed", () => {
  const { drawnIn, change } = stageThat(true);
  const draw = (clock: number, gauge: number) => (painter: UiPainter) => {
    painter.plate(0, 0, 50, 10, { fill: [1, 1, 1, clock] }, PAGE);
    painter.plate(0, 30, 100, 10, { fill: [1, 1, 1, 1] }, PAGE);
    painter.plate(20, 80, 40, 10, { fill: [1, 1, 1, gauge] }, PAGE);
  };
  change(draw(0.1, 0.1));
  drawnIn(1);
  change(draw(0.2, 0.1));
  expect(drawnIn(5)).toEqual([[101, 21]]);
  change(draw(0.3, 0.2));
  expect(drawnIn(5)).toEqual([
    [101, 21],
    [82, 22],
  ]);
});

it("keeps a still bar in place as map labels appear and disappear, until the stage changes", () => {
  const { stage, overlays, change, drawnIn } = stageThat(true);
  const bar = vi.fn((painter: UiPainter) => painter.plate(20, 80, 40, 10, { fill: [1, 1, 1, 1] }, PAGE));
  overlays.push({ draw: bar, takeStale: () => false });
  drawnIn(1);
  change((painter) => painter.plate(0, 0, 50, 10, { fill: [1, 1, 1, 1] }, PAGE));
  drawnIn(1);
  change((painter) => painter.plate(0, 0, 50, 10, { fill: [1, 1, 1, 0.5] }, PAGE));
  expect(drawnIn(1)).toEqual([[101, 21]]);
  change(() => {});
  drawnIn(1);
  expect(bar).toHaveBeenCalledTimes(1);
  stage.invalidate();
  expect(drawnIn(1)).toEqual([]);
  expect(bar).toHaveBeenCalledTimes(2);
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

it("refuses no piece when the window changes size while they compile", async () => {
  const { stage, refused } = stageThat(false);
  const told: number[] = [];
  const compiled = stage.sceneCompiler.compileAsync?.(new Object3D(), new Camera(), new Scene(), ({ loaded }) =>
    told.push(loaded),
  );
  stage.resize({ width: 320, height: 180, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  await compiled;
  expect({ told, refused }).toEqual({ told: [1, 4], refused: [] });
});

it("passes on how much of a scene's programs is ready", async () => {
  const { stage } = stageThat(true);
  const compile = createPipelineCompiler({ getRenderer: () => stage.sceneCompiler, getCamera: () => new Camera() });
  const told: number[] = [];
  await compile(new Object3D(), new Scene(), (share) => told.push(share));
  expect(told).toEqual([0.25, 1]);
});
