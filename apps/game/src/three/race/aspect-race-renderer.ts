import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  type Material,
  Matrix4,
  PerspectiveCamera,
  Scene,
  type Vector3,
} from "three";

import { env } from "../../../env";
import { WorldAtmosphereController } from "@/three/effects/world-atmosphere-controller";
import { configureWorldSunShadows } from "@/three/effects/world-sun-shadows";
import { readGraphicsPreferences } from "@/three/graphics-preferences";
import { createPipelineCompiler, type PipelineCompiler } from "@/three/pipeline-compiler";
import { resolveRendererAnimationFrameState } from "@/three/renderer-animation-runtime";
import type { RendererBackend, RendererDeviceLostEvent, RendererSurfaceLike } from "@/three/renderer-backend";
import { initializeRendererBackendRuntime } from "@/three/renderer-backend-runtime";
import { resolveRendererTargetPixelRatio } from "@/three/renderer-display-runtime";
import { HYPERSTRUCTURE_MODEL_PATH } from "@/three/structures/hyperstructure-design";
import { HyperstructureModel } from "@/three/structures/hyperstructure-model";
import { resolveStructureRotationY } from "@/three/structures/structure-orientation";
import { deepFloorUniforms, writeDeepFloorZones } from "@/three/terrain/deep-floor-material";
import { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import { TerrainField } from "@/three/terrain/terrain-field";
import { TERRAIN_DEEP_FOG_COLOR } from "@/three/terrain/terrain-fog-style";
import { latticeToWorld } from "@/three/utils/hex-lattice";
import { MaterialPool } from "@/three/utils/material-pool";
import { configureGltfTextureSupport } from "@/three/utils/utils";
import { worldOrigin } from "@/three/world-origin";
import {
  ASPECT_HYPERSTRUCTURE_SEEDS,
  createAspectRaceTerrainRequests,
  raceDeepFloor,
  frameAspectRaceCamera,
  projectRacePlateAnchors,
  RACE_DAYLIGHT_PROGRESS,
  RACE_TOWER_HEXES,
  type RaceDeep,
  type RaceTowerEntry,
  type TowerPlateAnchor,
} from "./aspect-race-world";
import { raceDisplay, type RaceDisplay } from "./race-display";

export interface AspectRaceRendererHandle {
  readonly canvas: HTMLCanvasElement;
  setStandings(entries: readonly RaceTowerEntry[], finishHeight: number): void;
  setPaused(paused: boolean): void;
  dispose(): void;
}

export interface MountAspectRaceRendererInput {
  isMobileDevice: boolean;
  search: string;
  size(): [width: number, height: number];
  standings: readonly RaceTowerEntry[];
  finishHeight: number;
  deep: RaceDeep;
  onAnchors?(anchors: readonly TowerPlateAnchor[]): void;
  onDeviceLost?(event: RendererDeviceLostEvent): void;
  onError?(error: unknown): void;
}

interface RaceRuntime {
  backend: RendererBackend & { renderer: RendererSurfaceLike };
  display: RaceDisplay;
  scene: Scene;
  camera: PerspectiveCamera;
  terrain: ProceduralTerrain;
  atmosphere: WorldAtmosphereController;
  hyperstructures: HyperstructureModel;
  towerHeights: readonly number[];
  entries: readonly RaceTowerEntry[];
  finishHeight: number;
  paused: boolean;
  disposed: boolean;
}

const MAX_FRAME_DELTA_SECONDS = 0.05;

export async function mountAspectRaceRenderer(input: MountAspectRaceRendererInput): Promise<AspectRaceRendererHandle> {
  const runtime = await createRaceRuntime(input);
  const publishAnchors = () => {
    input.onAnchors?.(projectRacePlateAnchors(runtime.camera, runtime.entries, runtime.towerHeights));
  };
  const renderOnce = () => {
    if (!runtime.disposed) renderRace(runtime);
  };
  let stopLoop = () => {};
  const syncLoop = () => {
    stopLoop();
    stopLoop = runtime.paused || runtime.disposed ? () => {} : startLoop(runtime, input.onError);
  };

  const canvas = runtime.backend.renderer.domElement;
  const resizeObserver = observeCanvas(canvas, () => {
    if (!canvas.isConnected) return;
    resizeRaceView(canvas, runtime);
    publishAnchors();
    if (runtime.paused) renderOnce();
  });

  publishAnchors();
  renderOnce();

  return {
    canvas,
    setStandings: (entries, finishHeight) => {
      if (runtime.disposed) return;
      runtime.entries = entries;
      runtime.finishHeight = finishHeight;
      applyTowers(runtime.hyperstructures, runtime.towerHeights, entries, finishHeight);
      publishAnchors();
      if (runtime.paused) renderOnce();
    },
    setPaused: (paused) => {
      if (runtime.disposed || runtime.paused === paused) return;
      runtime.paused = paused;
      syncLoop();
    },
    dispose: () => {
      if (runtime.disposed) return;
      runtime.disposed = true;
      syncLoop();
      resizeObserver.disconnect();
      runtime.hyperstructures.group.removeFromParent();
      runtime.hyperstructures.dispose();
      runtime.terrain.dispose();
      runtime.atmosphere.dispose();
      runtime.backend.dispose();
    },
  };
}

async function createRaceRuntime(input: MountAspectRaceRendererInput): Promise<RaceRuntime> {
  const [width, height] = input.size();
  const { backend, display } = await startRaceBackend(input);

  const scene = new Scene();
  scene.background = new Color(TERRAIN_DEEP_FOG_COLOR);
  const camera = new PerspectiveCamera(30, width / height, 0.1, 200);
  const target = frameAspectRaceCamera(camera);

  let terrain: ProceduralTerrain | null = null;
  let atmosphere: WorldAtmosphereController | null = null;
  let hyperstructures: HyperstructureModel | null = null;

  try {
    const builtTerrain = await createWorldTerrain(input.deep);
    terrain = builtTerrain.terrain;
    scene.add(terrain.object3d);
    atmosphere = createWorldLighting(scene, target, display);
    const compile = createPipelineCompiler({ getRenderer: () => backend.renderer, getCamera: () => camera });
    hyperstructures = await createHyperstructures(scene, compile);
    applyTowers(hyperstructures, builtTerrain.towerHeights, input.standings, input.finishHeight);
    return {
      backend,
      display,
      scene,
      camera,
      terrain,
      atmosphere,
      hyperstructures,
      towerHeights: builtTerrain.towerHeights,
      entries: input.standings,
      finishHeight: input.finishHeight,
      paused: true,
      disposed: false,
    };
  } catch (error) {
    hyperstructures?.group.removeFromParent();
    hyperstructures?.dispose();
    terrain?.dispose();
    atmosphere?.dispose();
    backend.dispose();
    throw error;
  }
}

async function startRaceBackend(
  input: MountAspectRaceRendererInput,
): Promise<{ backend: RaceRuntime["backend"]; display: RaceDisplay }> {
  let display: RaceDisplay | undefined;
  const { backend, renderer } = await initializeRendererBackendRuntime({
    envBuildMode: env.VITE_PUBLIC_RENDERER_BUILD_MODE,
    isMobileDevice: input.isMobileDevice,
    onDeviceLost: input.onDeviceLost,
    pixelRatio: resolveRendererTargetPixelRatio({ devicePixelRatio: window.devicePixelRatio, cap: 1 }),
    settleGraphics: (device) => {
      display = raceDisplay(device, readGraphicsPreferences(localStorage, device), window.devicePixelRatio);
    },
    search: input.search,
    view: { antialias: true, setsCanvasStyle: false, size: input.size },
  });
  if (!display) throw new Error("The race's renderer started without settling its display");
  const [width, height] = input.size();
  backend.applyRenderVisuals({ pixelRatio: display.pixelRatio, shadows: display.shadows, width, height });
  configureGltfTextureSupport(renderer);
  return { backend, display };
}

async function createWorldTerrain(deep: RaceDeep): Promise<{ terrain: ProceduralTerrain; towerHeights: number[] }> {
  const floor = raceDeepFloor(deep);
  const deepFloor = deepFloorUniforms();
  deepFloor.center.value.set(floor.center.x, floor.center.z);
  writeDeepFloorZones(deepFloor, floor.zones);
  const terrain = new ProceduralTerrain({ streaming: false, deepFloor });
  try {
    const origin = worldOrigin();
    const requests = createAspectRaceTerrainRequests(deep, origin);
    const fields = requests.map((request) => new TerrainField(request));
    const towerHeights = RACE_TOWER_HEXES.map((hex) => {
      const worldCol = hex.col + origin.col;
      const worldRow = hex.row + origin.row;
      const field = fields.find((candidate) => candidate.ownsCell(worldCol, worldRow));
      const { x, z } = latticeToWorld(hex.col, hex.row);
      return field ? field.sampleHeight(x, z) : 0;
    });
    const prepared = await Promise.all(requests.map((request) => terrain.preparePageAsync(request)));
    const fogMask = await terrain.prepareFogMaskAsync(prepared);
    terrain.present(prepared, fogMask);
    terrain.update(0);
    return { terrain, towerHeights };
  } catch (error) {
    terrain.dispose();
    throw error;
  }
}

function createWorldLighting(scene: Scene, target: Vector3, display: RaceDisplay): WorldAtmosphereController {
  const ambient = new AmbientLight();
  const hemisphere = new HemisphereLight();
  const sun = new DirectionalLight();
  configureWorldSunShadows(sun, display.shadows, display.shadowMapSize);
  scene.add(ambient, hemisphere, sun, sun.target);
  const fog = new Fog(TERRAIN_DEEP_FOG_COLOR, 36, 90);
  scene.fog = fog;
  const atmosphere = new WorldAtmosphereController(scene, sun, hemisphere, ambient, fog);
  atmosphere.update(RACE_DAYLIGHT_PROGRESS, target, { snap: true, environment: "world" });
  return atmosphere;
}

async function createHyperstructures(scene: Scene, compile: PipelineCompiler): Promise<HyperstructureModel> {
  const model = new HyperstructureModel(RACE_TOWER_HEXES.length);
  isolatePooledMaterials(model);
  try {
    await compile(model.group, scene);
    scene.add(model.group);
    return model;
  } catch (error) {
    model.dispose();
    throw error;
  }
}

function isolatePooledMaterials(model: HyperstructureModel): void {
  const pool = MaterialPool.getInstance();
  const clonedBySource = new Map<Material, Material>();
  for (const mesh of model.instancedMeshes) {
    const material = mesh.material;
    if (Array.isArray(material) || !pool.isManagedMaterial(material)) continue;
    let clone = clonedBySource.get(material);
    if (!clone) {
      clone = material.clone();
      clonedBySource.set(material, clone);
    }
    pool.releaseMaterial(material);
    mesh.material = clone;
  }
}

function applyTowers(
  model: HyperstructureModel,
  towerHeights: readonly number[],
  entries: readonly RaceTowerEntry[],
  finishHeight: number,
): void {
  const count = Math.min(entries.length, RACE_TOWER_HEXES.length);
  model.setCount(count);
  const yaw = resolveStructureRotationY([HYPERSTRUCTURE_MODEL_PATH], 0);
  for (let index = 0; index < count; index += 1) {
    const entry = entries[index]!;
    const hex = RACE_TOWER_HEXES[index]!;
    const { x, z } = latticeToWorld(hex.col, hex.row);
    const y = towerHeights[index] ?? 0;
    model.setMatrixAt(index, new Matrix4().makeRotationY(yaw).setPosition(x, y, z));
    const progress = finishHeight > 0 ? Math.max(0, Math.min(100, Math.round((entry.height / finishHeight) * 100))) : 0;
    model.setConstructionAt(index, {
      entityId: ASPECT_HYPERSTRUCTURE_SEEDS[entry.aspectId],
      progress,
      completed: entry.finished || (finishHeight > 0 && entry.height >= finishHeight),
    });
  }
}

function renderRace({ backend, scene, camera }: RaceRuntime): void {
  backend.renderFrame({ mainScene: scene, mainCamera: camera, sceneName: "race" });
}

function startLoop(runtime: RaceRuntime, onError?: (error: unknown) => void): () => void {
  let timing = { lastTime: 0, lastFrameTime: 0 };
  let frame = requestAnimationFrame(function tick(time) {
    frame = requestAnimationFrame(tick);
    const state = resolveRendererAnimationFrameState({
      ...timing,
      getCurrentTime: () => time,
      targetFPS: runtime.display.maxFps,
    });
    timing = state;
    if (state.shouldSkipFrame) return;
    const delta = Math.min(MAX_FRAME_DELTA_SECONDS, state.deltaTime);
    try {
      runtime.terrain.update(delta);
      runtime.hyperstructures.updateAnimations(delta);
      renderRace(runtime);
    } catch (error) {
      cancelAnimationFrame(frame);
      onError?.(error);
    }
  });
  return () => cancelAnimationFrame(frame);
}

function observeCanvas(canvas: HTMLCanvasElement, onResize: () => void): ResizeObserver {
  const observer = new ResizeObserver(onResize);
  observer.observe(canvas);
  return observer;
}

function resizeRaceView(canvas: HTMLCanvasElement, runtime: RaceRuntime): void {
  if (runtime.disposed) return;
  const [width, height] = canvasSize(canvas);
  runtime.backend.resize(width, height);
  runtime.camera.aspect = width / height;
  runtime.camera.updateProjectionMatrix();
  frameAspectRaceCamera(runtime.camera);
}

function canvasSize(canvas: HTMLCanvasElement): [width: number, height: number] {
  const bounds = canvas.getBoundingClientRect();
  return [Math.max(1, Math.floor(bounds.width)), Math.max(1, Math.floor(bounds.height))];
}
