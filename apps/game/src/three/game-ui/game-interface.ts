import type { Texture } from "three";

import type { Lens } from "@/three/map-finish";
import type { PipelineCompilingRenderer } from "@/three/pipeline-compiler";
import { settledGraphics } from "@/three/render-profile";
import type { RendererBackend, RendererFramePipeline, RendererSurfaceLike } from "@/three/renderer-backend";
import { interfaceRatio } from "@/three/ui/stage-size";
import type { UiStageSize } from "@/three/ui/ui-canvas";
import { drawUiPicture, type PictureRenderer } from "@/three/ui/ui-picture";
import { UiStage } from "@/three/ui/ui-stage";
import type { TravelLook } from "@/three/ui/ui-travel";

import { type GameLayers, gameLayers } from "./game-layers";
import { kitPictures } from "./kit-pictures";

interface GameInterfaceInput {
  backend: RendererBackend & { renderer: RendererSurfaceLike };
  size: { width: number; height: number };
  sceneRatio: number;
}

type RenderVisuals = Parameters<RendererBackend["applyRenderVisuals"]>[0];

const SCENE_SAMPLES = 0;

export class GameInterface implements Pick<RendererBackend, "applyRenderVisuals" | "resize" | "renderFrame"> {
  readonly compiler: PipelineCompilingRenderer;
  private readonly backend: GameInterfaceInput["backend"];
  private readonly stage: UiStage;
  private size: GameInterfaceInput["size"];
  private sceneRatio: number;
  private layers: GameLayers = gameLayers;
  private leave: () => void = () => {};
  private readonly stopPictures: () => void;

  constructor({ backend, size, sceneRatio }: GameInterfaceInput) {
    this.backend = backend;
    this.size = size;
    this.sceneRatio = sceneRatio;
    this.stage = new UiStage({
      backend,
      layers: () => this.layers.shown,
      size: this.stageSize(),
      sceneSamples: SCENE_SAMPLES,
      keepsDrawing: settledGraphics()?.profile.interfaceMoves === false,
    });
    this.compiler = this.stage.sceneCompiler;
    this.layers.resize(size);
    const renderer = backend.renderer as unknown as PictureRenderer;
    this.stopPictures = kitPictures.stand((node, picture) => drawUiPicture(renderer, node, picture));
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

  showTravel(look: TravelLook): void {
    this.stage.showTravel(look);
  }

  keepPicture(): void {
    this.stage.keepPicture();
  }

  readyTravel(): Promise<void> {
    return this.stage.readyTravel();
  }

  drawnWhole(): Promise<void> {
    return this.stage.drawnWhole();
  }

  get needsPaint(): boolean {
    return this.stage.needsPaint;
  }

  nextPaint(): Promise<void> {
    return this.stage.nextPaint();
  }

  renderCovered(sceneName: string): void {
    if (this.layers.takeChanged()) this.stage.invalidate();
    this.stage.present(sceneName);
  }

  prepareFrame({ mainScene, mainCamera }: RendererFramePipeline): void {
    this.stage.renderScene(mainScene, mainCamera);
  }

  renderBehind({ mainScene, mainCamera }: RendererFramePipeline, lens: Lens | null = null): Texture {
    return this.stage.renderBehind(mainScene, mainCamera, lens);
  }

  dispose(): void {
    this.leave();
    this.stopPictures();
    this.stage.dispose();
  }

  private stageSize(): UiStageSize {
    return {
      ...this.size,
      ratio: interfaceRatio(),
      sceneRatio: this.sceneRatio,
      origin: [0, 0],
    };
  }
}
