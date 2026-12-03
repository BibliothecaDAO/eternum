import {
  InstancedMesh,
  Light,
  Line,
  Mesh,
  NoBlending,
  Points,
  Scene,
  SkinnedMesh,
  type Camera,
  type Material,
  type Object3D,
  type RenderTarget,
  type Texture,
} from "three";
import { vec4 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { beginModelPreparation } from "./model-preparation";
import { incrementWorldmapRenderCounter, recordWorldmapRenderDuration } from "./perf/worldmap-render-diagnostics";

export type PipelineCompiler = ((object: Object3D, targetScene: Scene) => Promise<void>) & {
  blocksFrames?: () => boolean;
};

export interface PipelineCompilingRenderer {
  compileAsync?(object: Object3D, camera: Camera, targetScene?: Scene | null): Promise<unknown>;
  initTexture?(texture: Texture): void;
  getRenderTarget?(): RenderTarget | null;
  setRenderTarget?(target: RenderTarget | null): void;
  getMRT?(): unknown;
  setMRT?(mrt: unknown): void;
  shadowMap?: { enabled: boolean };
  backend?: { isWebGPUBackend?: boolean; parallel?: unknown; [property: string]: unknown };
}

type CompileObjectAsync = (object: Object3D, camera: Camera, targetScene: Scene) => Promise<void>;
type ReadyShadowLight = Light & { shadow: { map: RenderTarget; camera: Camera } };

const pendingRendererCompiles = new WeakMap<PipelineCompilingRenderer, Promise<void>>();
let sharedShadowPassMaterial: MeshBasicNodeMaterial | null = null;
let sharedShadowCompileScene: Scene | null = null;

export function createPipelineCompiler(input: {
  getRenderer: () => PipelineCompilingRenderer | undefined;
  getCamera: () => Camera;
  compileObjectAsync?: CompileObjectAsync;
}): PipelineCompiler {
  let warnedMissingCompile = false;
  const compile = async (object: Object3D, targetScene: Scene): Promise<void> => {
    const renderer = input.getRenderer();
    if (!renderer?.compileAsync && !input.compileObjectAsync) {
      if (!warnedMissingCompile && import.meta.env?.DEV) {
        warnedMissingCompile = true;
        console.warn("[PipelineCompiler] renderer has no compileAsync; pipelines compile on first draw");
      }
      return;
    }
    const startedAt = performance.now();
    const endPreparation = beginModelPreparation();
    try {
      const camera = input.getCamera();
      const targetRenderer = renderer ?? ({} as PipelineCompilingRenderer);
      await serializeRendererCompile(targetRenderer, async () => {
        initializeObjectTextures(renderer, object);
        await withFrustumCullingDisabled(object, async () => {
          await compileMainPass(renderer, input.compileObjectAsync, object, camera, targetScene);
          await compileShadowPasses(renderer, object, targetScene);
        });
      });
      incrementWorldmapRenderCounter("pipelinePrecompiles");
    } finally {
      recordWorldmapRenderDuration("pipelineCompileMs", performance.now() - startedAt);
      endPreparation();
    }
  };
  return Object.assign(compile, { blocksFrames: () => compilesShadersSynchronously(input.getRenderer()) });
}

export const compilesShadersSynchronously = (renderer: PipelineCompilingRenderer | undefined): boolean =>
  Boolean(renderer?.backend) && !renderer?.backend?.isWebGPUBackend && !renderer?.backend?.parallel;

async function compileMainPass(
  renderer: PipelineCompilingRenderer | undefined,
  compileObjectAsync: CompileObjectAsync | undefined,
  object: Object3D,
  camera: Camera,
  targetScene: Scene,
): Promise<void> {
  if (compileObjectAsync) {
    await compileObjectAsync(object, camera, targetScene);
    return;
  }
  await renderer?.compileAsync?.(object, camera, targetScene);
}

async function compileShadowPasses(
  renderer: PipelineCompilingRenderer | undefined,
  object: Object3D,
  targetScene: Scene,
): Promise<void> {
  if (
    !renderer?.shadowMap?.enabled ||
    !renderer.compileAsync ||
    !renderer.getRenderTarget ||
    !renderer.setRenderTarget
  ) {
    return;
  }
  const shadowLights = collectReadyShadowLights(targetScene);
  if (shadowLights.length === 0 || !hasShadowCaster(object)) return;

  const hiddenMeshes = hideNonShadowCasters(object);
  const previousTarget = renderer.getRenderTarget();
  const previousMRT = renderer.getMRT?.();
  try {
    renderer.setMRT?.(null);
    for (const light of shadowLights) {
      renderer.setRenderTarget(light.shadow.map);
      await compileAsShadowPass(renderer.compileAsync.bind(renderer), object, light.shadow.camera);
    }
  } finally {
    renderer.setRenderTarget(previousTarget);
    if (renderer.setMRT) renderer.setMRT(previousMRT ?? null);
    for (const [mesh, visible] of hiddenMeshes) mesh.visible = visible;
  }
}

async function compileAsShadowPass(
  compileAsync: NonNullable<PipelineCompilingRenderer["compileAsync"]>,
  object: Object3D,
  camera: Camera,
): Promise<void> {
  const shadowScene = getShadowCompileScene();
  for (const root of shadowPassRoots(object)) await compileAsync(root, camera, shadowScene);
}

const shadowPassRoots = (object: Object3D): Object3D[] =>
  object instanceof Scene ? object.children.flatMap(shadowPassRoots) : [object];

function collectReadyShadowLights(scene: Scene): ReadyShadowLight[] {
  const lights: ReadyShadowLight[] = [];
  scene.traverse((child) => {
    if (isReadyShadowLight(child)) {
      lights.push(child);
    }
  });
  return lights;
}

function isReadyShadowLight(child: Object3D): child is ReadyShadowLight {
  if (!(child instanceof Light) || !child.castShadow) return false;
  const shadow = (child as Light & { shadow?: { map?: RenderTarget | null; camera?: Camera } }).shadow;
  return Boolean(shadow?.map && shadow?.camera);
}

const hasCompilableGeometry = (object: Object3D): boolean => {
  if (!(object instanceof Mesh || object instanceof Line || object instanceof Points)) return true;
  const position = object.geometry?.getAttribute("position");
  return position !== undefined && position.count > 0;
};

function hasShadowCaster(object: Object3D): boolean {
  let found = false;
  object.traverse((child) => {
    if (child instanceof Mesh && child.castShadow && hasCompilableGeometry(child)) found = true;
  });
  return found;
}

function hideNonShadowCasters(object: Object3D): Array<[Mesh, boolean]> {
  const hidden: Array<[Mesh, boolean]> = [];
  object.traverse((child) => {
    if (child instanceof Mesh && !child.castShadow && child.visible) {
      hidden.push([child, child.visible]);
      child.visible = false;
    }
  });
  return hidden;
}

function getShadowCompileScene(): Scene {
  if (!sharedShadowCompileScene) {
    const scene = new Scene();
    scene.overrideMaterial = getShadowPassMaterial();
    sharedShadowCompileScene = scene;
  }
  return sharedShadowCompileScene;
}

function getShadowPassMaterial(): MeshBasicNodeMaterial {
  if (!sharedShadowPassMaterial) {
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(0, 0, 0, 1);
    (material as MeshBasicNodeMaterial & { isShadowPassMaterial: boolean }).isShadowPassMaterial = true;
    material.name = "ShadowMaterial";
    material.blending = NoBlending;
    material.fog = false;
    sharedShadowPassMaterial = material;
  }
  return sharedShadowPassMaterial;
}

async function withFrustumCullingDisabled(object: Object3D, run: () => Promise<void>): Promise<void> {
  const savedCulling: Array<[Object3D, boolean]> = [];
  const savedVisibility: Array<[Object3D, boolean]> = [];
  object.traverse((child) => {
    if (!hasCompilableGeometry(child)) {
      if (child.visible) {
        savedVisibility.push([child, child.visible]);
        child.visible = false;
      }
      return;
    }
    if (child.frustumCulled) {
      savedCulling.push([child, child.frustumCulled]);
      child.frustumCulled = false;
    }
    if (!child.visible) {
      savedVisibility.push([child, child.visible]);
      child.visible = true;
    }
  });
  try {
    await run();
  } finally {
    for (const [child, frustumCulled] of savedCulling) child.frustumCulled = frustumCulled;
    for (const [child, visible] of savedVisibility) child.visible = visible;
  }
}

function initializeObjectTextures(renderer: PipelineCompilingRenderer | undefined, object: Object3D): void {
  if (!renderer?.initTexture) return;
  const textures = collectObjectTextures(object);
  for (const texture of textures) renderer.initTexture(texture);
}

function collectObjectTextures(object: Object3D): Set<Texture> {
  const textures = new Set<Texture>();
  object.traverse((child) => {
    const materialField = (child as { material?: Material | Material[] }).material;
    if (materialField) {
      const materials = Array.isArray(materialField) ? materialField : [materialField];
      for (const material of materials) collectMaterialTextures(material, textures);
    }
    if (child instanceof InstancedMesh && child.morphTexture) textures.add(child.morphTexture);
    if (child instanceof SkinnedMesh && child.skeleton?.boneTexture) textures.add(child.skeleton.boneTexture);
  });
  return textures;
}

function collectMaterialTextures(material: Material, textures: Set<Texture>): void {
  for (const value of Object.values(material)) {
    if (isTextureValue(value)) textures.add(value);
  }
}

function isTextureValue(value: unknown): value is Texture {
  return Boolean(value && typeof value === "object" && (value as { isTexture?: boolean }).isTexture === true);
}

async function serializeRendererCompile(
  renderer: PipelineCompilingRenderer,
  compile: () => Promise<unknown>,
): Promise<void> {
  const previous = pendingRendererCompiles.get(renderer) ?? Promise.resolve();
  const compilation = previous.then(compile);
  const settled = compilation.then(
    () => {},
    () => {},
  );
  pendingRendererCompiles.set(renderer, settled);
  try {
    await compilation;
  } finally {
    if (pendingRendererCompiles.get(renderer) === settled) pendingRendererCompiles.delete(renderer);
  }
}
