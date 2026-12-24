import { aspects, type HexPosition } from "@bibliothecadao/types";
import {
  AmbientLight,
  Color,
  type ColorRepresentation,
  DirectionalLight,
  Fog,
  HemisphereLight,
  type Material,
  Matrix4,
  type PerspectiveCamera,
  Scene,
  type Vector3,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import { mix, screenUV, uniform } from "three/tsl";

import { WorldAtmosphereController } from "@/three/effects/world-atmosphere-controller";
import { configureWorldSunShadows } from "@/three/effects/world-sun-shadows";
import type { PipelineCompiler } from "@/three/pipeline-compiler";
import {
  builtHeight,
  HYPERSTRUCTURE_COURSE_HEIGHT,
  HYPERSTRUCTURE_MODEL_PATH,
} from "@/three/structures/hyperstructure-design";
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
  type RaceDeep,
  raceDeepFloor,
  type RaceLook,
  type RaceTowerEntry,
} from "./aspect-race-world";
import type { RaceDisplay } from "./race-display";
import { createTowersToCome, type TowerToCome, type TowersToCome } from "./towers-to-come";

const SETTLED_AFTER_SECONDS = 60;
const MIST_FROM = 0.32;
const LOW_STONES_PROGRESS = 25;
const UNDER_THE_FLOOR = -1000;

export interface RaceWorld {
  scene: Scene;
  camera: PerspectiveCamera;
  terrain: ProceduralTerrain;
  atmosphere: WorldAtmosphereController;
  hyperstructures: HyperstructureModel;
  toCome: TowersToCome;
  towers: RaceLook["towers"];
  towerHeights: readonly number[];
  entries: readonly RaceTowerEntry[];
}

export interface RaceWorldInput {
  camera: PerspectiveCamera;
  compile: PipelineCompiler;
  display: Pick<RaceDisplay, "shadows" | "shadowMapSize">;
  look: RaceLook;
  deep: RaceDeep;
  standings: readonly RaceTowerEntry[];
  finishHeight: number;
}

export async function createRaceWorld(input: RaceWorldInput): Promise<RaceWorld> {
  const { camera, compile, display, look } = input;
  const scene = new Scene();
  const sky = new Color(look.fog.color);
  scene.background = sky;
  const target = frameAspectRaceCamera(camera, look);
  let terrain: ProceduralTerrain | null = null;
  let atmosphere: WorldAtmosphereController | null = null;
  let hyperstructures: HyperstructureModel | null = null;
  let toCome: TowersToCome | null = null;
  try {
    const built = await createWorldTerrain(input.deep, look);
    terrain = built.terrain;
    scene.add(terrain.object3d);
    atmosphere = createWorldLighting(scene, target, display, look);
    sky.set(look.fog.color);
    if (look.skyTop !== undefined) scene.backgroundNode = mistSky(look.skyTop, look.fog.color);
    hyperstructures = createHyperstructures(scene, look.towers.length);
    toCome = createTowersToCome(finishedStands(look.towers, built.towerHeights));
    scene.add(toCome.group);
    const { towers } = look;
    const world = { ...built, towers, atmosphere, scene, camera, hyperstructures, toCome, entries: input.standings };
    standTowers(world, input.standings, input.finishHeight);
    await compile(scene, scene);
    return world;
  } catch (error) {
    hyperstructures?.dispose();
    toCome?.dispose();
    terrain?.dispose();
    atmosphere?.dispose();
    throw error;
  }
}

export function standTowers(world: RaceWorld, entries: readonly RaceTowerEntry[], finishHeight: number): void {
  world.entries = entries;
  applyTowers(world, entries, finishHeight);
}

export function advanceRaceWorld(world: RaceWorld, seconds: number): void {
  world.terrain.update(seconds);
  world.hyperstructures.updateAnimations(seconds);
}

export function settleRaceWorld(world: RaceWorld): void {
  advanceRaceWorld(world, SETTLED_AFTER_SECONDS);
}

