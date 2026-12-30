import {
  type Camera,
  CustomBlending,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  NearestFilter,
  NoBlending,
  NoToneMapping,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  type Texture,
} from "three";
import { positionGeometry, uniform, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial, type TextureNode } from "three/webgpu";

import { type Lens, MapFinish } from "@/three/map-finish";
import type { PipelineCompilingRenderer } from "@/three/pipeline-compiler";
import type { RendererBackend, RendererFramePipeline, RendererSurfaceLike } from "@/three/renderer-backend";

import type { UiAtlasRenderer } from "./ui-atlas";
import { drawnPixels, type UiBounds } from "./changed-areas";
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
  keepsDrawing?: boolean;
}

export class UiStage {
  private readonly target: RenderTarget;
  private behind: { picture: RenderTarget; finish: MapFinish } | null = null;
  private readonly travel: UiTravel;
  private readonly canvas: UiCanvas;
  private readonly kept: KeptDrawing | null;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly backdrop: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  private readonly backend: StageBackend;
  private readonly layers: UiStageInput["layers"];
  private stale = true;
  private wordsStay = false;
  private readonly awaitingPaint = new Set<() => void>();

  constructor({ backend, layers, size, sceneSamples, keepsDrawing = false }: UiStageInput) {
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
    this.travel = new UiTravel();
    this.backdrop = new Mesh(new PlaneGeometry(2, 2), backdropMaterial(presented(this.target.texture)));
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -1;
    this.kept = keepsDrawing ? new KeptDrawing(this.canvas.mesh) : null;
    this.scene.add(this.backdrop, this.travel.leftBehind, this.travel.mist, this.kept?.cover ?? this.canvas.mesh);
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
    this.resizePicture(this.target, Math.round(width * sceneRatio), Math.round(height * sceneRatio));
    if (this.behind) this.resizePicture(this.behind.picture, this.target.width, this.target.height);
    this.canvas.resize(size);
    this.kept?.resize(size);
    this.travel.resize(size);
    this.invalidate();
  }

  showTravel(look: TravelLook): void {
    this.travel.show(look, (cloud, picture) =>
      this.into(picture, () => this.backend.renderer.render(cloud, this.camera)),
    );
    (this.kept ?? this.canvas).strength.value = look.words;
    this.wordsStay = look.wordsStay;
  }

  keepPicture(): void {
    const { pictureLeft } = this.travel;
    this.resizePicture(pictureLeft, this.target.width, this.target.height);
    this.into(pictureLeft, () => this.backend.renderer.render(this.backdrop, this.camera));
  }

  async readyTravel(): Promise<void> {
    const { mist, leftBehind, cloud, picture } = this.travel;
    const { renderer } = this.backend;
    const cloudReady = this.into(picture, () => renderer.compileAsync?.(cloud, this.camera));
    const covers = [mist, leftBehind];
    const coversReady = covers.map((cover) => {
      cover.visible = true;
      return renderer.compileAsync?.(cover, this.camera, this.scene);
    });
    await Promise.all([cloudReady, ...coversReady]);
    for (const cover of covers) cover.visible = false;
  }

  async drawnWhole(): Promise<void> {
    await this.nextPaint();
    while (this.canvas.awaitsPictures) {
      const allArrived = await this.canvas.picturesArrived();
      await this.nextPaint();
      if (!allArrived) return console.warn("The first screen lifts without the pictures that stopped arriving");
    }
  }

  get needsPaint(): boolean {
    return this.awaitingPaint.size !== 0;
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
      compileAsync: async (...asked) => this.intoTarget(() => renderer.compileAsync?.(...asked)),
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

  renderBehind(scene: Scene, camera: Camera, lens: Lens | null): Texture {
    const { picture, finish } = (this.behind ??= this.pictureBehind());
    finish.setLens(lens);
    this.into(picture, () => finish.render(scene, camera));
    return picture.texture;
  }

  present(sceneName: string): void {
    this.paint();
    this.backend.renderFrame({ mainScene: this.scene, mainCamera: this.camera, sceneName });
  }

  private resizePicture(picture: RenderTarget, width: number, height: number): void {
    picture.setSize(width, height);
    this.backend.renderer.initRenderTarget?.(picture);
  }

  private pictureBehind() {
    const picture = this.target.clone();
    this.resizePicture(picture, this.target.width, this.target.height);
    return { picture, finish: new MapFinish(this.backend.renderer) };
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
    const isStale = this.stale || stale.includes(true);
    if (isStale) {
      const redrawAll = this.stale;
      this.stale = false;
      this.canvas.paint(() => layers.forEach((layer, i) => this.canvas.drawLayer(layer, redrawAll || stale[i]!)));
    }
    if (this.kept && (isStale || this.canvas.turns))
      for (const area of this.canvas.takeChanged()) this.kept.draw(this.backend.renderer, this.camera, area);
  }

  private intoTarget<Result>(draw: () => Result): Result {
    return this.into(this.target, draw);
  }

  private into<Result>(picture: RenderTarget, draw: () => Result): Result {
    const { renderer } = this.backend;
    renderer.setRenderTarget?.(picture);
    try {
      return draw();
    } finally {
      renderer.setRenderTarget?.(null);
    }
  }

  dispose(): void {
    this.canvas.dispose();
    this.kept?.dispose();
    this.backdrop.geometry.dispose();
    this.backdrop.material.dispose();
    this.target.dispose();
    this.behind?.picture.dispose();
    this.behind?.finish.dispose();
    this.travel.dispose();
  }
}

class KeptDrawing {
  readonly strength = uniform(1);
  readonly cover: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  private readonly scene = new Scene();
  private readonly target = new RenderTarget(1, 1, {
    depthBuffer: false,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });

  private readonly eraser = new Mesh(
    new PlaneGeometry(2, 2),
    new MeshBasicNodeMaterial({ transparent: true, blending: NoBlending, depthTest: false, depthWrite: false }),
  );

  constructor(drawing: Mesh) {
    this.scene.add(this.eraser, drawing);
    this.eraser.material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    this.eraser.material.colorNode = vec4(0);
    this.eraser.frustumCulled = false;
    this.eraser.renderOrder = -1;
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    material.colorNode = presented(this.target.texture).mul(this.strength);
    this.cover = new Mesh(new PlaneGeometry(2, 2), material);
    this.cover.frustumCulled = false;
  }

  resize(size: UiStageSize): void {
    const { right, bottom } = drawnPixels(size);
    this.target.setSize(right, bottom);
  }

  draw(renderer: RendererSurfaceLike, camera: Camera, { left, top, right, bottom }: UiBounds): void {
    this.target.scissor.set(left, top, right - left, bottom - top);
    this.target.scissorTest = true;
    const { autoClear } = renderer;
    const shown = renderer.getRenderTarget?.() ?? null;
    renderer.autoClear = false;
    renderer.setRenderTarget?.(this.target);
    try {
      renderer.render(this.scene, camera);
    } finally {
      renderer.setRenderTarget?.(shown);
      renderer.autoClear = autoClear;
    }
  }

  dispose(): void {
    this.target.dispose();
    this.eraser.geometry.dispose();
    this.eraser.material.dispose();
    this.cover.geometry.dispose();
    this.cover.material.dispose();
  }
}

function backdropMaterial(seen: TextureNode): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, toneMapped: false });
  material.vertexNode = vec4(positionGeometry.xy, 0, 1);
  material.colorNode = asShown(seen);
  return material;
}
