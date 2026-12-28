import { LOCAL_VIEW_REACH } from "@bibliothecadao/eternum/expeditions";
import { StructureType, getNeighborHexes } from "@bibliothecadao/types";
import type { TerrainCellInput, TerrainPageRequest } from "@/three/terrain/terrain-types";
import { resolveSettlementLandCell } from "@/three/terrain/terrain-settlement-ground";
import { PRODUCTION_TERRAIN_PROP_DENSITY_MULTIPLIER } from "@/three/terrain/terrain-props";
import { TERRAIN_HEX_HORIZONTAL_SPACING, terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import { VILLAGE_GATE_ROAD, villageLanes, type WalkableVillage } from "@/three/terrain/village-lanes";
import { realmGateOffset } from "@/three/structures/realm-view-kit";
import { worldOrigin } from "@/three/world-origin";

export const LOCAL_REGION_RADIUS = 4;

const LOCAL_PROP_DENSITY_MULTIPLIER = PRODUCTION_TERRAIN_PROP_DENSITY_MULTIPLIER / (2 * LOCAL_REGION_RADIUS + 1);

const axialColumn = (hex: { col: number; row: number }) => hex.col - Math.floor((hex.row + 1) / 2);

/**
 * The map hex a local-view hex shows: the one standing to the realm's map site as the local hex stands to the view's
 * centre. A Frontier realm's local centre is a fixed reference off the map while its site moves each day, so a local
 * hex's own coordinates name no tile; elsewhere the two centres are the same hex and this is the identity.
 */
export function resolveLocalHexOnMap(
  localCenter: { col: number; row: number },
  localHex: { col: number; row: number },
  mapSite: { col: number; row: number },
): { col: number; row: number } {
  const row = mapSite.row + (localHex.row - localCenter.row);
  const q = axialColumn(mapSite) + (axialColumn(localHex) - axialColumn(localCenter));
  return { col: q + Math.floor((row + 1) / 2), row };
}

/** Tile the local view with the selected world hex and two complete neighboring rings. */
export function getLocalTerrainRegions(worldCenter: { col: number; row: number }, regionRadius: number) {
  const originQ = axialColumn(worldCenter);
  return getLocalHexDisk(worldCenter, LOCAL_VIEW_REACH).map((targetHex) => {
    const q = axialColumn(targetHex) - originQ;
    const r = targetHex.row - worldCenter.row;
    // Axial basis vectors pack radius-N disks without gaps or overlapping cells.
    const localQ = q * (2 * regionRadius + 1) + r * (regionRadius + 1);
    const localRow = -q * (regionRadius + 1) + r * regionRadius;
    return {
      center: [localQ + Math.floor((localRow + 1) / 2), localRow],
      isMainHex: q === 0 && r === 0,
      targetHex,
    };
  });
}

export function getLocalHexDisk(center: { col: number; row: number }, radius: number) {
  const cells = new Map([[`${center.col}:${center.row}`, { ...center, isBorder: false }]]);
  let frontier = [center];
  for (let ring = 1; ring <= radius; ring++) {
    const next: typeof frontier = [];
    for (const cell of frontier) {
      for (const neighbor of getNeighborHexes(cell.col, cell.row)) {
        const key = `${neighbor.col}:${neighbor.row}`;
        if (cells.has(key)) continue;
        const coordinate = { col: neighbor.col, row: neighbor.row };
        cells.set(key, { ...coordinate, isBorder: ring === radius });
        next.push(coordinate);
      }
    }
    frontier = next;
  }
  return [...cells.values()];
}

interface HexCell {
  col: number;
  row: number;
}

interface Planar {
  x: number;
  z: number;
}

export interface RealmVillageInput {
  castle: HexCell;
  boardRadius: number;
  built: readonly (HexCell & { facing: number })[];
  paved: readonly HexCell[];
  wild: readonly HexCell[];
  paving: number;
}

/**
 * Local buildable cells share one ground and settlement treatment in the game and lab. The terrain draws world hexes
 * around the floating origin, so the local disk is handed over as the hexes that land on the local lattice; the origin
 * keeps an even row, so every cell lands exactly under its building.
 */
export function createHexceptionTerrainRequest(
  cells: Iterable<TerrainCellInput>,
  climate: TerrainPageRequest["climate"],
  pageKey: string,
  village?: RealmVillageInput,
): TerrainPageRequest {
  const origin = worldOrigin();
  const onMap = (hex: { col: number; row: number }) => ({ col: hex.col + origin.col, row: hex.row + origin.row });
  const ordered = [...cells]
    .map((cell) => resolveSettlementLandCell({ ...cell, col: cell.col + origin.col, row: cell.row + origin.row }))
    .sort((left, right) => left.row - right.row || left.col - right.col);
  const settled = settledCells(village, ordered, onMap);
  return {
    cells: ordered,
    climate,
    halo: [],
    mapCenter: 0,
    pageKey,
    propDensityMultiplier: LOCAL_PROP_DENSITY_MULTIPLIER,
    roadSegments: [],
    settlementAnchors: ordered
      .filter((cell) => (settled ? settled.has(`${cell.col}:${cell.row}`) : cell.occupied))
      .map(({ col, row }) => ({
        col,
        row,
        level: 1,
        structureId: `hexception:${col}:${row}`,
        structureType: StructureType.Village,
      })),
    strictBiomeParity: false,
    subdivisions: 1,
  };
}

function settledCells(
  village: RealmVillageInput | undefined,
  cells: readonly HexCell[],
  onMap: (hex: HexCell) => HexCell,
): Set<string> | null {
  if (!village) return null;
  const board = getLocalHexDisk(village.castle, village.boardRadius).map(onMap);
  const castle = onMap(village.castle);
  const centre = terrainHexToWorld(castle.col, castle.row);
  const gate = realmGateOffset(village.boardRadius);
  const outward = Math.hypot(gate.x, gate.z) || 1;
  const from = { x: centre.x + gate.x, z: centre.z + gate.z };
  const to = {
    x: from.x + (gate.x / outward) * VILLAGE_GATE_ROAD.length,
    z: from.z + (gate.z / outward) * VILLAGE_GATE_ROAD.length,
  };
  const onGateLane = cells.filter((cell) => {
    const at = terrainHexToWorld(cell.col, cell.row);
    return distanceToSegment(at, from, to) < TERRAIN_HEX_HORIZONTAL_SPACING;
  });
  return new Set([...board, ...onGateLane].map((cell) => `${cell.col}:${cell.row}`));
}

function distanceToSegment(point: Planar, from: Planar, to: Planar): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const share = Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.z - from.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(point.x - from.x - dx * share, point.z - from.z - dz * share);
}

export function createHexceptionVillage(village: RealmVillageInput): WalkableVillage {
  const origin = worldOrigin();
  const onMap = (hex: HexCell) => ({ col: hex.col + origin.col, row: hex.row + origin.row });
  const gate = realmGateOffset(village.boardRadius);
  return {
    centre: onMap(village.castle),
    gate,
    paving: village.paving,
    ...villageLanes({
      board: getLocalHexDisk(village.castle, village.boardRadius).map(onMap),
      castle: onMap(village.castle),
      built: village.built.map((plot) => ({ ...onMap(plot), facing: plot.facing })),
      paved: village.paved.map(onMap),
      wild: village.wild.map(onMap),
      gate,
    }),
  };
}
