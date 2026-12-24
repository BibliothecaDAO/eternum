import Pipelines from "three/src/renderers/common/Pipelines.js";
import WebGLBackend from "three/src/renderers/webgl-fallback/WebGLBackend.js";
import { expect, it, vi } from "vitest";

const browserWithoutParallelCompile = () => {
  const gl = {
    createProgram: () => ({}),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    flush: vi.fn(),
    getProgramParameter: vi.fn(() => true),
  };
  const backend = Object.assign(new WebGLBackend(), { gl, state: { useProgram: vi.fn() }, parallel: null });
  const renderObject = { pipeline: { fragmentProgram: {}, vertexProgram: {} }, getBindings: () => [] };
  const isReady = () => Pipelines.prototype.isReady.call({ get: () => renderObject, backend }, renderObject);
  return {
    gl,
    isReady,
    compile: (promises: Promise<void>[] | null) => backend.createRenderPipeline(renderObject, promises),
  };
};

it("hands a shader over ahead of its first draw without waiting for it to link", () => {
  const { gl, compile, isReady } = browserWithoutParallelCompile();
  compile([]);
  expect(gl.linkProgram).toHaveBeenCalledOnce();
  expect(gl.getProgramParameter).not.toHaveBeenCalled();
  expect(isReady()).toBe(true);
});

it("waits for a shader that is drawn at once", () => {
  const { gl, compile } = browserWithoutParallelCompile();
  compile(null);
  expect(gl.getProgramParameter).toHaveBeenCalledOnce();
});

it("keeps a shader nothing draws with any more, so what wears it next is drawn at once", () => {
  const createRenderPipeline = vi.fn();
  const backend = {
    createProgram: vi.fn(),
    createRenderPipeline,
    getRenderCacheKey: () => "",
    needsRenderUpdate: () => false,
  };
  const pipelines = new Pipelines(backend, {}, { createProgram: vi.fn() });
  const wearing = (vertexShader: string) => ({ getNodeBuilderState: () => ({ vertexShader, fragmentShader: "skin" }) });
  const leaves = wearing("army");

  const first = pipelines.getForRender(leaves);
  pipelines.delete(leaves);

  expect(pipelines.getForRender(wearing("army"))).toBe(first);
  expect(createRenderPipeline).toHaveBeenCalledOnce();
  pipelines.getForRender(wearing("beast"));
  expect(createRenderPipeline).toHaveBeenCalledTimes(2);
});
