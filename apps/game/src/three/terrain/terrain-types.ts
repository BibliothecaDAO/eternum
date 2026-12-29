import type { LayerBiome, LayerClimate } from "./layer-biomes";
import type { TerrainWorldCoordinate } from "./terrain-coordinates";
import type { EtherealSurface } from "./ethereal-depths";
import type { DeepZone } from "@bibliothecadao/eternum/game-client";
import type { BiomeType, HexPosition, StructureType } from "@bibliothecadao/types";
import type { TerrainPropArchetypeId } from "./terrain-prop-catalog";

export const PROCEDURAL_TERRAIN_STYLE_VERSION = 31;

export interface TerrainCellInput {
  surfacePresentation?: EtherealSurface;
  deepZone?: DeepZone;
  biome: BiomeType | null;
  col: number;
  occupied: boolean;
  previewBiome: BiomeType | null;
  row: number;
  underMist?: true;
}

export interface TerrainRoadAnchor {
  col: number;
  owner: string;
  row: number;
  structureId: string;
}

export interface TerrainRoadSegment {
  end: readonly [number, number];
  routeId: string;
  start: readonly [number, number];
}

export interface TerrainSettlementAnchor {
  col: number;
  level: number;
  mineKind?: number;
  row: number;
  structureId: string;
  structureType: StructureType;
}

export interface TerrainVillage {
  centre: HexPosition;
  gate: TerrainWorldCoordinate;
  paving: number;
  roads: readonly { from: TerrainWorldCoordinate; to: TerrainWorldCoordinate; width: number }[];
  yards: readonly TerrainWorldCoordinate[];
  fields: readonly TerrainWorldCoordinate[];
  ponds?: readonly TerrainWorldCoordinate[];
  pastures?: readonly TerrainWorldCoordinate[];
  rails?: readonly { a: TerrainWorldCoordinate; dx: number; dz: number }[];
}

export interface TerrainPageRequest {
  village?: HexPosition & { radius: number; gate: { x: number; z: number; halfWidth: number } };
  surfacePresentation?: "world" | "ethereal";
  cells: readonly TerrainCellInput[];
  climate: LayerClimate;
  halo: readonly TerrainCellInput[];
  mapCenter: number;
  pageKey: string;
  /** Ground only: the page is built with no props (see plainTerrainPageRequest). */
  plain?: true;
  propDensityMultiplier?: number;
  roadSegments: readonly TerrainRoadSegment[];
  settlementAnchors: readonly TerrainSettlementAnchor[];
  strictBiomeParity?: boolean;
  subdivisions?: number;
}

export interface TerrainSurfaceSample {
  biome: BiomeType | null;
  height: number;
  normal: readonly [number, number, number];
}

export interface TerrainGeometryBuffers {
  basaltWeights?: Float32Array;
  rift?: Float32Array;
  bounds: TerrainGeometryBounds;
  climate: Float32Array;
  tints: Float32Array;
  indices: Uint32Array;
  openSeaFrom: number;
  normals: Float32Array;
  positions: Float32Array;
  roughness: Float32Array;
}

/** Border strips carry only what their unlit material and the fog reveal read. */
export interface TerrainBorderBuffers {
  bounds: TerrainGeometryBounds;
  colors: Float32Array;
  indices: Uint32Array;
  normals: Float32Array;
  positions: Float32Array;
  uvs: Float32Array;
}

export interface TerrainGeometryBounds {
  boxMax: readonly [number, number, number];
  boxMin: readonly [number, number, number];
  sphereCenter: readonly [number, number, number];
  sphereRadius: number;
}

export function getTerrainGeometryBufferViews(
  buffers: TerrainGeometryBuffers,
): Array<Float32Array | Uint8Array | Uint32Array> {
  return [
    ...(buffers.basaltWeights ? [buffers.basaltWeights] : []),
    ...(buffers.rift ? [buffers.rift] : []),
    buffers.climate,
    buffers.tints,
    buffers.indices,
    buffers.normals,
    buffers.positions,
    buffers.roughness,
  ];
}

export function getTerrainBorderBufferViews(buffers: TerrainBorderBuffers): Array<Float32Array | Uint32Array> {
  return [buffers.colors, buffers.indices, buffers.normals, buffers.positions, buffers.uvs];
}

export interface TerrainPageDiagnostics {
  biomeMismatchCount: number;
  exploredSurfaceSamples: number;
  fogTerrainCells: number;
  geometryBytes: number;
  prepareMs: number;
  roadSegments: number;
  settlementSites: number;
  shroudInstances: number;
  triangles: number;
  vertices: number;
}

export type LayerPaint = HexPosition & { biome: LayerBiome };

export interface PreparedTerrainPage {
  layerPaint: readonly LayerPaint[];
  origin: HexPosition;
  /** Three floats per explored ethereal-layer tile: world X, world Z, depth (0 is Eternum’s original surface). */
  basaltInstances?: Float32Array | null;
  riftInstances?: Float32Array | null;
  borderBuffers?: TerrainBorderBuffers | null;
  buffers: TerrainGeometryBuffers;
  diagnostics: TerrainPageDiagnostics;
  fingerprint: string;
  request: TerrainPageRequest;
  shroudInstances: readonly TerrainShroudInstance[];
  propInstances: readonly TerrainPropInstance[];
}

export interface TerrainShroudInstance {
  col: number;
  frontier: boolean;
  frontierDirection: readonly [number, number];
  pageKey: string;
  row: number;
  seed: number;
  tint: readonly [number, number, number];
  coversLand?: true;
  worldX: number;
  worldY: number;
  worldZ: number;
}

export interface TerrainPropInstance {
  appearance: TerrainPropAppearance;
  archetype: TerrainPropArchetypeId;
  ownerCol: number;
  ownerRow: number;
  pageKey: string;
  scale: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  yaw: number;
}

export interface TerrainPropAppearance {
  glow: readonly [number, number, number];
  moss: number;
  snow: number;
  tint: readonly [number, number, number];
  windAmplitude: number;
}
