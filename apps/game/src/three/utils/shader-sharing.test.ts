import { BufferAttribute, BufferGeometry, type TypedArray } from "three";
import RenderObject from "three/src/renderers/common/RenderObject.js";
import WebGPUAttributeUtils from "three/src/renderers/webgpu/utils/WebGPUAttributeUtils.js";
import { expect, it } from "vitest";

const stored = (values: TypedArray, normalized = false) => new BufferAttribute(values, 4, normalized);

const shaderKeyOf = (attribute: BufferAttribute): string => {
  const geometry = new BufferGeometry().setAttribute("skinIndex", attribute);
  return RenderObject.prototype.getGeometryCacheKey.call({ geometry } as unknown as RenderObject);
};

const pipelineKeyOf = (attribute: BufferAttribute): string =>
  new WebGPUAttributeUtils({ getBufferAttribute: () => attribute }).getVertexBufferLayoutCacheKey({
    getAttributes: () => [attribute],
  });

it("writes a model's shader once, before and after the graphics chip widened its whole numbers", () => {
  expect(shaderKeyOf(stored(new Uint8Array(4)))).toBe(shaderKeyOf(stored(new Uint32Array(4))));
  expect(shaderKeyOf(stored(new Int16Array(4)))).toBe(shaderKeyOf(stored(new Int32Array(4))));
});

it("keeps apart shaders that read their numbers differently", () => {
  const read = [
    stored(new Uint8Array(4)),
    stored(new Int8Array(4)),
    stored(new Float32Array(4)),
    stored(new Uint8Array(4), true),
  ];
  expect(new Set(read.map(shaderKeyOf)).size).toBe(4);
});

it("still draws two storages of one shader by a pipeline each", () => {
  expect(pipelineKeyOf(stored(new Uint8Array(4)))).not.toBe(pipelineKeyOf(stored(new Uint32Array(4))));
});
