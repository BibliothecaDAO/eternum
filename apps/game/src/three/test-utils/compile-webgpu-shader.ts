import { InstancedMesh, PCFShadowMap, PerspectiveCamera, type Mesh, type Scene } from "three";

import { WebGPURenderer } from "../webgpu-renderer";

const answersAnything: object = new Proxy(() => undefined, {
  get: (_, asked) => {
    if (asked === "then") return undefined;
    return asked === Symbol.toPrimitive ? () => 0 : answersAnything;
  },
  apply: () => answersAnything,
});

const EVERY_FLAG = new Proxy({}, { get: () => 1 });

export const WEBGPU_GLOBALS = {
  self: globalThis,
  requestAnimationFrame: (draw: () => void) => setTimeout(draw, 0),
  cancelAnimationFrame: clearTimeout,
  GPUTextureUsage: EVERY_FLAG,
  GPUBufferUsage: EVERY_FLAG,
  GPUShaderStage: EVERY_FLAG,
};

function gpuThatKeepsItsShaders() {
  const written: string[] = [];
  const known: Record<PropertyKey, unknown> = {
    then: undefined,
    features: { has: () => true },
    limits: { maxUniformBufferBindingSize: 65_536 },
    lost: new Promise(() => undefined),
    popErrorScope: async () => null,
    createRenderPipelineAsync: async () => answersAnything,
    createShaderModule: ({ code }: { code: string }) => {
      written.push(code);
      return answersAnything;
    },
  };
  const device = new Proxy(known, { get: (own, asked) => (asked in own ? own[asked] : answersAnything) });
  return { device, written };
}

export async function writeWebGPUShaders(mesh: Mesh, scene: Scene): Promise<string[]> {
  const { device, written } = gpuThatKeepsItsShaders();
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    width: 1,
    height: 1,
    getContext: () => answersAnything,
  });
  const renderer = new WebGPURenderer({ canvas, device } as unknown as ConstructorParameters<typeof WebGPURenderer>[0]);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  mesh.visible = true;
  mesh.frustumCulled = false;
  if (mesh instanceof InstancedMesh) mesh.count = Math.max(1, mesh.count);
  await renderer.compileAsync(mesh, new PerspectiveCamera(), scene);
  if (written.length === 0) throw new Error(`no shader was written for ${mesh.name || "a mesh without a name"}`);
  return written;
}

const VERTEX_OUTPUTS = /struct VaryingsStruct \{([^}]*)\}/;

export const vertexOutputs = (wgsl: string): number =>
  VERTEX_OUTPUTS.exec(wgsl)?.[1]?.match(/@location\(/g)?.length ?? 0;
