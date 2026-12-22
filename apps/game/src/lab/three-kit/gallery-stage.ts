import { Color, LinearSRGBColorSpace, NoToneMapping, PerspectiveCamera, Scene } from "three";

import { type RaceBackendInput, runRaceLoop, startRaceBackend } from "@/three/race/race-backend";
import type { UiAtlasRenderer } from "@/three/ui/ui-atlas";
import { UiCanvas } from "@/three/ui/ui-canvas";
import { sizeOfHost, stageSizeOf } from "@/three/ui/stage-size";
import type { UiColor } from "@/three/ui/ui-node";
import type { UiView } from "@/three/ui/ui-view";

export interface GalleryStageInput extends Omit<RaceBackendInput, "size"> {
  host: HTMLElement;
  surface: HTMLElement;
  view: UiView;
  ground: UiColor;
  onShown(): void;
  onError(cause: unknown): void;
}

export interface GalleryStage {
  setPaused(paused: boolean): void;
  dispose(): void;
}

const SCENE_NAME = "kit-gallery";

export async function mountGalleryStage(input: GalleryStageInput): Promise<GalleryStage> {
  const { host, surface, view, onError } = input;
  const { backend, display } = await startRaceBackend({ ...input, size: () => sizeOfHost(host) }, { antialias: false });
  const { renderer } = backend;
  renderer.toneMapping = NoToneMapping;
  renderer.outputColorSpace = LinearSRGBColorSpace;
  const interfaceCanvas = new UiCanvas(renderer as unknown as UiAtlasRenderer, () => view.invalidate());
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  scene.background = new Color().setRGB(input.ground[0], input.ground[1], input.ground[2], LinearSRGBColorSpace);
  scene.add(interfaceCanvas.mesh);

  const fit = () => {
    const size = stageSizeOf(host, surface, 1);
    backend.applyRenderVisuals({ pixelRatio: size.ratio, shadows: false, width: size.width, height: size.height });
    interfaceCanvas.resize(size);
    view.invalidate();
  };
  const present = () => {
    if (!view.takeStale()) return;
    interfaceCanvas.paint((painter) => view.draw(painter));
    backend.renderFrame({ mainScene: scene, mainCamera: camera, sceneName: SCENE_NAME });
  };

  const sizes = new ResizeObserver(fit);
  sizes.observe(host);
  sizes.observe(surface);
  host.append(renderer.domElement);
  fit();
  present();
  input.onShown();

  let stopLoop: (() => void) | null = null;
  return {
    setPaused: (paused) => {
      if (paused === (stopLoop === null)) return;
      stopLoop?.();
      view.invalidate();
      stopLoop = paused
        ? null
        : runRaceLoop(
            display.maxFps,
            (seconds) => {
              view.advance(seconds);
              present();
            },
            onError,
          );
    },
    dispose: () => {
      stopLoop?.();
      sizes.disconnect();
      interfaceCanvas.dispose();
      backend.dispose();
      renderer.domElement.remove();
    },
  };
}
