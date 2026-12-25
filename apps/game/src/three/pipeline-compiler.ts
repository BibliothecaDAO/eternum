import {
  InstancedMesh,
  Line,
  Mesh,
  Points,
  type Scene,
  SkinnedMesh,
  type Camera,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { beginModelPreparation } from "./model-preparation";

export type PipelineCompiler = ((
  object: Object3D,
  targetScene: Scene,
  told?: (share: number) => void,
) => Promise<void>) & {
  blocksFrames?: () => boolean;
};

export interface PipelineCompilingRenderer {
  compileAsync?(
    object: Object3D,
    camera: Camera,
    targetScene?: Scene | null,
    onProgress?: ((progress: Pick<ProgressEvent, "loaded" | "total">) => void) | null,
  ): Promise<unknown>;
  initTexture?(texture: Texture): void;
  backend?: { isWebGPUBackend?: boolean; parallel?: unknown; [property: string]: unknown };
}

type CompileObjectAsync = (object: Object3D, camera: Camera, targetScene: Scene) => Promise<void>;

const pendingRendererCompiles = new WeakMap<PipelineCompilingRenderer, Promise<void>>();

export function createPipelineCompiler(input: {
  getRenderer: () => PipelineCompilingRenderer | undefined;
  getCamera: () => Camera;
  compileObjectAsync?: CompileObjectAsync;
}): PipelineCompiler {
  let warnedMissingCompile = false;
  const compile: PipelineCompiler = async (object, targetScene, told) => {
    const renderer = input.getRenderer();
    if (!renderer?.compileAsync && !input.compileObjectAsync) {
      if (!warnedMissingCompile && import.meta.env?.DEV) {
        warnedMissingCompile = true;
        console.warn("[PipelineCompiler] renderer has no compileAsync; pipelines compile on first draw");
      }
      return;
    }
    const endPreparation = beginModelPreparation();
    try {
      const camera = input.getCamera();
      const targetRenderer = renderer ?? ({} as PipelineCompilingRenderer);
      await serializeRendererCompile(targetRenderer, async () => {
        initializeObjectTextures(renderer, object);
        await withFrustumCullingDisabled(object, async () => {
          await compileMainPass(renderer, input.compileObjectAsync, object, camera, targetScene, told);
        });
      });
    } finally {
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
  told?: (share: number) => void,
): Promise<void> {
  if (compileObjectAsync) {
    await compileObjectAsync(object, camera, targetScene);
    return;
  }
  await renderer?.compileAsync?.(object, camera, targetScene, told && (({ loaded, total }) => told(loaded / total)));
}

const hasCompilableGeometry = (object: Object3D): boolean => {
  if (!(object instanceof Mesh || object instanceof Line || object instanceof Points)) return true;
  const position = object.geometry?.getAttribute("position");
  return position !== undefined && position.count > 0;
};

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
