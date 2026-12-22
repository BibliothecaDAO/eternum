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
import type { RendererBackend, RendererSurfaceLike } from "@/three/renderer-backend";

import type { UiAtlasRenderer } from "./ui-atlas";
import { UiCanvas, type UiStageSize } from "./ui-canvas";
import type { UiView } from "./ui-view";

type StageBackend = RendererBackend & { renderer: RendererSurfaceLike };

const SCENE_SAMPLES = 4;

export class UiStage {
  private readonly target: RenderTarget;
  private readonly canvas: UiCanvas;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly backdrop: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;

  constructor(
    private readonly backend: StageBackend,
    private readonly view: UiView,
    size: UiStageSize,
  ) {
    const { renderer } = backend;
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = LinearSRGBColorSpace;
    this.target = new RenderTarget(1, 1, {
      type: HalfFloatType,
      samples: SCENE_SAMPLES,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    this.canvas = new UiCanvas(renderer as unknown as UiAtlasRenderer, () => view.invalidate());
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
    this.view.invalidate();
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
    this.renderScene(scene, camera);
    this.present(sceneName);
  }

  renderScene(scene: Scene, camera: Camera): void {
    this.intoTarget(() => this.backend.renderer.render(scene, camera));
  }

  present(sceneName: string): void {
    if (this.view.takeStale()) this.canvas.paint((painter) => this.view.draw(painter));
    this.backend.renderFrame({ mainScene: this.scene, mainCamera: this.camera, sceneName });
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
