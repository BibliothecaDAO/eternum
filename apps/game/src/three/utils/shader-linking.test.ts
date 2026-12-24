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
