import { PerspectiveCamera, Scene, type Vector2 } from "three";
import { dof } from "three/addons/tsl/display/DepthOfFieldNode.js";
import { pass, uniform } from "three/tsl";
import { RenderPipeline } from "three/webgpu";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MapFinish } from "./map-finish";
import type { RendererSurfaceLike } from "./renderer-backend";

afterEach(() => vi.restoreAllMocks());

const classOf = (node: object) => Object.getPrototypeOf(node) as { dispose(): void };

function watchOffscreen() {
  const piped = vi.spyOn(RenderPipeline.prototype, "render").mockImplementation(() => {});
  const scenePass = pass(new Scene(), new PerspectiveCamera());
  const lens = dof(scenePass.getTextureNode(), scenePass.getViewZNode(), uniform(1), uniform(1), uniform(1));
  const released = [scenePass, lens].map((node) => vi.spyOn(classOf(node), "dispose"));
  return { piped: () => piped.mock.calls.length, released: () => released.map((spy) => spy.mock.calls.length) };
}

function screenRenderer() {
  return { render: vi.fn(), compileAsync: vi.fn(async () => {}) };
}

const LENS = { focus: 12, depth: 4, bokeh: 2 };

describe("the map's finish", () => {
  it("draws the realm and the map straight to the screen, each frame the scene and camera asked, through no offscreen pass", () => {
    const offscreen = watchOffscreen();
    const renderer = screenRenderer();
    const finish = new MapFinish(renderer as unknown as RendererSurfaceLike);
    const map = { scene: new Scene(), camera: new PerspectiveCamera() };
    const realm = { scene: new Scene(), camera: new PerspectiveCamera() };

    finish.render(map.scene, map.camera);
    finish.render(realm.scene, realm.camera);

    expect(renderer.render.mock.calls).toEqual([
      [map.scene, map.camera],
      [realm.scene, realm.camera],
    ]);
    expect(offscreen.piped()).toBe(0);
  });

  it("compiles a model before the map's first frame with the renderer that draws it", async () => {
    const renderer = screenRenderer();
    const finish = new MapFinish(renderer as unknown as RendererSurfaceLike);
    const map = { scene: new Scene(), camera: new PerspectiveCamera() };
    const model = new Scene();

    await finish.compileObjectAsync(model, map.camera, map.scene);

    expect(renderer.compileAsync).toHaveBeenCalledWith(model, map.camera, map.scene);
  });

  it("draws through one depth-of-field pass while the studio's lens is set, then straight again, keeping that pass until the lens is dropped", () => {
    const offscreen = watchOffscreen();
    const renderer = screenRenderer();
    const finish = new MapFinish(renderer as unknown as RendererSurfaceLike);
    const shot = { scene: new Scene(), camera: new PerspectiveCamera() };

    finish.setLens(LENS);
    finish.render(shot.scene, shot.camera);
    finish.setLens({ ...LENS, focus: 20 });
    finish.render(shot.scene, shot.camera);
    expect(offscreen.piped()).toBe(2);
    expect(renderer.render).not.toHaveBeenCalled();

    finish.setLens(null);
    finish.render(shot.scene, shot.camera);
    expect(renderer.render).toHaveBeenCalledWith(shot.scene, shot.camera);
    expect(offscreen.released()).toEqual([0, 0]);
    finish.dropLens();
    finish.dispose();
    expect(offscreen.released()).toEqual([1, 1]);
  });

  it("grades a launcher's picture with no blur pass until the lens blurs, and releases each picture it replaces", () => {
    const offscreen = watchOffscreen();
    const renderer = screenRenderer();
    const finish = new MapFinish(renderer as unknown as RendererSurfaceLike);
    const land = { scene: new Scene(), camera: new PerspectiveCamera() };
    const grade = {
      bloom: 0.5,
      threshold: 0.9,
      contrast: 1.1,
      saturation: 1,
      shadows: [1, 1, 1],
      lights: [1, 1, 1],
      vignette: 0.4,
    } as const;

    finish.setLens({ ...LENS, bokeh: 0, grade });
    finish.render(land.scene, land.camera);
    finish.setLens({ ...LENS, bokeh: 0, grade: { ...grade, bloom: 0.2 } });
    finish.render(land.scene, land.camera);
    expect(offscreen.piped()).toBe(2);
    expect(offscreen.released()).toEqual([0, 0]);

    finish.setLens({ ...LENS, grade });
    finish.render(land.scene, land.camera);
    expect(offscreen.released()).toEqual([1, 0]);

    finish.dispose();
    expect(offscreen.released()).toEqual([2, 1]);
    expect(renderer.render).not.toHaveBeenCalled();
  });

  it("draws a launcher's scene at the size of the picture it fills, not at the canvas's", () => {
    watchOffscreen();
    const scenePass = pass(new Scene(), new PerspectiveCamera());
    const share = vi.spyOn(Object.getPrototypeOf(scenePass), "setResolutionScale");
    const renderer = {
      ...screenRenderer(),
      getRenderTarget: () => ({ width: 1829 }),
      getDrawingBufferSize: (size: Vector2) => size.set(2560, 1422),
    };
    const finish = new MapFinish(renderer as unknown as RendererSurfaceLike);
    finish.setLens(LENS);
    finish.render(new Scene(), new PerspectiveCamera());
    expect(share).toHaveBeenCalledWith(1829 / 2560);
  });
});
