import {
  type Camera,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  NoToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
} from "three";
import { positionGeometry, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial, type TextureNode } from "three/webgpu";

import type { PipelineCompilingRenderer } from "@/three/pipeline-compiler";
import type { RendererBackend, RendererFramePipeline, RendererSurfaceLike } from "@/three/renderer-backend";

import type { UiAtlasRenderer } from "./ui-atlas";
import { UiCanvas, type UiStageSize } from "./ui-canvas";
import { asShown, presented, type TravelLook, UiTravel } from "./ui-travel";
import type { UiPainter } from "./ui-view";

type StageBackend = RendererBackend & { renderer: RendererSurfaceLike };

export interface UiLayer {
  draw(painter: UiPainter): void;
  takeStale(): boolean;
}

interface UiStageInput {
  backend: StageBackend;
  layers: () => readonly UiLayer[];
  size: UiStageSize;
  sceneSamples: number;
}

export class UiStage {
  private target: RenderTarget;
  private frozen: RenderTarget | null = null;
  private readonly seen: TextureNode;
  private readonly travel: UiTravel;
  private readonly canvas: UiCanvas;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly backdrop: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  private readonly backend: StageBackend;
  private readonly layers: UiStageInput["layers"];
  private stale = true;
  private width = 1;
  private wordsStay = false;
  private readonly awaitingPaint = new Set<() => void>();

  constructor({ backend, layers, size, sceneSamples }: UiStageInput) {
    this.backend = backend;
    this.layers = layers;
    const { renderer } = backend;
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = LinearSRGBColorSpace;
    this.target = new RenderTarget(1, 1, {
      type: HalfFloatType,
      samples: sceneSamples,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    this.canvas = new UiCanvas(renderer as unknown as UiAtlasRenderer, () => this.invalidate());
    this.seen = presented(this.target.texture);
    this.travel = new UiTravel(this.target.texture);
    this.backdrop = new Mesh(new PlaneGeometry(2, 2), backdropMaterial(this.seen));
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -1;
    this.scene.add(this.backdrop, this.travel.still, this.travel.mist, this.canvas.mesh);
    this.resize(size);
  }

  resize(size: UiStageSize): void {
    const { width, height, ratio, sceneRatio } = size;
    this.backend.applyRenderVisuals({
      pixelRatio: ratio,
      shadows: this.backend.renderer.shadowMap.enabled,
      width,
      height,
    });
    this.target.setSize(Math.round(width * sceneRatio), Math.round(height * sceneRatio));
    this.frozen?.setSize(this.target.width, this.target.height);
    this.canvas.resize(size);
    this.travel.resize(size);
    this.width = width;
    this.invalidate();
  }

  showTravel(look: TravelLook): void {
    if (look.still > 0 && !this.travel.still.visible) this.freezePicture();
    this.travel.show(look, this.width);
    this.canvas.strength.value = look.words;
    this.wordsStay = look.wordsStay;
  }

  async readyTravel(): Promise<void> {
    const { mist } = this.travel;
    mist.visible = true;
    await this.backend.renderer.compileAsync?.(mist, this.camera, this.scene);
    mist.visible = false;
  }

  async drawnWhole(): Promise<void> {
    await this.nextPaint();
    while (this.canvas.awaitsPictures) {
      const allArrived = await this.canvas.picturesArrived();
      await this.nextPaint();
      if (!allArrived) return console.warn("The first screen lifts without the pictures that stopped arriving");
    }
  }

  nextPaint(): Promise<void> {
    return new Promise((painted) => void this.awaitingPaint.add(painted));
  }

  invalidate(): void {
    this.stale = true;
  }

  get sceneCompiler(): PipelineCompilingRenderer {
    const renderer: PipelineCompilingRenderer = this.backend.renderer;
    return {
      backend: renderer.backend,
      initTexture: (map) => renderer.initTexture?.(map),
      compileAsync: async (object, camera, scene) =>
        this.intoTarget(() => renderer.compileAsync?.(object, camera, scene)),
    };
  }

  render(scene: Scene, camera: Camera, sceneName: string): void {
    this.renderFrame({ mainScene: scene, mainCamera: camera, sceneName });
  }

  renderFrame(pipeline: RendererFramePipeline): void {
    this.paint();
    this.backend.renderFrame({
      ...pipeline,
      presents: { picture: this.target, scene: this.scene, camera: this.camera },
    });
  }

  renderScene(scene: Scene, camera: Camera): void {
    this.intoTarget(() => this.backend.renderer.render(scene, camera));
  }

  present(sceneName: string): void {
    this.paint();
    this.backend.renderFrame({ mainScene: this.scene, mainCamera: this.camera, sceneName });
  }

  private freezePicture(): void {
    const shown = this.target;
    this.target = this.frozen ?? shown.clone();
    this.frozen = shown;
    this.seen.value = this.target.texture;
    this.travel.freeze(shown.texture);
  }

  private paint(): void {
    if (this.wordsStay) return;
    this.paintStale();
    this.awaitingPaint.forEach((painted) => painted());
    this.awaitingPaint.clear();
  }

  private paintStale(): void {
    const layers = this.layers();
    const stale = layers.map((layer) => layer.takeStale());
    if (!this.stale && !stale.includes(true)) return;
    this.stale = false;
    this.canvas.paint((painter) => layers.forEach((layer) => layer.draw(painter)));
  }

  private intoTarget<Result>(draw: () => Result): Result {
    const { renderer } = this.backend;
    renderer.setRenderTarget?.(this.target);
    try {
      return draw();
    } finally {
      renderer.setRenderTarget?.(null);
    }
  }

  dispose(): void {
    this.canvas.dispose();
    this.backdrop.geometry.dispose();
    this.backdrop.material.dispose();
    this.target.dispose();
    this.frozen?.dispose();
    this.travel.dispose();
  }
}

function backdropMaterial(seen: TextureNode): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, toneMapped: false });
  material.vertexNode = vec4(positionGeometry.xy, 0, 1);
  material.colorNode = asShown(seen);
  return material;
}
