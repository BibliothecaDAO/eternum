import { Biome, NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { deepCenter, deepZoneAt, deepZoneBounds, type DeepGeometryRules } from "@bibliothecadao/eternum/game-client";
import type { AspectId, HexPosition } from "@bibliothecadao/types";
import { type ColorRepresentation, PerspectiveCamera, Vector3 } from "three";

import { latticeToWorld } from "@/three/utils/hex-lattice";
import { TERRAIN_DEEP_FOG_COLOR } from "@/three/terrain/terrain-fog-style";
import { worldOrigin } from "@/three/world-origin";
import type { TerrainPageRequest } from "@/three/terrain/terrain-types";
import { buildWorldmapTerrainPageRequests } from "@/three/terrain/worldmap-procedural-terrain";

export interface RaceTowerEntry {
  aspectId: AspectId;
  height: number;
  finished: boolean;
}

export interface TowerPlateAnchor {
  aspectId: AspectId;
  leftPercent: number;
  topPercent: number;
}

export const ASPECT_HYPERSTRUCTURE_SEEDS = {
  1: 1,
  2: 2,
  3: 4,
  4: 23,
} as const satisfies Record<AspectId, number>;

export const RACE_TOWER_HEXES = [
  { col: 19, row: 12 },
  { col: 21, row: 12 },
  { col: 23, row: 12 },
  { col: 25, row: 12 },
] as const;

export const RACE_DAYLIGHT_PROGRESS = 54;

const COLUMNS = 45;
const PAGE_COLUMNS = 15;
const PAGE_ROWS = 10;
const TOWER_ROW = RACE_TOWER_HEXES[0].row;
const TOWER_MIN_COL = RACE_TOWER_HEXES[0].col;
const TOWER_MAX_COL = RACE_TOWER_HEXES[RACE_TOWER_HEXES.length - 1].col;
const CAMERA_FOV = 30;
const TOWER_TARGET_Y = 1.35;
const VIEW_UNITS = 1000;
const PLATE_Z_OFFSET = 1.05;
const RACE_CLIMATE = { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 };
const RACE_CENTER = { col: (TOWER_MIN_COL + TOWER_MAX_COL) / 2, row: TOWER_ROW };

export interface RaceLook {
  pitchDegrees: number;
  towersShare: number;
  leastSpan: number;
  leastAspect: number;
  liftShare: number;
  rows: number;
  columns: readonly [from: number, to: number];
  fog: { color: ColorRepresentation; near: number; far: number; measuredAtAspect?: number };
}

const DEEP_FOG = { color: TERRAIN_DEEP_FOG_COLOR, near: 36, far: 90 };

export const HOME_RACE_LOOK: RaceLook = {
  pitchDegrees: 38,
  towersShare: 0.78,
  leastSpan: 5.6,
  leastAspect: 0.5,
  liftShare: 0,
  rows: 20,
  columns: [0, COLUMNS],
  fog: DEEP_FOG,
};

export const SEASON_RACE_LOOKS = {
  desktop: {
    ...HOME_RACE_LOOK,
    pitchDegrees: 30,
    towersShare: 0.7,
    leastSpan: 0,
    leastAspect: 0,
    liftShare: 0.13,
  },
  phone: {
    ...HOME_RACE_LOOK,
    pitchDegrees: 36,
    towersShare: 0.76,
    leastSpan: 0,
    leastAspect: 0,
    liftShare: 0.02,
    rows: 30,
    columns: [PAGE_COLUMNS, PAGE_COLUMNS * 2],
    fog: { color: 0x1b1430, near: 54, far: 66, measuredAtAspect: 390 / 844 },
  },
} as const satisfies Record<string, RaceLook>;

export interface RaceStand {
  target: readonly [x: number, y: number, z: number];
  distance: number;
  tilt: number;
  turn: number;
  fov: number;
}

export type RaceDeep = DeepGeometryRules & { spacing: number };

const deepHexAt = (deep: RaceDeep, col: number, row: number) => {
  const center = deepCenter(deep.spacing);
  return { col: center.col + col - RACE_CENTER.col, row: center.row + row - RACE_CENTER.row };
};

export const raceDeepFloor = (deep: RaceDeep) => ({
  center: latticeToWorld(RACE_CENTER.col, RACE_CENTER.row),
  zones: deepZoneBounds(deep, 1),
});

export function createAspectRaceTerrainRequests(
  deep: RaceDeep,
  look: RaceLook,
  origin: HexPosition = worldOrigin(),
): TerrainPageRequest[] {
  const towerCells = new Set(RACE_TOWER_HEXES.map(({ col, row }) => `${col}:${row}`));
  const sightlineCells = new Set(RACE_TOWER_HEXES.map(({ col, row }) => `${col}:${row + 1}`));
  const [firstColumn, endColumn] = look.columns;
  const cells = Array.from({ length: COLUMNS * look.rows }, (_, index) => {
    const col = index % COLUMNS;
    const row = Math.floor(index / COLUMNS);
    const key = `${col}:${row}`;
    const hex = deepHexAt(deep, col, row);
    const deepZone = deepZoneAt(deep.spacing, deep, 1, hex);
    if (!deepZone) throw new Error(`The race's cell ${key} has no zone of the arena`);
    return {
      biomeKey: Biome.getBiome(hex.col, hex.row, RACE_CLIMATE),
      surfacePresentation: "deep" as const,
      deepZone,
      col: col + origin.col,
      occupied: towerCells.has(key) || sightlineCells.has(key),
      row: row + origin.row,
    };
  });
  return buildWorldmapTerrainPageRequests({
    cells: cells.filter(({ col }) => col - origin.col >= firstColumn && col - origin.col < endColumn),
    climate: RACE_CLIMATE,
    mapCenter: 0,
    pageHeight: PAGE_ROWS,
    pageOrigin: { col: origin.col, row: origin.row },
    pageWidth: PAGE_COLUMNS,
    subdivisions: 3,
  });
}

export function frameAspectRaceCamera(camera: PerspectiveCamera, look: RaceLook): Vector3 {
  const first = latticeToWorld(RACE_TOWER_HEXES[0].col, RACE_TOWER_HEXES[0].row);
  const last = latticeToWorld(
    RACE_TOWER_HEXES[RACE_TOWER_HEXES.length - 1].col,
    RACE_TOWER_HEXES[RACE_TOWER_HEXES.length - 1].row,
  );
  const center = new Vector3((first.x + last.x) / 2, TOWER_TARGET_Y, (first.z + last.z) / 2);
  if (camera.fov !== CAMERA_FOV) {
    camera.fov = CAMERA_FOV;
    camera.updateProjectionMatrix();
  }
  const halfFovRad = (camera.fov * Math.PI) / 360;
  const aspect = Math.max(camera.aspect, look.leastAspect);
  const idealHorizSpan = Math.abs(last.x - first.x) / look.towersShare;
  const vertSpan = Math.max(look.leastSpan, idealHorizSpan / aspect);
  const pitch = (look.pitchDegrees * Math.PI) / 180;
  const distance = vertSpan / (2 * Math.tan(halfFovRad));
  camera.position.set(center.x, center.y + distance * Math.sin(pitch), center.z + distance * Math.cos(pitch));
  camera.lookAt(center);
  if (look.liftShare > 0) {
    const seen = camera.aspect * VIEW_UNITS;
    camera.setViewOffset(seen, VIEW_UNITS, 0, look.liftShare * VIEW_UNITS, seen, VIEW_UNITS);
  }
  camera.updateMatrixWorld();
  return center;
}

export function raceStand(look: RaceLook, aspect: number): RaceStand {
  const camera = new PerspectiveCamera(CAMERA_FOV, aspect);
  const center = frameAspectRaceCamera(camera, look);
  const distance = camera.position.distanceTo(center);
  const seen = 2 * distance * Math.tan((CAMERA_FOV * Math.PI) / 360);
  const pitch = (look.pitchDegrees * Math.PI) / 180;
  const lift = look.liftShare * seen;
  return {
    target: [center.x, center.y - lift * Math.cos(pitch), center.z + lift * Math.sin(pitch)],
    distance,
    tilt: 90 - look.pitchDegrees,
    turn: 0,
    fov: CAMERA_FOV,
  };
}

export function raceFogRange({ fog }: RaceLook, aspect: number): { near: number; far: number } {
  const reach = fog.measuredAtAspect ? fog.measuredAtAspect / aspect : 1;
  return { near: fog.near * reach, far: fog.far * reach };
}

export function projectRacePlateAnchors(
  camera: PerspectiveCamera,
  entries: readonly RaceTowerEntry[],
  towerHeights: readonly number[],
  [highest, lowest]: readonly [number, number] = [58, 90],
): TowerPlateAnchor[] {
  const count = Math.min(entries.length, RACE_TOWER_HEXES.length);
  const point = new Vector3();
  const anchors: TowerPlateAnchor[] = [];
  for (let index = 0; index < count; index += 1) {
    const entry = entries[index]!;
    const hex = RACE_TOWER_HEXES[index]!;
    const { x, z } = latticeToWorld(hex.col, hex.row);
    const y = towerHeights[index] ?? 0;
    point.set(x, y, z + PLATE_Z_OFFSET).project(camera);
    anchors.push({
      aspectId: entry.aspectId,
      leftPercent: clamp(((point.x + 1) / 2) * 100, 5, 95),
      topPercent: clamp(((1 - point.y) / 2) * 100, highest, lowest),
    });
  }
  return anchors;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
