import type { PipelineCompilingRenderer } from "@/three/pipeline-compiler";
import type { RendererBackend, RendererFramePipeline, RendererSurfaceLike } from "@/three/renderer-backend";
import { resolveRendererTargetPixelRatio } from "@/three/renderer-display-runtime";
import type { UiStageSize } from "@/three/ui/ui-canvas";
import { UiStage } from "@/three/ui/ui-stage";

import { gameLayers } from "./game-layers";

interface GameInterfaceInput {
  backend: RendererBackend & { renderer: RendererSurfaceLike };
  size: { width: number; height: number };
  sceneRatio: number;
}

type RenderVisuals = Parameters<RendererBackend["applyRenderVisuals"]>[0];

const SHARPEST_INTERFACE_RATIO = 3;
const SCENE_SAMPLES = 0;

export class GameInterface implements Pick<RendererBackend, "applyRenderVisuals" | "resize" | "renderFrame"> {
  readonly compiler: PipelineCompilingRenderer;
  private readonly backend: GameInterfaceInput["backend"];
  private readonly stage: UiStage;
  private size: GameInterfaceInput["size"];
  private sceneRatio: number;
  private leave: () => void = () => {};

  constructor({ backend, size, sceneRatio }: GameInterfaceInput) {
    this.backend = backend;
    this.size = size;
    this.sceneRatio = sceneRatio;
    this.stage = new UiStage({
      backend,
      layers: () => gameLayers.shown,
      size: this.stageSize(),
      sceneSamples: SCENE_SAMPLES,
    });
    this.compiler = this.stage.sceneCompiler;
    gameLayers.resize(size);
  }

  applyRenderVisuals({ width, height, pixelRatio, shadows }: RenderVisuals): void {
    this.backend.renderer.shadowMap.enabled = shadows;
    this.sceneRatio = pixelRatio;
    this.resize(width, height);
  }

  resize(width: number, height: number): void {
    this.size = { width, height };
    this.stage.resize(this.stageSize());
    gameLayers.resize(this.size);
  }

  standIn(page: HTMLElement): void {
    this.leave = gameLayers.standIn(page);
  }

  setShown(shown: boolean): void {
    gameLayers.setShown(shown);
  }

  advance(seconds: number): void {
    gameLayers.advance(seconds);
  }

  renderFrame(pipeline: RendererFramePipeline): void {
    if (gameLayers.takeChanged()) this.stage.invalidate();
    this.stage.renderFrame(pipeline);
  }

  dispose(): void {
    this.leave();
    this.stage.dispose();
  }

  private stageSize(): UiStageSize {
    return {
      ...this.size,
      ratio: resolveRendererTargetPixelRatio({
        devicePixelRatio: window.devicePixelRatio,
        cap: SHARPEST_INTERFACE_RATIO,
      }),
      sceneRatio: this.sceneRatio,
      origin: [0, 0],
    };
  }
}
