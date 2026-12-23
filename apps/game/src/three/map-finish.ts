import { FloatType, Vector2, Vector3, type Camera, type Object3D, type Scene } from "three";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { dof } from "three/addons/tsl/display/DepthOfFieldNode.js";
import type Node from "three/src/nodes/core/Node.js";
import { dot, mix, pass, screenUV, smoothstep, uniform, vec3, vec4 } from "three/tsl";
import { RenderPipeline } from "three/webgpu";
import type { RendererSurfaceLike } from "./renderer-backend";

export interface Lens {
  focus: number;
  depth: number;
  bokeh: number;
  grade?: Grade;
}

export interface Grade {
  bloom: number;
  threshold: number;
  contrast: number;
  saturation: number;
  shadows: readonly [number, number, number];
  lights: readonly [number, number, number];
  vignette: number;
}

const gradeUniforms = (grade: Grade) => ({
  bloom: uniform(grade.bloom),
  threshold: uniform(grade.threshold),
  contrast: uniform(grade.contrast),
  saturation: uniform(grade.saturation),
  shadows: uniform(new Vector3(...grade.shadows)),
  lights: uniform(new Vector3(...grade.lights)),
  vignette: uniform(grade.vignette),
});
type GradeUniforms = ReturnType<typeof gradeUniforms>;

const lensUniforms = (lens: Lens) => ({
  focus: uniform(lens.focus),
  depth: uniform(lens.depth),
  bokeh: uniform(lens.bokeh),
  grade: lens.grade ? gradeUniforms(lens.grade) : null,
  blurs: blursThrough(lens),
});
const blursThrough = (lens: Lens) => !lens.grade || lens.bokeh > 0;
type LensUniforms = ReturnType<typeof lensUniforms>;

const GLOW_SHARE = 0.5;

export class MapFinish {
  private throughLens: ThroughLens | undefined;
  private lens: LensUniforms | null = null;
  private looksThrough = false;

  constructor(private readonly renderer: RendererSurfaceLike) {}

  setLens(lens: Lens | null): void {
    this.looksThrough = lens !== null;
    if (!lens) return;
    if (!this.lens || !sameLensParts(lens, this.lens)) {
      this.dropLens();
      this.lens = lensUniforms(lens);
    }
    this.lens.focus.value = lens.focus;
    this.lens.depth.value = lens.depth;
    this.lens.bokeh.value = lens.bokeh;
    if (lens.grade && this.lens.grade) setGrade(this.lens.grade, lens.grade);
  }

  render(scene: Object3D, camera: Camera): void {
    if (!this.lens || !this.looksThrough) {
      this.renderer.render(scene, camera);
      return;
    }
    this.throughLens ??= createThroughLens(this.renderer, scene, camera, this.lens);
    this.throughLens.render(scene, camera);
  }

  async compileObjectAsync(object: Object3D, camera: Camera, targetScene: Scene): Promise<void> {
    await this.renderer.compileAsync?.(object, camera, targetScene);
  }

  dropLens(): void {
    this.throughLens?.dispose();
    this.throughLens = undefined;
    this.lens = null;
  }

  dispose(): void {
    this.dropLens();
  }
}

const sameLensParts = (lens: Lens, held: LensUniforms): boolean =>
  Boolean(lens.grade) === Boolean(held.grade) && blursThrough(lens) === held.blurs;

const setGrade = (held: GradeUniforms, grade: Grade): void => {
  for (const key of ["bloom", "threshold", "contrast", "saturation", "vignette"] as const) held[key].value = grade[key];
  held.shadows.value.set(...grade.shadows);
  held.lights.value.set(...grade.lights);
};

interface ThroughLens {
  render(scene: Object3D, camera: Camera): void;
  dispose(): void;
}

interface LensDrawingRenderer {
  samples?: number;
  reversedDepthBuffer?: boolean;
  getOutputBufferType?(): number;
  getDrawingBufferSize?(size: Vector2): Vector2;
}

function createThroughLens(
  renderer: RendererSurfaceLike,
  scene: Object3D,
  camera: Camera,
  lens: LensUniforms,
): ThroughLens {
  const scenePass = pass(scene, camera);
  matchRendererTarget(renderer as unknown as LensDrawingRenderer, scenePass);
  const focused = lens.blurs
    ? dof(scenePass.getTextureNode(), scenePass.getViewZNode(), lens.focus, lens.depth, lens.bokeh)
    : null;
  const sharp = (focused ?? scenePass.getTextureNode()) as unknown as Node<"vec4">;
  const graded = lens.grade && gradePicture(sharp, lens.grade);
  const pipeline = new RenderPipeline(renderer as unknown as ConstructorParameters<typeof RenderPipeline>[0]);
  pipeline.outputNode = graded?.shown ?? sharp;
  return {
    render: (shown, viewer) => {
      const share = pictureShareOfCanvas(renderer);
      scenePass.setResolutionScale(share);
      graded?.glow.setResolutionScale(share * GLOW_SHARE);
      scenePass.scene = shown;
      scenePass.camera = viewer;
      pipeline.render();
    },
    dispose: () =>
      [pipeline, scenePass, focused, graded?.glow].forEach((owned) => owned && releasable(owned).dispose()),
  };
}

function gradePicture(picture: Node<"vec4">, grade: GradeUniforms) {
  const glow = bloom(picture as never, 1, 0.55, 0);
  glow.threshold = grade.threshold as never;
  glow.strength = grade.bloom as never;
  const lit = picture.rgb.add((glow as unknown as Node<"vec4">).rgb);
  const luma = dot(lit, vec3(0.2126, 0.7152, 0.0722));
  const tinted = lit.mul(mix(grade.shadows, grade.lights, smoothstep(0.02, 0.7, luma)));
  const rich = mix(vec3(luma), tinted, grade.saturation);
  const crisp = rich.max(0).div(0.35).pow(vec3(grade.contrast)).mul(0.35);
  const edge = smoothstep(0.35, 0.95, screenUV.sub(0.5).length().mul(1.25));
  const shown = vec4(crisp.mul(edge.mul(grade.vignette).oneMinus()), 1) as unknown as Node<"vec4">;
  return { shown, glow };
}

const canvasSize = new Vector2();

function pictureShareOfCanvas(renderer: RendererSurfaceLike): number {
  const picture = renderer.getRenderTarget?.();
  const canvas = (renderer as unknown as LensDrawingRenderer).getDrawingBufferSize?.(canvasSize);
  return picture && canvas ? picture.width / canvas.width : 1;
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
