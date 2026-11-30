import { env } from "../../../../env";
import { initializeRendererBackendRuntime } from "@/three/renderer-backend-runtime";
import { configureGltfTextureSupport } from "@/three/utils/gltf-loader";
import { isCoarsePointer } from "@/utils/pointer";

interface InitializeModelLabRendererRuntimeInput {
  pixelRatioCap: number;
}

export async function initializeModelLabRendererRuntime(input: InitializeModelLabRendererRuntimeInput): Promise<{
  rendererRuntime: Awaited<ReturnType<typeof initializeRendererBackendRuntime>>;
}> {
  const rendererRuntime = await initializeRendererBackendRuntime({
    envBuildMode: env.VITE_PUBLIC_RENDERER_BUILD_MODE,
    isMobileDevice: isCoarsePointer(),
    pixelRatio: Math.min(window.devicePixelRatio || 1, input.pixelRatioCap),
    postProcessing: true,
    search: window.location.search,
  });
  configureGltfTextureSupport(rendererRuntime.renderer as Parameters<typeof configureGltfTextureSupport>[0]);
  return { rendererRuntime };
}
