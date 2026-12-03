import NodeManager from "three/src/renderers/common/nodes/NodeManager.js";
import { expect, it } from "vitest";

const drawingWithCountedBuilds = (maxIdle?: number) => {
  let builds = 0;
  const backend = {
    createNodeBuilder: () => {
      builds += 1;
      return {
        context: {},
        build: () => undefined,
        vertexShader: "",
        fragmentShader: "",
        computeShader: null,
        getAttributesArray: () => [],
        getBindings: () => [],
        updateNodes: [],
        updateBeforeNodes: [],
        updateAfterNodes: [],
        observer: null,
        hardwareClipping: false,
        transforms: [],
        objectSpecific: false,
      };
    },
  };
  const renderer = {
    debug: { onNodeBuilderCreated: null },
    lighting: { enabled: false },
    getOutputRenderTarget: () => null,
  };
  const nodes = new NodeManager(renderer, backend);
  if (maxIdle !== undefined) nodes.maxIdleNodeBuilderStates = maxIdle;
  const scene = {};
  const draw = (shader: number) => {
    const renderObject = { isRenderObject: true, initialCacheKey: shader, object: {}, material: {}, scene, camera: {} };
    nodes.getForRender(renderObject);
    return renderObject;
  };
  return { draw, release: (renderObject: object) => nodes.delete(renderObject), builds: () => builds };
};

it("draws a mesh that left the scene and came back with the shader it already built", () => {
  const { draw, release, builds } = drawingWithCountedBuilds();
  release(draw(1));
  release(draw(1));
  draw(1);
  expect(builds()).toBe(1);
});

it("keeps only the newest idle shaders past the cap, and builds an evicted one again", () => {
  const { draw, release, builds } = drawingWithCountedBuilds(2);
  for (const shader of [1, 2, 3]) release(draw(shader));
  expect(builds()).toBe(3);
  draw(2);
  draw(3);
  expect(builds()).toBe(3);
  draw(1);
  expect(builds()).toBe(4);
});

it("never evicts a shader a drawn mesh still uses", () => {
  const { draw, release, builds } = drawingWithCountedBuilds(1);
  draw(1);
  for (const shader of [2, 3, 4]) release(draw(shader));
  draw(1);
  expect(builds()).toBe(4);
});
