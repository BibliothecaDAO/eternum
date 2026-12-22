import type { PipelineCompilingRenderer } from "@/three/pipeline-compiler";
import type { RendererBackend, RendererFramePipeline, RendererSurfaceLike } from "@/three/renderer-backend";
import { resolveRendererTargetPixelRatio } from "@/three/renderer-display-runtime";
import type { UiStageSize } from "@/three/ui/ui-canvas";
import { UiStage } from "@/three/ui/ui-stage";

import { type GameLayers, gameLayers } from "./game-layers";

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
  private layers: GameLayers = gameLayers;
  private leave: () => void = () => {};

  constructor({ backend, size, sceneRatio }: GameInterfaceInput) {
    this.backend = backend;
    this.size = size;
    this.sceneRatio = sceneRatio;
    this.stage = new UiStage({
      backend,
      layers: () => this.layers.shown,
      size: this.stageSize(),
      sceneSamples: SCENE_SAMPLES,
    });
    this.compiler = this.stage.sceneCompiler;
    this.layers.resize(size);
  }

  applyRenderVisuals({ width, height, pixelRatio, shadows }: RenderVisuals): void {
    this.backend.renderer.shadowMap.enabled = shadows;
    this.sceneRatio = pixelRatio;
    this.resize(width, height);
  }

  resize(width: number, height: number): void {
    this.size = { width, height };
    this.stage.resize(this.stageSize());
    this.layers.resize(this.size);
  }

  bringForward(layers: GameLayers): void {
    if (layers === this.layers) return;
    this.layers = layers;
    layers.resize(this.size);
    this.stage.invalidate();
  }

  standIn(page: HTMLElement): void {
    this.leave = this.layers.standIn(page);
  }

  advance(seconds: number): void {
    this.layers.advance(seconds);
  }

  renderFrame(pipeline: RendererFramePipeline): void {
    if (this.layers.takeChanged()) this.stage.invalidate();
    this.stage.renderFrame(pipeline);
  }

  prepareFrame({ mainScene, mainCamera }: RendererFramePipeline): void {
    this.stage.renderScene(mainScene, mainCamera);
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
