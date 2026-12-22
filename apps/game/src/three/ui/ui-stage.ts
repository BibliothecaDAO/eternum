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
  SRGBColorSpace,
  ACESFilmicToneMapping,
} from "three";
import { positionGeometry, renderOutput, texture, vec2, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import type { PipelineCompilingRenderer } from "@/three/pipeline-compiler";
import type { RendererBackend, RendererFramePipeline, RendererSurfaceLike } from "@/three/renderer-backend";

import type { UiAtlasRenderer } from "./ui-atlas";
import { UiCanvas, type UiStageSize } from "./ui-canvas";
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
  private readonly target: RenderTarget;
  private readonly canvas: UiCanvas;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly backdrop: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  private readonly backend: StageBackend;
  private readonly layers: UiStageInput["layers"];
  private stale = true;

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
    this.backdrop = new Mesh(new PlaneGeometry(2, 2), backdropMaterial(this.target));
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -1;
    this.scene.add(this.backdrop, this.canvas.mesh);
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
    this.canvas.resize(size);
    this.invalidate();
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

  private paint(): void {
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
  }
}

function backdropMaterial(target: RenderTarget): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, toneMapped: false });
  const corner = positionGeometry.xy;
  material.vertexNode = vec4(corner, 0, 1);
  const seen = texture(target.texture, vec2(corner.x.mul(0.5).add(0.5), corner.y.mul(-0.5).add(0.5)));
  material.colorNode = renderOutput(vec4(seen.rgb, 1), ACESFilmicToneMapping, SRGBColorSpace);
  return material;
}
