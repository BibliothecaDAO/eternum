import {
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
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

function nodeMaterialOf(material: Material): Material {
  if (!(material instanceof MeshBasicMaterial)) return material;
  const nodeMaterial = new ThreeWebGPU.MeshBasicNodeMaterial();
  for (const key in material) Reflect.set(nodeMaterial, key, Reflect.get(material, key));
  return nodeMaterial;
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
    hasCompatibility: () => true,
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
      fromMaterial: nodeMaterialOf,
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
  refuseRepeatedHeavyCalls(builder.vertexShader);
  refuseRepeatedHeavyCalls(builder.fragmentShader);
  return {
    vertexShader: builder.vertexShader,
    fragmentShader: builder.fragmentShader,
    textures,
  };
}

const HEAVY_BODY_CHARS = 400;

function refuseRepeatedHeavyCalls(glsl: string): void {
  const repeated = findRepeatedHeavyCalls(glsl);
  if (repeated.length > 0) {
    throw new Error(
      `the shader makes the same heavy call more than once; keep its value in a .toVar(): ${repeated.join("; ")}`,
    );
  }
}

function closingParenthesis(source: string, open: number): number {
  let depth = 0;
  for (let at = open; at < source.length; at += 1) {
    if (source[at] === "(") depth += 1;
    else if (source[at] === ")" && --depth === 0) return at;
  }
  return source.length - 1;
}

function closingBrace(source: string, open: number): number {
  let depth = 0;
  for (let at = open; at < source.length; at += 1) {
    if (source[at] === "{") depth += 1;
    else if (source[at] === "}" && --depth === 0) return at;
  }
  return source.length - 1;
}

function functionBodies(glsl: string): Map<string, string> {
  const bodies = new Map<string, string>();
  for (const match of glsl.matchAll(/^\s*\w+\s+(\w+)\s*\([^;{]*\)\s*\{/gm)) {
    const open = match.index! + match[0].length - 1;
    bodies.set(match[1]!, glsl.slice(open, closingBrace(glsl, open) + 1));
  }
  for (const keyword of ["main", "if", "for", "while", "switch"]) bodies.delete(keyword);
  return bodies;
}

function heavyFunctionNames(bodies: Map<string, string>): Set<string> {
  const heavy = new Set(
    [...bodies].filter(([, body]) => /\bfor\s*\(/.test(body) || body.length > HEAVY_BODY_CHARS).map(([name]) => name),
  );
  for (let grew = true; grew; ) {
    grew = false;
    for (const [name, body] of bodies) {
      if (!heavy.has(name) && [...heavy].some((callee) => new RegExp(`\\b${callee}\\(`).test(body))) {
        heavy.add(name);
        grew = true;
      }
    }
  }
  return heavy;
}

export function findRepeatedHeavyCalls(glsl: string): string[] {
  const main = glsl.slice(Math.max(0, glsl.indexOf("void main()")));
  const calls = new Map<string, number>();
  for (const name of heavyFunctionNames(functionBodies(glsl))) {
    for (const match of main.matchAll(new RegExp(`\\b${name}\\(`, "g"))) {
      const open = match.index! + name.length;
      const call = main.slice(match.index!, closingParenthesis(main, open) + 1);
      calls.set(call, (calls.get(call) ?? 0) + 1);
    }
  }
  return [...calls].filter(([, count]) => count > 1).map(([call, count]) => `${count}x ${call}`);
}

function codeOutsideEveryBranch(glsl: string): string {
  const start = glsl.indexOf("void main()");
  if (start < 0) return "";
  const open = glsl.indexOf("{", start);
  const main = glsl.slice(open + 1, closingBrace(glsl, open));
  let depth = 0;
  return [...main]
    .filter((character) => {
      if (character === "{") depth += 1;
      else if (character === "}") depth -= 1;
      else return depth === 0;
      return false;
    })
    .join("");
}

const callsIn = (code: string): string[] => [...code.matchAll(/\b(\w+)\(/g)].map(([, name]) => name!);

export function findUnbranchedHeavyCalls(glsl: string): string[] {
  const heavy = heavyFunctionNames(functionBodies(glsl));
  return callsIn(codeOutsideEveryBranch(glsl)).filter((name) => heavy.has(name));
}

export const countUnbranchedTexelReads = (glsl: string): number =>
  callsIn(codeOutsideEveryBranch(glsl)).filter((name) => name === "texelFetch").length;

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
