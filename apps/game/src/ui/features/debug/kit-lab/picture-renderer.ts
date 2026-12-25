import type { Camera, Object3D } from "three";

import type { RendererSurfaceLike } from "@/three/renderer-backend";
import { configureRendererColorOutput } from "@/three/renderer-color-output";
import { configureGltfTextureSupport } from "@/three/utils/gltf-loader";
import { WebGPURenderer } from "@/three/webgpu-renderer";

type PictureRenderer = RendererSurfaceLike & {
  init(): Promise<void>;
  setClearColor(color: number, alpha: number): void;
  compileAsync(object: Object3D, camera: Camera): Promise<unknown>;
};

export async function openPictureRenderer(pixels: number): Promise<PictureRenderer> {
  const Renderer = WebGPURenderer as unknown as new (options: {
    alpha: boolean;
    antialias: boolean;
    forceWebGL: boolean;
  }) => PictureRenderer;
  const renderer = new Renderer({ alpha: true, antialias: true, forceWebGL: true });
  renderer.setSize(pixels, pixels);
  renderer.setClearColor(0x000000, 0);
  configureRendererColorOutput(renderer);
  await renderer.init();
  configureGltfTextureSupport(renderer);
  return renderer;
}
