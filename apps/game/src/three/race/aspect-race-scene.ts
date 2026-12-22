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

import { WorldAtmosphereController } from "@/three/effects/world-atmosphere-controller";
import { configureWorldSunShadows } from "@/three/effects/world-sun-shadows";
import { createPipelineCompiler, type PipelineCompilingRenderer } from "@/three/pipeline-compiler";
import { HYPERSTRUCTURE_MODEL_PATH } from "@/three/structures/hyperstructure-design";
import { HyperstructureModel } from "@/three/structures/hyperstructure-model";
import { resolveStructureRotationY } from "@/three/structures/structure-orientation";
import { deepFloorUniforms, writeDeepFloorZones } from "@/three/terrain/deep-floor-material";
import { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import { TerrainField } from "@/three/terrain/terrain-field";
import { latticeToWorld } from "@/three/utils/hex-lattice";
import { MaterialPool } from "@/three/utils/material-pool";
import { worldOrigin } from "@/three/world-origin";
import {
  ASPECT_HYPERSTRUCTURE_SEEDS,
  createAspectRaceTerrainRequests,
  frameAspectRaceCamera,
  RACE_DAYLIGHT_PROGRESS,
  RACE_TOWER_HEXES,
  type RaceDeep,
  raceDeepFloor,
  raceFogRange,
  type RaceLook,
  type RaceTowerEntry,
} from "./aspect-race-world";
import type { RaceDisplay } from "./race-display";

const SETTLED_AFTER_SECONDS = 60;

export interface RaceWorld {
  scene: Scene;
  camera: PerspectiveCamera;
  sun: DirectionalLight;
  terrain: ProceduralTerrain;
  atmosphere: WorldAtmosphereController;
  hyperstructures: HyperstructureModel;
  towerHeights: readonly number[];
  entries: readonly RaceTowerEntry[];
}

export interface RaceWorldInput {
  renderer: PipelineCompilingRenderer;
  display: RaceDisplay;
  look: RaceLook;
  aspect: number;
  deep: RaceDeep;
  standings: readonly RaceTowerEntry[];
  finishHeight: number;
}

export async function createRaceWorld(input: RaceWorldInput): Promise<RaceWorld> {
  const { renderer, display, look } = input;
  const scene = new Scene();
  const sky = new Color(look.fog.color);
  scene.background = sky;
  const camera = new PerspectiveCamera(30, input.aspect, 0.1, 200);
  const target = frameAspectRaceCamera(camera, look);
  let terrain: ProceduralTerrain | null = null;
  let atmosphere: WorldAtmosphereController | null = null;
  let hyperstructures: HyperstructureModel | null = null;
  try {
    const built = await createWorldTerrain(input.deep, look);
    terrain = built.terrain;
    scene.add(terrain.object3d);
    const lighting = createWorldLighting(scene, target, display, look);
    atmosphere = lighting.atmosphere;
    sky.set(look.fog.color);
    hyperstructures = createHyperstructures(scene);
    const world = { ...built, ...lighting, scene, camera, hyperstructures, entries: input.standings };
    standTowers(world, input.standings, input.finishHeight);
    await createPipelineCompiler({ getRenderer: () => renderer, getCamera: () => camera })(scene, scene);
    return world;
  } catch (error) {
    hyperstructures?.dispose();
    terrain?.dispose();
    atmosphere?.dispose();
    throw error;
  }
}

export function standTowers(world: RaceWorld, entries: readonly RaceTowerEntry[], finishHeight: number): void {
  world.entries = entries;
  applyTowers(world.hyperstructures, world.towerHeights, entries, finishHeight);
  world.sun.shadow.needsUpdate = true;
}

export function fitRaceWorld({ scene, camera }: RaceWorld, look: RaceLook, aspect: number): void {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  frameAspectRaceCamera(camera, look);
  if (scene.fog instanceof Fog) Object.assign(scene.fog, raceFogRange(look, aspect));
}

export function advanceRaceWorld(world: RaceWorld, seconds: number): void {
  world.terrain.update(seconds);
  if (world.hyperstructures.updateAnimations(seconds)) world.sun.shadow.needsUpdate = true;
}

export function settleRaceWorld(world: RaceWorld): void {
  advanceRaceWorld(world, SETTLED_AFTER_SECONDS);
}

export function disposeRaceWorld({ hyperstructures, terrain, atmosphere }: RaceWorld): void {
  hyperstructures.group.removeFromParent();
  hyperstructures.dispose();
  terrain.dispose();
  atmosphere.dispose();
}

async function createWorldTerrain(
  deep: RaceDeep,
  look: RaceLook,
): Promise<{ terrain: ProceduralTerrain; towerHeights: number[] }> {
  const floor = raceDeepFloor(deep);
  const deepFloor = deepFloorUniforms();
  deepFloor.center.value.set(floor.center.x, floor.center.z);
  writeDeepFloorZones(deepFloor, floor.zones);
  const terrain = new ProceduralTerrain({ streaming: false, deepFloor });
  try {
    const origin = worldOrigin();
    const requests = createAspectRaceTerrainRequests(deep, look, origin);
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

function createWorldLighting(
  scene: Scene,
  target: Vector3,
  display: RaceDisplay,
  look: RaceLook,
): { atmosphere: WorldAtmosphereController; sun: DirectionalLight } {
  const ambient = new AmbientLight();
  const hemisphere = new HemisphereLight();
  const sun = new DirectionalLight();
  configureWorldSunShadows(sun, display.shadows, display.shadowMapSize);
  scene.add(ambient, hemisphere, sun, sun.target);
  sun.shadow.autoUpdate = !look.stillShadows;
  sun.shadow.needsUpdate = true;
  const fog = new Fog(look.fog.color, look.fog.near, look.fog.far);
  scene.fog = fog;
  const atmosphere = new WorldAtmosphereController(scene, sun, hemisphere, ambient, fog);
  atmosphere.update(RACE_DAYLIGHT_PROGRESS, target, { snap: true, environment: "world" });
  fog.color.set(look.fog.color);
  return { atmosphere, sun };
}

function createHyperstructures(scene: Scene): HyperstructureModel {
  const model = new HyperstructureModel(RACE_TOWER_HEXES.length);
  isolatePooledMaterials(model);
  scene.add(model.group);
  return model;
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
