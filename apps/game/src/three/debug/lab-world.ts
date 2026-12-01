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
import {
  BIOMES_LAB_LAYERS,
  BIOMES_LAB_TIMES,
  biomesLabTerrainRequest,
  type BiomesLabSettings,
} from "@/lab/biomes/biomes-lab-catalog";
import { isCoarsePointer } from "@/utils/pointer";
import { env } from "../../../env";
import { WorldAtmosphereController } from "../effects/world-atmosphere-controller";
import { configureWorldSunShadows } from "../effects/world-sun-shadows";
import { WeatherType, weatherLighting } from "../managers/weather-manager";
import { createPipelineCompiler, type PipelineCompilingRenderer } from "../pipeline-compiler";
import type { RendererSurfaceLike } from "../renderer-backend";
import { initializeRendererBackendRuntime } from "../renderer-backend-runtime";
import { configureRendererColorOutput } from "../renderer-color-output";
import { ProceduralTerrain } from "../terrain/procedural-terrain";
import { configureGltfTextureSupport } from "../utils/gltf-loader";

const STORM = weatherLighting(WeatherType.STORM);
const MAX_FRAME_SECONDS = 0.05;

interface LoopRenderer extends RendererSurfaceLike {
  setAnimationLoop(callback: (() => void) | null): void;
}

export class LabGround {
  readonly terrain = new ProceduralTerrain();
  private readonly atmosphere: WorldAtmosphereController;
  private readonly sun = new DirectionalLight();
  private readonly ambient = new AmbientLight();
  private readonly hemisphere = new HemisphereLight();
  private props: Promise<void> | null = null;
  private signature = "";

  constructor(scene: Scene) {
    configureWorldSunShadows(this.sun, true, 2048);
    scene.add(this.terrain.object3d, this.sun, this.sun.target, this.ambient, this.hemisphere);
    this.atmosphere = new WorldAtmosphereController(
      scene,
      this.sun,
      this.hemisphere,
      this.ambient,
      new Fog(new Color()),
    );
    this.terrain.setQuality("high");
  }

  async present(settings: BiomesLabSettings, isCurrent: () => boolean): Promise<boolean> {
    const request = biomesLabTerrainRequest(settings);
    if (request.pageKey === this.signature) return false;
    this.props ??= this.terrain.loadProps();
    await this.props;
    const page = await this.terrain.preparePageAsync(request);
    const fog = await this.terrain.prepareFogMaskAsync([page]);
    if (!isCurrent()) return false;
    this.terrain.present([page], fog);
    this.terrain.setLayerMist(BIOMES_LAB_LAYERS[settings.layer].place);
    this.signature = request.pageKey;
    return true;
  }

  frame(delta: number, target: Vector3, settings: BiomesLabSettings): void {
    this.terrain.update(delta);
    this.terrain.setGridAtRest(settings.grid ? 1 : 0);
    const place = BIOMES_LAB_LAYERS[settings.layer].place;
    this.atmosphere.update(BIOMES_LAB_TIMES[settings.time], target, { snap: true, environment: place ?? "world" });
    if (settings.storm)
      this.atmosphere.applyWeatherModulation(
        STORM.skyDarkness,
        STORM.fogDensity,
        STORM.sunOcclusion,
        STORM.ambientBoost,
      );
  }

  dispose(): void {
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
  readonly compile: ReturnType<typeof createPipelineCompiler>;
  run(step: (delta: number) => void, settings: () => BiomesLabSettings): void;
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
  const scene = new Scene();
  scene.background = new Color();
  const camera = new PerspectiveCamera(34, 1, 0.1, 400);
  const controls = new OrbitControls(camera, renderer.domElement);
  const ground = new LabGround(scene);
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

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  configureRendererColorOutput(renderer);
  configureGltfTextureSupport(runtime.renderer as Parameters<typeof configureGltfTextureSupport>[0]);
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
    compile,
    run(step, settings) {
      let last = performance.now();
      renderer.setAnimationLoop(() => {
        renderer.info.reset();
        const now = performance.now();
        const delta = Math.min((now - last) / 1000, MAX_FRAME_SECONDS);
        last = now;
        step(delta);
        ground.frame(delta, controls.target, settings());
        controls.update();
        runtime.backend.renderFrame({ mainCamera: camera, mainScene: scene, sceneName });
      });
    },
    drawStats: () => ({
      drawCalls: renderer.info.render.drawCalls ?? renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      ground.dispose();
      runtime.backend.dispose();
      renderer.domElement.remove();
    },
  };
}
