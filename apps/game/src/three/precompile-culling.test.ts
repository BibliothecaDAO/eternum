import { BoxGeometry, Mesh, PerspectiveCamera, Scene } from "three";
import type Renderer from "three/src/renderers/common/Renderer.js";
import StandardDrawingPipeline from "three/src/renderers/common/StandardDrawingPipeline.js";
import { expect, it, vi } from "vitest";

it("compiles a model outside the camera's view ahead of its first frame, and culls it from the frame itself", () => {
  const createObjectPipeline = () => undefined;
  const renderer = {
    sortObjects: false,
    backend: {},
    _createObjectPipeline: createObjectPipeline,
    _handleObjectFunction: createObjectPipeline,
  };
  const drawing = new StandardDrawingPipeline();
  drawing.renderer = renderer as unknown as Renderer;
  const camera = new PerspectiveCamera();
  camera.updateMatrixWorld();
  const [inView, offCamera] = [new Mesh(new BoxGeometry()), new Mesh(new BoxGeometry())];
  inView.position.set(0, 0, -5);
  offCamera.position.set(100_000, 100_000, 100_000);
  const scene = new Scene().add(inView, offCamera);
  scene.updateMatrixWorld();
  const projected = (handleObject: () => undefined) => {
    renderer._handleObjectFunction = handleObject;
    const renderList = { push: vi.fn() };
    drawing.begin(camera, {});
    drawing.project(scene, camera, 0, renderList as never, null as never);
    return renderList.push.mock.calls.map(([object]) => object);
  };

  expect(projected(createObjectPipeline)).toEqual([inView, offCamera]);
  expect(projected(() => undefined)).toEqual([inView]);
  [inView, offCamera].forEach((mesh) => mesh.geometry.dispose());
});
