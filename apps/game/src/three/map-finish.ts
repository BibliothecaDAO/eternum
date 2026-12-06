import { FloatType, type Camera, type Object3D, type Scene } from "three";
import { dof } from "three/addons/tsl/display/DepthOfFieldNode.js";
import type Node from "three/src/nodes/core/Node.js";
import { pass, uniform } from "three/tsl";
import { RenderPipeline } from "three/webgpu";
import type { RendererSurfaceLike } from "./renderer-backend";

export interface Lens {
  focus: number;
  depth: number;
  bokeh: number;
}

const lensUniforms = (lens: Lens) => ({
  focus: uniform(lens.focus),
  depth: uniform(lens.depth),
  bokeh: uniform(lens.bokeh),
});
type LensUniforms = ReturnType<typeof lensUniforms>;

export class MapFinish {
  private throughLens: ThroughLens | undefined;
  private lens: LensUniforms | null = null;

  constructor(private readonly renderer: RendererSurfaceLike) {}

  setLens(lens: Lens | null): void {
    if (Boolean(lens) !== Boolean(this.lens)) {
      this.throughLens?.dispose();
      this.throughLens = undefined;
      this.lens = lens ? lensUniforms(lens) : null;
    }
    if (!lens || !this.lens) return;
    this.lens.focus.value = lens.focus;
    this.lens.depth.value = lens.depth;
    this.lens.bokeh.value = lens.bokeh;
  }

  render(scene: Object3D, camera: Camera): void {
    if (!this.lens) {
      this.renderer.render(scene, camera);
      return;
    }
    this.throughLens ??= createThroughLens(this.renderer, scene, camera, this.lens);
    this.throughLens.render(scene, camera);
  }

  async compileObjectAsync(object: Object3D, camera: Camera, targetScene: Scene): Promise<void> {
    await this.renderer.compileAsync?.(object, camera, targetScene);
  }

  dispose(): void {
    this.throughLens?.dispose();
    this.throughLens = undefined;
  }
}

interface ThroughLens {
  render(scene: Object3D, camera: Camera): void;
  dispose(): void;
}

interface LensDrawingRenderer {
  samples?: number;
  reversedDepthBuffer?: boolean;
  getOutputBufferType?(): number;
}

function createThroughLens(
  renderer: RendererSurfaceLike,
  scene: Object3D,
  camera: Camera,
  lens: LensUniforms,
): ThroughLens {
  const scenePass = pass(scene, camera);
  matchRendererTarget(renderer as unknown as LensDrawingRenderer, scenePass);
  const focused = dof(scenePass.getTextureNode(), scenePass.getViewZNode(), lens.focus, lens.depth, lens.bokeh);
  const pipeline = new RenderPipeline(renderer as unknown as ConstructorParameters<typeof RenderPipeline>[0]);
  pipeline.outputNode = focused as unknown as Node<"vec4">;
  return {
    render: (shown, viewer) => {
      scenePass.scene = shown;
      scenePass.camera = viewer;
      pipeline.render();
    },
    dispose: () => [pipeline, scenePass, focused].forEach((owned) => releasable(owned).dispose()),
  };
}

function matchRendererTarget(renderer: LensDrawingRenderer, scenePass: ReturnType<typeof pass>): void {
  const target = scenePass.renderTarget;
  if (typeof renderer.samples === "number") target.samples = renderer.samples;
  if (typeof renderer.getOutputBufferType === "function") {
    const outputType = renderer.getOutputBufferType() as typeof target.texture.type;
    target.texture.type = outputType;
    for (const texture of target.textures) texture.type = outputType;
  }
  if (renderer.reversedDepthBuffer === true && target.depthTexture !== null) {
    target.depthTexture.type = FloatType;
  }
}

const releasable = (node: object) => node as unknown as { dispose(): void };
