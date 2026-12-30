import { Color, PerspectiveCamera, Scene } from "three";

import { env } from "../../../env";
import { settleGraphics } from "@/three/render-profile";
import { initializeRendererBackendRuntime } from "@/three/renderer-backend-runtime";

import { GameInterface } from "./game-interface";

const INTERFACE_ONLY_SCENE = "interface";
const LONGEST_FRAME_SECONDS = 0.05;

export async function mountInterfaceOn(page: HTMLElement, ground: string): Promise<() => void> {
  const size = () => ({ width: Math.max(1, page.clientWidth), height: Math.max(1, page.clientHeight) });
  const { backend, renderer } = await initializeRendererBackendRuntime({
    envBuildMode: env.VITE_PUBLIC_RENDERER_BUILD_MODE,
    isMobileDevice: window.matchMedia("(pointer: coarse)").matches,
    pixelRatio: 1,
    settleGraphics,
    search: window.location.search,
  });
  const scene = new Scene();
  scene.background = new Color(ground);
  const camera = new PerspectiveCamera();
  const shown = new GameInterface({ backend, size: size(), sceneRatio: 1 });
  page.append(renderer.domElement);
  shown.standIn(page);
  const sizes = new ResizeObserver(() => {
    const { width, height } = size();
    shown.resize(width, height);
  });
  sizes.observe(page);
  let last = performance.now();
  let frame = requestAnimationFrame(function draw(now) {
    frame = requestAnimationFrame(draw);
    shown.advance(Math.min(LONGEST_FRAME_SECONDS, (now - last) / 1000));
    last = now;
    shown.renderFrame({ mainScene: scene, mainCamera: camera, sceneName: INTERFACE_ONLY_SCENE });
  });
  return () => {
    cancelAnimationFrame(frame);
    sizes.disconnect();
    shown.dispose();
    backend.dispose();
    renderer.domElement.remove();
  };
}
