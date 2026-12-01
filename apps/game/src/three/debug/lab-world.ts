import type { LayerPlace } from "@bibliothecadao/types";
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  type Vector3,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { isCoarsePointer } from "@/utils/pointer";
import { env } from "../../../env";
import { WorldAtmosphereController } from "../effects/world-atmosphere-controller";
import { configureWorldSunShadows } from "../effects/world-sun-shadows";
import { WeatherType } from "../managers/weather-manager";
import type { Air, Lens } from "../map-finish";
import { createPipelineCompiler, type PipelineCompilingRenderer } from "../pipeline-compiler";
import type { RendererSurfaceLike } from "../renderer-backend";
import { initializeRendererBackendRuntime } from "../renderer-backend-runtime";
import { configureRendererColorOutput } from "../renderer-color-output";
import { ProceduralTerrain } from "../terrain/procedural-terrain";
import type { TerrainPageRequest } from "../terrain/terrain-types";
import { configureGltfTextureSupport } from "../utils/gltf-loader";
import { HAZE_PAST_FOCUS } from "./lab-haze";
import { WeatherLabRuntime } from "./weather-lab-runtime";

const MAX_FRAME_SECONDS = 0.05;
const SHADOW_HALF = { least: 6, most: 20 };
const HORIZON_LIFT = 1.35;
const ZENITH = new Color(0.1, 0.3, 0.72);

export interface LabLight {
  cycleProgress: number;
  place: LayerPlace | null;
  weather: WeatherType;
  grid: boolean;
  sunFrom: Vector3 | null;
}

export interface LabClock {
  scale: number;
}

interface LoopRenderer extends RendererSurfaceLike {
  setAnimationLoop(callback: (() => void) | null): void;
}

class LabGround {
  readonly terrain = new ProceduralTerrain();
  readonly weather: WeatherLabRuntime;
  private readonly atmosphere: WorldAtmosphereController;
  private readonly sun = new DirectionalLight();
  private readonly ambient = new AmbientLight();
  private readonly hemisphere = new HemisphereLight();
  private props: Promise<void> | null = null;
  private signature = "";
  private weatherShown: WeatherType | null = null;
  private seconds = 0;

  constructor(
    private readonly scene: Scene,
    private readonly controls: { target: Vector3 },
  ) {
    configureWorldSunShadows(this.sun, true, 2048);
    scene.add(this.terrain.object3d, this.sun, this.sun.target, this.ambient, this.hemisphere);
    this.atmosphere = new WorldAtmosphereController(
      scene,
      this.sun,
      this.hemisphere,
      this.ambient,
      new Fog(new Color()),
    );
    this.weather = new WeatherLabRuntime(scene, this.sun, controls, (x, z) => this.terrain.sampleHeight(x, z));
    this.terrain.setQuality("high");
  }

  async loadProps(): Promise<void> {
    this.props ??= this.terrain.loadProps();
    await this.props;
  }

  async present(request: TerrainPageRequest, place: LayerPlace | null, isCurrent: () => boolean): Promise<boolean> {
    if (request.pageKey === this.signature) return false;
    await this.loadProps();
    const page = await this.terrain.preparePageAsync(request);
    const fog = await this.terrain.prepareFogMaskAsync([page]);
    if (!isCurrent()) return false;
    this.terrain.present([page], fog);
    this.terrain.setLayerMist(place);
    this.signature = request.pageKey;
    return true;
  }

  air(focus: number): Air {
    const sky = this.scene.background as Color;
    const sunDirection = this.sun.position.clone().sub(this.sun.target.position).normalize();
    return {
      hazeFrom: focus + HAZE_PAST_FOCUS.from,
      hazeTo: focus + HAZE_PAST_FOCUS.to,
      horizon: sky.clone().multiplyScalar(HORIZON_LIFT),
      zenith: sky.clone().multiply(ZENITH),
      sun: this.sun.color.clone(),
      sunDirection,
      seconds: this.seconds,
    };
  }

