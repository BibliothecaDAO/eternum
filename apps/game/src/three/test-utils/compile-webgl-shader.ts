import {
  HalfFloatType,
  Mesh,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
  WebGLCoordinateSystem,
  type Material,
} from "three";
import { context } from "three/tsl";
import * as SourceTslBase from "three/src/nodes/tsl/TSLBase.js";
import * as ThreeWebGPU from "three/webgpu";

type WebGLNodeUniform = {
  node?: { isTextureNode?: boolean; value?: Texture };
};

type WebGLNodeBuilder = {
  camera: PerspectiveCamera;
  stack: unknown;
  addStack: () => unknown;
  removeStack: () => unknown;
  uniforms: {
    fragment: readonly WebGLNodeUniform[];
    vertex: readonly WebGLNodeUniform[];
  };
  build: () => void;
  vertexShader: string;
  fragmentShader: string;
};

type WebGLBackendConstructor = new () => {
  capabilities: unknown;
  createNodeBuilder: (object: Mesh, renderer: unknown) => WebGLNodeBuilder;
};

export interface CompiledWebGLShader {
  readonly vertexShader: string;
  readonly fragmentShader: string;
  readonly textures: Texture[];
}

export function compileWebGLShaders(mesh: Mesh): CompiledWebGLShader {
  const WebGLBackend = (ThreeWebGPU as unknown as { WebGLBackend: WebGLBackendConstructor }).WebGLBackend;
  const backend = new WebGLBackend();
  backend.capabilities = {
    getUniformBufferLimit: () => 65536,
    getMaxAnisotropy: () => 1,
    isWebGL2: () => true,
  };
  const renderer = {
    contextNode: context(),
    lighting: { enabled: false },
    debug: { diagnostics: { keywords: false } },
    backend,
    coordinateSystem: WebGLCoordinateSystem,
    outputColorSpace: SRGBColorSpace,
    currentColorSpace: SRGBColorSpace,
    toneMapping: NoToneMapping,
    shadowMap: { enabled: false, type: PCFShadowMap },
    nodes: { getForRenderCacheKey: () => "" },
    isWebGPURenderer: true,
    hasFeature: () => false,
    getMaxAnisotropy: () => 1,
    getRenderTarget: () => null,
    getCurrentRenderTarget: () => null,
    getMRT: () => null,
    getDrawingBufferSize: (out: { set: (w: number, h: number) => unknown }) => out.set(1, 1),
    getPixelRatio: () => 1,
    getClearColor: (color: unknown) => color,
    getClearAlpha: () => 1,
    getOutputBufferType: () => HalfFloatType,
    library: {
      fromMaterial: (candidate: unknown) => candidate,
      getLightNode: () => null,
      getLightsNode: () => null,
      getFogNode: () => null,
      getToneMappingFunction: () => null,
    },
  };
  const setSourceTslStack = (SourceTslBase as unknown as { setCurrentStack: (stack: unknown) => void }).setCurrentStack;
  const builder = backend.createNodeBuilder(mesh, renderer);
  const addStack = builder.addStack.bind(builder);
  const removeStack = builder.removeStack.bind(builder);
  builder.addStack = () => {
    const next = addStack();
    setSourceTslStack(builder.stack);
    return next;
  };
  builder.removeStack = () => {
    const prev = removeStack();
    setSourceTslStack(builder.stack);
    return prev;
  };
  builder.camera = new PerspectiveCamera();
  builder.build();
  const textures: Texture[] = [];
  for (const entry of [...builder.uniforms.fragment, ...builder.uniforms.vertex]) {
    if (entry.node?.isTextureNode && entry.node.value) textures.push(entry.node.value);
  }
  return {
    vertexShader: builder.vertexShader,
    fragmentShader: builder.fragmentShader,
    textures,
  };
}

export function compileWebGLFragmentShader(material: Material): string {
  const mesh = new Mesh(new PlaneGeometry(), material);
  try {
    return compileWebGLShaders(mesh).fragmentShader;
  } finally {
    mesh.geometry.dispose();
  }
}

function uniformArrayNames(glsl: string): string[] {
  return [...glsl.matchAll(/\buniform\s+\w+\s*\{([^}]*)\}/g)].flatMap(([, members]) =>
    [...members!.matchAll(/\b\w+\s+([A-Za-z_]\w*)\s*\[\s*\d*\s*\]\s*;/g)].map(([, name]) => name!),
  );
}

export function findFloatArrayIndices(glsl: string): string[] {
  const floatVars = new Set<string>();
  for (const match of glsl.matchAll(/\bfloat\s+([A-Za-z_]\w*)\s*[;=]/g)) {
    floatVars.add(match[1]!);
  }
  const arrays = uniformArrayNames(glsl);
  if (arrays.length === 0) throw new Error("the shader declares no uniform array, so no index of one can be checked");
  const bad: string[] = [];
  for (const name of arrays) {
    for (const match of glsl.matchAll(new RegExp(`\\b(${name}\\s*\\[\\s*([^\\]]+?)\\s*\\])`, "g"))) {
      const indexExpr = match[2]!.trim();
      if (floatVars.has(indexExpr)) bad.push(match[1]!);
    }
  }
  return bad;
}
