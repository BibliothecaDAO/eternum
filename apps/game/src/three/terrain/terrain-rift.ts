import { StructureType } from "@bibliothecadao/types/terrain";
import { RIFT_MINE_KIND } from "@bibliothecadao/types";

import { hexCellKey } from "./hex-cell-key";
import type { TerrainSettlementAnchor } from "./terrain-types";

export interface RiftGround {
  offset: number;
  depth: number;
  glow: number;
  along: number;
}

export interface RiftStation {
  x: number;
  z: number;
  halfWidth: number;
}

export const RIFT_SUBDIVISIONS = 24;
export const RIFT_DEPTH = 0.36;

const ANGLE = -0.52;
const DIR_X = Math.cos(ANGLE);
const DIR_Z = Math.sin(ANGLE);
const PERP_X = -DIR_Z;
const PERP_Z = DIR_X;
const APOTHEM = Math.sqrt(3) / 2;
const SPAN = 0.86;
const HALF_WIDTH = 0.22;
const LIP_HEIGHT = 0.035;
const LIP_REACH = 0.12;
const FAULT_STEP = 0.03;
const FAULT_REACH = 0.4;
const GLOW_REACH = 1.3;
const GLOW_TIP = 1.4;
export const RIFT_GLOW_RADIUS = 2.1;
const FLOOR_SHARE = 0.3;
const BORDER_FADE = { inner: 0.8, outer: 0.97 };
const NO_RIFT: RiftGround = { offset: 0, depth: 0, glow: 0, along: 0 };
const BRANCH_DEPTH = 0.12;
const BRANCH_HALF_WIDTH = 0.045;
const BRANCHES = [
  { t: -0.5, turn: 0.95, length: 0.34 },
  { t: -0.1, turn: -1.05, length: 0.4 },
  { t: 0.3, turn: 0.9, length: 0.36 },
  { t: 0.58, turn: -0.85, length: 0.28 },
].map(({ t, turn, length }) => {
  const start = riftStation(t);
  const angle = ANGLE + turn;
  return { x: start.x, z: start.z, dirX: Math.cos(angle), dirZ: Math.sin(angle), length, t };
});

export function carvesRift({
  structureType,
  mineKind,
}: Pick<TerrainSettlementAnchor, "structureType" | "mineKind">): boolean {
  return structureType === StructureType.Rift || (structureType === StructureType.Mine && mineKind === RIFT_MINE_KIND);
}

export function riftCells(anchors: readonly TerrainSettlementAnchor[]): Map<number, TerrainSettlementAnchor> {
  return new Map(anchors.filter(carvesRift).map((anchor) => [hexCellKey(anchor.col, anchor.row), anchor]));
}

export function riftStation(t: number): RiftStation {
  const taper = 1 - t * t * 0.6;
  const wobble = (Math.sin(t * 4.1 + 0.4) * 0.05 + Math.sin(t * 9.3 - 1.2) * 0.018) * taper;
  const along = t * SPAN;
  const jag = Math.sin(t * 13.7 + 0.8) * 0.18 + Math.sin(t * 23.1 - 0.3) * 0.1;
  const width = Math.pow(Math.max(0, 1 - t * t), 0.85) * (1 + jag);
  return {
    x: DIR_X * along + PERP_X * wobble,
    z: DIR_Z * along + PERP_Z * wobble,
    halfWidth: HALF_WIDTH * width,
  };
}

export function riftPoint(station: RiftStation, across: number): { x: number; z: number } {
  return { x: station.x + PERP_X * across, z: station.z + PERP_Z * across };
}

export function sampleRiftGround(x: number, z: number): RiftGround {
  const t = (x * DIR_X + z * DIR_Z) / SPAN;
  if (Math.abs(t) >= GLOW_TIP) return NO_RIFT;
  const border = borderFade(x, z);
  const station = riftStation(Math.max(-1, Math.min(1, t)));
  const across = (x - station.x) * PERP_X + (z - station.z) * PERP_Z;
  const reach = Math.abs(t) > 1 ? 0 : 1;
  const inside = station.halfWidth > 1e-4 ? Math.abs(across) / station.halfWidth : Infinity;
  const outside = Math.max(0, Math.abs(across) - station.halfWidth);
  const strength = Math.pow(Math.max(0, 1 - t * t), 0.5) * border;
  const depth = reach * smoothstep(1, FLOOR_SHARE, inside) * Math.min(1, strength * 1.6);
  const lip = LIP_HEIGHT * Math.pow(Math.max(0, 1 - outside / LIP_REACH), 2) * strength;
  const fault = Math.sign(across) * FAULT_STEP * Math.max(0, 1 - outside / FAULT_REACH) * strength;
  const glow = Math.max(0, 1 - outside / GLOW_REACH) * Math.pow(Math.max(0, 1 - (t / GLOW_TIP) ** 2), 0.7);
  const branch = branchCarve(x, z) * border;
  const branchDepth = Math.max(0, branch - depth * 3);
  return {
    offset: -RIFT_DEPTH * depth + (inside < 1 ? 0 : lip + fault) - BRANCH_DEPTH * branchDepth,
    depth: Math.max(depth, branchDepth * (BRANCH_DEPTH / RIFT_DEPTH) * 2.2),
    glow: Math.max(glow, branch * 0.8),
    along: Math.max(-1, Math.min(1, t)),
  };
}

function branchCarve(x: number, z: number): number {
  let deepest = 0;
  for (const branch of BRANCHES) {
    const along = (x - branch.x) * branch.dirX + (z - branch.z) * branch.dirZ;
    if (along < 0 || along > branch.length) continue;
    const across = Math.abs((x - branch.x) * -branch.dirZ + (z - branch.z) * branch.dirX);
    const reach = along / branch.length;
    const halfWidth = BRANCH_HALF_WIDTH * Math.pow(1 - reach, 0.7);
    if (across >= halfWidth) continue;
    deepest = Math.max(deepest, smoothstep(1, 0.3, across / halfWidth) * (1 - reach * 0.6));
  }
  return deepest;
}

function borderFade(x: number, z: number): number {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const reach = Math.max(ax, ax * 0.5 + az * APOTHEM) / APOTHEM;
  return smoothstep(BORDER_FADE.outer, BORDER_FADE.inner, reach);
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