  fitShadowTo(reach: number): void {
    const half = Math.min(SHADOW_HALF.most, Math.max(SHADOW_HALF.least, reach));
    Object.assign(this.sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  frame(delta: number, light: LabLight): void {
    this.seconds += delta;
    this.terrain.update(delta);
    this.terrain.setGridAtRest(light.grid ? 1 : 0);
    if (light.weather !== this.weatherShown) {
      this.weather.setWeather(light.weather);
      this.weatherShown = light.weather;
    }
    this.atmosphere.update(light.cycleProgress, this.controls.target, {
      snap: true,
      environment: light.place ?? "world",
    });
    if (light.sunFrom) this.sun.position.copy(this.sun.target.position).add(light.sunFrom);
    this.weather.update(delta, this.atmosphere);
  }

  dispose(): void {
    this.weather.dispose();
    this.terrain.dispose();
    this.terrain.object3d.removeFromParent();
    this.atmosphere.dispose();
    this.sun.shadow.dispose();
    [this.sun, this.sun.target, this.ambient, this.hemisphere].forEach((light) => light.removeFromParent());
  }
}

export interface LabWorld {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly ground: LabGround;
  readonly canvas: HTMLCanvasElement;
  readonly compile: ReturnType<typeof createPipelineCompiler>;
  run(step: (delta: number) => void, light: () => LabLight): void;
  setClock(clock: LabClock): void;
  hold(held: boolean): void;
  step<T>(seconds: number, drawn: () => Promise<T>): Promise<T>;
  setLens(lens: Lens | null): void;
  drawStats(): { drawCalls: number; triangles: number };
  dispose(): void;
}

export async function mountLabWorld(container: HTMLElement, sceneName: string): Promise<LabWorld> {
  const runtime = await initializeRendererBackendRuntime({
    envBuildMode: env.VITE_PUBLIC_RENDERER_BUILD_MODE,
    isMobileDevice: isCoarsePointer(),
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    postProcessing: true,
    search: window.location.search,
  });
  const renderer = runtime.renderer as LoopRenderer;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  configureRendererColorOutput(renderer);
  configureGltfTextureSupport(runtime.renderer as Parameters<typeof configureGltfTextureSupport>[0]);
  const scene = new Scene();
  scene.background = new Color();
  const camera = new PerspectiveCamera(34, 1, 0.1, 400);
  const controls = new OrbitControls(camera, renderer.domElement);
  const ground = new LabGround(scene, controls);
  const compile = createPipelineCompiler({
    getRenderer: () => runtime.renderer as PipelineCompilingRenderer,
    getCamera: () => camera,
    compileObjectAsync: (object, viewer, targetScene) =>
      runtime.backend.compileObjectAsync?.(object, viewer, targetScene) ?? Promise.resolve(),
  });
  const observer = new ResizeObserver(() => {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    runtime.backend.resize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  });
  let clock: LabClock = { scale: 1 };
  let stepFrame: (delta: number) => void = () => {};
  let readLight: (() => LabLight) | null = null;
  let last = performance.now();
  let held = false;
  let stepped: { seconds: number; draw: () => void; fail: (reason: Error) => void } | null = null;

  const advance = (seconds: number) => {
    renderer.info.reset();
    const delta = seconds * clock.scale;
    stepFrame(delta);
    if (readLight) ground.frame(delta, readLight());
    controls.update();
    runtime.backend.renderFrame({ mainCamera: camera, mainScene: scene, sceneName });
  };
  const loop = () => {
    const now = performance.now();
    const real = Math.min((now - last) / 1000, MAX_FRAME_SECONDS);
    last = now;
    if (stepped) {
      const { seconds, draw } = stepped;
      stepped = null;
      advance(seconds);
      draw();
    } else if (!held) advance(real);
  };

  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";
  container.replaceChildren(renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 1;
  controls.maxDistance = 80;
  observer.observe(container);

  return {
    scene,
    camera,
    controls,
    ground,
    canvas: renderer.domElement,
    compile,
    run(step, light) {
      stepFrame = step;
      readLight = light;
      last = performance.now();
      renderer.setAnimationLoop(loop);
    },
    setClock(next) {
      clock = next;
    },
    hold(next) {
      held = next;
    },
    step: (seconds, drawn) =>
      new Promise((resolve, reject) => {
        if (stepped) return reject(new Error("The lab world is already drawing a step"));
        stepped = { seconds, fail: reject, draw: () => void drawn().then(resolve, reject) };
      }),
    setLens(lens) {
      runtime.backend.setLens?.(lens);
    },
    drawStats: () => ({
      drawCalls: renderer.info.render.drawCalls ?? renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    dispose() {
      stepped?.fail(new Error("The lab world was disposed"));
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      ground.dispose();
      runtime.backend.dispose();
      renderer.domElement.remove();
    },
  };
}
