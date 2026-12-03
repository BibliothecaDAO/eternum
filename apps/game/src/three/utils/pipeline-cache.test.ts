import Pipelines from "three/src/renderers/common/Pipelines.js";
import { expect, it } from "vitest";

const drawingWithCountedLinks = (maxIdle?: number) => {
  let links = 0;
  const freedShaders: string[] = [];
  const backend = {
    createProgram: () => undefined,
    destroyProgram: (program: { code: string }) => freedShaders.push(program.code),
    createRenderPipeline: () => {
      links += 1;
    },
    destroyPipeline: () => undefined,
    getRenderCacheKey: () => "",
    needsRenderUpdate: () => false,
  };
  const info = { createProgram: () => undefined, destroyProgram: () => undefined };
  const pipelines = new Pipelines(backend, {}, info);
  if (maxIdle !== undefined) pipelines.maxIdleRenderPipelines = maxIdle;
  const draw = (vertexShader: string, fragmentShader = `${vertexShader}-fragment`) => {
    const renderObject = {
      material: { name: vertexShader },
      pipeline: null,
      getNodeBuilderState: () => ({ vertexShader, fragmentShader }),
    };
    pipelines.getForRender(renderObject);
    return renderObject;
  };
  return {
    draw,
    release: (renderObject: object) => pipelines.delete(renderObject),
    links: () => links,
    freedShaders: () => freedShaders,
  };
};

it("draws a mesh that left the view and came back with the program it already linked", () => {
  const { draw, release, links, freedShaders } = drawingWithCountedLinks();
  release(draw("knight"));
  release(draw("knight"));
  draw("knight");
  expect(links()).toBe(1);
  expect(freedShaders()).toEqual([]);
});

it("keeps only the newest idle programs past the cap, freeing and linking again the oldest", () => {
  const { draw, release, links, freedShaders } = drawingWithCountedLinks(2);
  for (const shader of ["knight", "zebra", "fairy"]) release(draw(shader));
  expect(freedShaders()).toEqual(["knight", "knight-fragment"]);
  draw("zebra");
  draw("fairy");
  expect(links()).toBe(3);
  draw("knight");
  expect(links()).toBe(4);
});

it("never frees a program a drawn mesh or a kept program still uses", () => {
  const { draw, release, links, freedShaders } = drawingWithCountedLinks(1);
  draw("terrain", "terrain-lit");
  for (const fragment of ["terrain-shadow", "terrain-fog"]) release(draw("terrain", fragment));
  expect(freedShaders()).toEqual(["terrain-shadow"]);
  draw("terrain", "terrain-lit");
  expect(links()).toBe(3);
});