export function disposeRaceWorld({ scene, hyperstructures, toCome, terrain, atmosphere }: RaceWorld): void {
  (scene.backgroundNode as Node | null)?.dispose();
  scene.backgroundNode = null;
  hyperstructures.group.removeFromParent();
  hyperstructures.dispose();
  toCome.dispose();
  terrain.dispose();
  atmosphere.dispose();
}

const mistSky = (top: ColorRepresentation, mist: ColorRepresentation): Node<"vec3"> =>
  mix(
    uniform(new Color(top)),
    uniform(new Color(mist)),
    screenUV.y.div(MIST_FROM).clamp(0, 1),
  ) as unknown as Node<"vec3">;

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
    const towerHeights = look.towers.map((hex) => {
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
  display: RaceWorldInput["display"],
  look: RaceLook,
): WorldAtmosphereController {
  const ambient = new AmbientLight();
  const hemisphere = new HemisphereLight();
  const sun = new DirectionalLight();
  configureWorldSunShadows(sun, display.shadows, display.shadowMapSize);
  const front = new DirectionalLight(0xffe0b4, 2.4);
  front.position.set(target.x - 6, target.y + 4, target.z + 20);
  front.target.position.copy(target);
  scene.add(ambient, hemisphere, sun, sun.target, front, front.target);
  const fog = new Fog(look.fog.color, look.fog.near, look.fog.far);
  scene.fog = fog;
  const atmosphere = new WorldAtmosphereController(scene, sun, hemisphere, ambient, fog);
  atmosphere.update(RACE_DAYLIGHT_PROGRESS, target, { snap: true, environment: "world" });
  fog.color.set(look.fog.color);
  return atmosphere;
}

function createHyperstructures(scene: Scene, count: number): HyperstructureModel {
  const model = new HyperstructureModel(count);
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

const standOf = ({ col, row }: HexPosition, height: number): Matrix4 => {
  const { x, z } = latticeToWorld(col, row);
  return new Matrix4()
    .makeRotationY(resolveStructureRotationY([HYPERSTRUCTURE_MODEL_PATH], 0))
    .setPosition(x, height, z);
};

const finishedStands = (towers: RaceLook["towers"], heights: readonly number[]) =>
  aspects.map(({ id }, index) => ({
    entityId: ASPECT_HYPERSTRUCTURE_SEEDS[id],
    matrix: standOf(towers[index]!, heights[index]!),
  }));

const isFinished = ({ finished, height }: RaceTowerEntry, finishHeight: number): boolean =>
  finished || (finishHeight > 0 && height >= finishHeight);

const progressOf = ({ height }: RaceTowerEntry, finishHeight: number): number =>
  finishHeight > 0 ? Math.max(0, Math.min(100, Math.round((height / finishHeight) * 100))) : 0;

const airOver = (progress: number): number =>
  HYPERSTRUCTURE_COURSE_HEIGHT * Math.max(0, 1 - progress / LOW_STONES_PROGRESS);

const shapeStart = (progress: number, ground: number): number =>
  progress === 0 ? UNDER_THE_FLOOR : ground + builtHeight(progress) + airOver(progress);

const shapesOf = (
  entries: readonly RaceTowerEntry[],
  towerHeights: readonly number[],
  finishHeight: number,
): TowerToCome[] =>
  entries.flatMap((entry, index) =>
    entry.toCome === null
      ? []
      : [{ side: entry.toCome, above: shapeStart(progressOf(entry, finishHeight), towerHeights[index]!) }],
  );

function applyTowers(
  { hyperstructures: model, toCome, towers, towerHeights }: RaceWorld,
  entries: readonly RaceTowerEntry[],
  finishHeight: number,
): void {
  const count = Math.min(entries.length, towers.length);
  model.setCount(count);
  for (let index = 0; index < count; index += 1) {
    const entry = entries[index]!;
    model.setMatrixAt(index, standOf(towers[index]!, towerHeights[index] ?? 0));
    model.setConstructionAt(index, {
      entityId: ASPECT_HYPERSTRUCTURE_SEEDS[entry.aspectId],
      progress: progressOf(entry, finishHeight),
      completed: isFinished(entry, finishHeight),
    });
  }
  toCome.show(shapesOf(entries, towerHeights, finishHeight));
}
