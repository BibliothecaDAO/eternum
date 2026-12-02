import { FloatType, type Camera, type Object3D, type RenderTarget, type Scene } from "three";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { dof } from "three/addons/tsl/display/DepthOfFieldNode.js";
import { smaa } from "three/addons/tsl/display/SMAANode.js";
import type Node from "three/src/nodes/core/Node.js";
import {
  dot,
  emissive,
  mix,
  mrt,
  output,
  pass,
  renderOutput,
  screenCoordinate,
  screenUV,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { RenderPipeline, type WebGPURenderer } from "three/webgpu";
import { cellHash } from "./terrain/terrain-cell-hash";

const GLOW = { strength: 0.35, radius: 0.3, threshold: 0.15 };
const SHADE_TINT = vec3(0.94, 0.98, 1.06);
const LIGHT_TINT = vec3(1.05, 1.0, 0.92);
const SATURATION = 1.1;
const VIGNETTE = 0.18;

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
  private finish: Finish | undefined;
  private lens: LensUniforms | null = null;

  constructor(private readonly renderer: WebGPURenderer) {}

  setLens(lens: Lens | null): void {
    if (Boolean(lens) !== Boolean(this.lens)) {
      this.finish?.dispose();
      this.finish = undefined;
      this.lens = lens ? lensUniforms(lens) : null;
    }
    if (!lens || !this.lens) return;
    this.lens.focus.value = lens.focus;
    this.lens.depth.value = lens.depth;
    this.lens.bokeh.value = lens.bokeh;
  }

  render(scene: Object3D, camera: Camera): void {
    this.finish ??= createFinish(this.renderer, scene, camera, this.lens);
    this.finish.render(scene, camera);
  }

  async compileObjectAsync(object: Object3D, camera: Camera, targetScene: Scene): Promise<void> {
    this.finish ??= createFinish(this.renderer, targetScene, camera, this.lens);
    await this.finish.compileObjectAsync(object, camera, targetScene);
  }

  dispose(): void {
    this.finish?.dispose();
    this.finish = undefined;
  }
}

interface Finish {
  compileObjectAsync(object: Object3D, camera: Camera, targetScene: Scene): Promise<void>;
  render(scene: Object3D, camera: Camera): void;
  dispose(): void;
}

interface FinishCompilingRenderer {
  samples?: number;
  reversedDepthBuffer?: boolean;
  getOutputBufferType?(): number;
  getRenderTarget(): RenderTarget | null;
  setRenderTarget(target: RenderTarget | null): void;
  getMRT(): unknown;
  setMRT(mrtNode: unknown): void;
  compileAsync(
    object: Object3D,
    camera: Camera,
    targetScene: Scene | null,
    onProgress: null,
    contextKey: string,
  ): Promise<unknown>;
}

type ScenePass = ReturnType<typeof pass> & { readonly renderContextKey: string };

function createFinish(renderer: WebGPURenderer, scene: Object3D, camera: Camera, lens: LensUniforms | null): Finish {
  const compilingRenderer = renderer as unknown as FinishCompilingRenderer;
  const scenePass = pass(scene, camera) as ScenePass;
  scenePass.setMRT(mrt({ output, emissive }));
  const colour = scenePass.getTextureNode("output");
  const glow = bloom(scenePass.getTextureNode("emissive"), GLOW.strength, GLOW.radius, GLOW.threshold);
  configurePassRenderTarget(compilingRenderer, scenePass);
  const glowing = colour.add(asColour(glow));
  const focused = lens ? dof(glowing, scenePass.getViewZNode(), lens.focus, lens.depth, lens.bokeh) : null;
  const lit = focused ? asColour(focused) : glowing;
  const toned = renderOutput(vec4(afternoon(lit.rgb), 1));
  const smoothed = smaa(toned);
  const dither = cellHash(screenCoordinate.xy, 7).sub(0.5).div(255);
  const pipeline = new RenderPipeline(renderer as unknown as ConstructorParameters<typeof RenderPipeline>[0]);
  pipeline.outputColorTransform = false;
  pipeline.outputNode = asColour(smoothed).add(vec4(dither, dither, dither, 0));
  return {
    compileObjectAsync: async (object, viewer, targetScene) => {
      configurePassRenderTarget(compilingRenderer, scenePass);
      const previousTarget = compilingRenderer.getRenderTarget();
      const previousMRT = compilingRenderer.getMRT();
      compilingRenderer.setRenderTarget(scenePass.renderTarget);
      compilingRenderer.setMRT(scenePass.getMRT());
      try {
        await compilingRenderer.compileAsync(object, viewer, targetScene, null, scenePass.renderContextKey);
      } finally {
        compilingRenderer.setRenderTarget(previousTarget);
        compilingRenderer.setMRT(previousMRT);
      }
    },
    render: (shown, viewer) => {
      scenePass.scene = shown;
      scenePass.camera = viewer;
      pipeline.render();
    },
    dispose: () =>
      [pipeline, scenePass, glow, smoothed, ...(focused ? [focused] : [])].forEach((owned) =>
        releasable(owned).dispose(),
      ),
  };
}

function configurePassRenderTarget(renderer: FinishCompilingRenderer, scenePass: ScenePass): void {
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

const asColour = (node: object) => node as unknown as Node<"vec4">;
const releasable = (node: object) => node as unknown as { dispose(): void };

function afternoon(colour: Node<"vec3">): Node<"vec3"> {
  const luma = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  const tinted = colour.mul(mix(SHADE_TINT, LIGHT_TINT, smoothstep(0.05, 0.6, luma)));
  const rich = mix(vec3(dot(tinted, vec3(0.2126, 0.7152, 0.0722))), tinted, SATURATION);
  const corner = screenUV.sub(0.5).length();
  return rich.mul(
    corner
      .mul(corner)
      .mul(VIGNETTE * 2)
      .oneMinus(),
  );
}
