import {
  Color,
  FloatType,
  Vector3,
  type Camera,
  type Object3D,
  type PerspectiveCamera,
  type RenderTarget,
  type Scene,
} from "three";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { dof } from "three/addons/tsl/display/DepthOfFieldNode.js";
import { smaa } from "three/addons/tsl/display/SMAANode.js";
import type Node from "three/src/nodes/core/Node.js";
import {
  dot,
  emissive,
  mix,
  max,
  mrt,
  mx_fractal_noise_float,
  normalize,
  output,
  pass,
  pow,
  renderOutput,
  screenCoordinate,
  screenUV,
  smoothstep,
  step,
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
  air: Air;
}

export interface Air {
  hazeFrom: number;
  hazeTo: number;
  horizon: Color;
  zenith: Color;
  sun: Color;
  sunDirection: Vector3;
  seconds: number;
}

const lensUniforms = (lens: Lens) => ({
  focus: uniform(lens.focus),
  depth: uniform(lens.depth),
  bokeh: uniform(lens.bokeh),
  hazeFrom: uniform(lens.air.hazeFrom),
  hazeTo: uniform(lens.air.hazeTo),
  horizon: uniform(new Vector3().setFromColor(lens.air.horizon)),
  zenith: uniform(new Vector3().setFromColor(lens.air.zenith)),
  sun: uniform(new Vector3().setFromColor(lens.air.sun)),
  sunDirection: uniform(lens.air.sunDirection.clone()),
  seconds: uniform(lens.air.seconds),
  forward: uniform(new Vector3(0, 0, -1)),
  right: uniform(new Vector3(1, 0, 0)),
  up: uniform(new Vector3(0, 1, 0)),
  far: uniform(1),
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
    this.lens.hazeFrom.value = lens.air.hazeFrom;
    this.lens.hazeTo.value = lens.air.hazeTo;
    this.lens.horizon.value.setFromColor(lens.air.horizon);
    this.lens.zenith.value.setFromColor(lens.air.zenith);
    this.lens.sun.value.setFromColor(lens.air.sun);
    this.lens.sunDirection.value.copy(lens.air.sunDirection);
    this.lens.seconds.value = lens.air.seconds;
  }

  render(scene: Object3D, camera: Camera): void {
    this.finish ??= createFinish(this.renderer, scene, camera, this.lens);
    if (this.lens) aimLens(this.lens, camera as PerspectiveCamera);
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
  compileAsync(object: Object3D, camera: Camera, targetScene?: Scene | null): Promise<unknown>;
}

function createFinish(renderer: WebGPURenderer, scene: Object3D, camera: Camera, lens: LensUniforms | null): Finish {
  const compilingRenderer = renderer as unknown as FinishCompilingRenderer;
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, emissive }));
  const colour = scenePass.getTextureNode("output");
  const glow = bloom(scenePass.getTextureNode("emissive"), GLOW.strength, GLOW.radius, GLOW.threshold);
  configurePassRenderTarget(compilingRenderer, scenePass);
  const aired = lens ? throughAir(colour, scenePass.getViewZNode(), lens) : colour;
  const glowing = aired.add(asColour(glow));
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
        await compilingRenderer.compileAsync(object, viewer, targetScene);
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

function configurePassRenderTarget(renderer: FinishCompilingRenderer, scenePass: ReturnType<typeof pass>): void {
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

function aimLens(lens: LensUniforms, camera: PerspectiveCamera): void {
  camera.updateMatrixWorld();
  const rise = Math.tan((camera.fov * Math.PI) / 360);
  camera.matrixWorld.extractBasis(lens.right.value, lens.up.value, lens.forward.value);
  lens.right.value.normalize().multiplyScalar(rise * camera.aspect);
  lens.up.value.normalize().multiplyScalar(rise);
  lens.forward.value.normalize().negate();
  lens.far.value = camera.far;
}

const SKY_FROM_FAR = 0.95;
const CLOUD_TINT = vec3(1, 0.97, 0.93);

function throughAir(colour: Node<"vec4">, viewZ: Node<"float">, lens: LensUniforms): Node<"vec4"> {
  const distance = viewZ.negate();
  const across = screenUV.x.mul(2).sub(1);
  const upward = screenUV.y.mul(2).oneMinus();
  const ray = normalize(lens.forward.add(lens.right.mul(across)).add(lens.up.mul(upward)));
  const toSun = max(dot(ray, lens.sunDirection), 0);
  const sun = lens.sun;
  const low = lens.horizon;
  const horizon = low.add(sun.mul(pow(toSun, 6).mul(0.25)));
  const drift = ray.xz.div(max(ray.y, 0.06)).mul(0.55).add(lens.seconds.mul(0.012));
  const cloud = smoothstep(0.02, 0.55, mx_fractal_noise_float(vec3(drift, lens.seconds.mul(0.01)), 4)).mul(
    smoothstep(0.03, 0.2, ray.y),
  );
  const clear = mix(horizon, lens.zenith, smoothstep(0, 0.45, ray.y)).add(sun.mul(pow(toSun, 64).mul(0.6)));
  const sky = mix(clear, CLOUD_TINT.mul(low.add(sun.mul(0.35))), cloud.mul(0.75));
  const hazed = mix(colour.rgb, horizon, smoothstep(lens.hazeFrom, lens.hazeTo, distance));
  return vec4(mix(hazed, sky, step(lens.far.mul(SKY_FROM_FAR), distance)), 1);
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
