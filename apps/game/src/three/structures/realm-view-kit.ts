import { Box3, type BufferGeometry, Matrix4, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { BUILDINGS_CENTER } from "@bibliothecadao/types";
import { HEX_SIZE } from "../constants/scene-constants";
import { localHexPosition } from "../scenes/hexception-layout";
import { getLocalHexDisk } from "../scenes/hexception-terrain";
import { HEX_HORIZONTAL_SPACING } from "../utils/hex-lattice";
import { realmKitBlueprint } from "./realm-kit";
import type { FlagAnchor } from "./flag-anchors";
import {
  assembleRealmKit,
  combineParts,
  type KitPart,
  type RealmKitBlueprint,
  type RealmKitGeometry,
  type RealmKitParts,
} from "./realm-kit-primitives";

const REALM_CASTLE_PREFIX = "procedural:realm-castle:";
const REALM_WALL_PREFIX = "procedural:realm-wall:";
const KEEP_RADIUS = 0.6;
const SIDE_REACH = 0.12;
const SIDE_TRIM = 0.12;
const CORNER_REACH = 0.14;
const GATE_REACH = 0.36;
const GATE_TUCK = 0.03;
const GROUND_TOUCH = 0.02;
const GATE_LINE_DEPTH = 0.06;

interface Planar {
  readonly x: number;
  readonly z: number;
}

interface Frame {
  readonly origin: Planar;
  readonly outward: Planar;
  readonly stretch: number;
}

interface WallModules {
  readonly side: RealmKitParts;
  readonly sideLength: number;
  readonly corner: RealmKitParts;
  readonly gate: RealmKitParts;
  readonly gateWidth: number;
}

interface ModuleGeometry {
  readonly masonry: BufferGeometry | null;
  readonly glow: BufferGeometry | null;
  readonly anchors: readonly FlagAnchor[];
}

interface Placement {
  readonly module: ModuleGeometry;
  readonly frame: Frame;
}

interface GateJoint {
  readonly opening: Planar;
  readonly house: Planar;
  readonly ends: readonly Planar[];
}

interface BoardEdge {
  readonly from: Planar;
  readonly to: Planar;
  readonly outward: Planar;
}

export function realmCastleKitPath(realmPath: string): string {
  return `${REALM_CASTLE_PREFIX}${realmPath}`;
}

export function realmWallKitPath(realmPath: string, radius: number): string {
  return `${REALM_WALL_PREFIX}${radius}:${realmPath}`;
}

export function realmViewSource(path: string): string | null {
  if (path.startsWith(REALM_CASTLE_PREFIX)) return path.slice(REALM_CASTLE_PREFIX.length);
  if (!path.startsWith(REALM_WALL_PREFIX)) return null;
  return path.slice(REALM_WALL_PREFIX.length).split(":").slice(1).join(":");
}

export function isRealmViewKitPath(path: string): boolean {
  return path.startsWith(REALM_CASTLE_PREFIX) || path.startsWith(REALM_WALL_PREFIX);
}

export function resolveRealmViewKit(path: string): GLTF | null {
  if (path.startsWith(REALM_CASTLE_PREFIX)) {
    const blueprint = realmKitBlueprint(path.slice(REALM_CASTLE_PREFIX.length));
    return blueprint ? assembleRealmKit(blueprint, keepOf(blueprint.parts)) : null;
  }
  if (!path.startsWith(REALM_WALL_PREFIX)) return null;
  const [radiusText, ...rest] = path.slice(REALM_WALL_PREFIX.length).split(":");
  const radius = Number(radiusText);
  const blueprint = realmKitBlueprint(rest.join(":"));
  if (!blueprint || !Number.isInteger(radius) || radius < 1) return null;
  return blueprint.dress(fortificationOf(blueprint, radius));
}

function keepOf(parts: RealmKitParts): RealmKitParts {
  const inside = (x: number, z: number) => Math.hypot(x, z) < KEEP_RADIUS;
  return {
    masonry: parts.masonry.filter((part) => inside(...centreOf(part))),
    glow: parts.glow.filter((part) => inside(...centreOf(part))),
    anchors: parts.anchors.filter(({ top }) => inside(top[0], top[2])),
    smokeAnchors: parts.smokeAnchors.filter(([x, , z]) => inside(x, z)),
  };
}

function fortificationOf(blueprint: RealmKitBlueprint, radius: number): RealmKitGeometry {
  const modules = wallModulesOf(blueprint);
  const side = moduleGeometryOf(modules.side);
  const corner = moduleGeometryOf(modules.corner);
  const placements: Placement[] = [];
  const edges = boardOutline(radius);
  const gate = gateVertexOf(edges);
  const corners = convexVertices(edges, radius);
  const trim = SIDE_TRIM * modules.sideLength;
  const tucked = (modules.gateWidth / 2 - GATE_TUCK) / Math.cos(Math.PI / 6) - trim;
  const runEnd = (end: Planar, other: Planar) =>
    sameVertex(end, gate)
      ? toward(end, other, tucked)
      : corners.some((corner) => sameVertex(corner.at, end))
        ? end
        : toward(end, other, -trim);
  for (const edge of edges) {
    const from = runEnd(edge.from, edge.to);
    const to = runEnd(edge.to, edge.from);
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const count = Math.max(1, Math.round(length / modules.sideLength));
    for (let step = 0; step < count; step += 1) {
      const t = (step + 0.5) / count;
      const origin = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
      placements.push({
        module: side,
        frame: { origin, outward: edge.outward, stretch: length / count / modules.sideLength },
      });
    }
  }
  for (const vertex of corners) {
    if (!sameVertex(vertex.at, gate))
      placements.push({ module: corner, frame: { origin: vertex.at, outward: vertex.outward, stretch: 1 } });
  }
  placements.push({
    module: moduleGeometryOf(modules.gate),
    frame: { origin: gateJointOf(edges, modules.gateWidth).house, outward: { x: 0, z: 1 }, stretch: 1 },
  });
  return placedGeometryOf(placements);
}

function moduleGeometryOf(module: RealmKitParts): ModuleGeometry {
  return {
    masonry: module.masonry.length > 0 ? combineParts(module.masonry) : null,
    glow: module.glow.length > 0 ? combineParts(module.glow) : null,
    anchors: module.anchors,
  };
}

function placedGeometryOf(placements: readonly Placement[]): RealmKitGeometry {
  const placed = (geometry: BufferGeometry | null, frame: Frame) =>
    geometry ? [geometry.clone().applyMatrix4(frameMatrix(frame))] : [];
  return {
    masonry: mergedOf(placements.flatMap(({ module, frame }) => placed(module.masonry, frame)))!,
    glow: mergedOf(placements.flatMap(({ module, frame }) => placed(module.glow, frame))),
    anchors: placements.flatMap(({ module, frame }) =>
      module.anchors.map((anchor) => anchorIn(anchor, frameMatrix(frame), headingOf(frame))),
    ),
    smokeAnchors: [],
  };
}

function mergedOf(geometries: BufferGeometry[]): BufferGeometry | null {
  if (geometries.length === 0) return null;
  const merged = mergeGeometries(geometries)!;
  for (const geometry of geometries) geometry.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export function realmGateJoint(path: string, radius: number): GateJoint | null {
  const blueprint = realmKitBlueprint(path);
  return blueprint ? gateJointOf(boardOutline(radius), wallModulesOf(blueprint).gateWidth) : null;
}

function gateJointOf(edges: readonly BoardEdge[], gateWidth: number): GateJoint {
  const gate = gateVertexOf(edges);
  const clearance = gateWidth / 2 / Math.cos(Math.PI / 6);
  const ends = edges.flatMap((edge) =>
    sameVertex(edge.from, gate)
      ? [toward(edge.from, edge.to, clearance)]
      : sameVertex(edge.to, gate)
        ? [toward(edge.to, edge.from, clearance)]
        : [],
  );
  const house = { x: gate.x, z: ends.reduce((sum, end) => sum + end.z, 0) / Math.max(1, ends.length) };
  return { opening: gate, house, ends };
}

function wallModulesOf(blueprint: RealmKitBlueprint): WallModules {
  const { parts, perimeter } = blueprint;
  const ring = (list: readonly KitPart[]) => list.filter((part) => Math.hypot(...centreOf(part)) >= KEEP_RADIUS);
  const from = { x: perimeter.side.from[0], z: perimeter.side.from[1] };
  const to = { x: perimeter.side.to[0], z: perimeter.side.to[1] };
  const sideMiddle = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
  const corner = { x: perimeter.corner[0], z: perimeter.corner[1] };
  const gate = { x: 0, z: perimeter.gateZ };
  const along = (x: number, z: number) => {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const t = ((x - from.x) * dx + (z - from.z) * dz) / (dx * dx + dz * dz);
    const distance = Math.abs((x - from.x) * dz - (z - from.z) * dx) / Math.hypot(dx, dz);
    return t > SIDE_TRIM && t < 1 - SIDE_TRIM && distance < SIDE_REACH;
  };
  const near = (point: Planar, reach: number) => (x: number, z: number) => Math.hypot(x - point.x, z - point.z) < reach;
  const atGate = (x: number, z: number) => z > perimeter.gateZ - 0.17 && Math.abs(x) < GATE_REACH;
  const module = (keep: (x: number, z: number) => boolean, frame: Frame): RealmKitParts => ({
    masonry: ring(parts.masonry)
      .filter((part) => keep(...centreOf(part)))
      .map((part) => intoFrame(part, frame)),
    glow: ring(parts.glow)
      .filter((part) => keep(...centreOf(part)))
      .map((part) => intoFrame(part, frame)),
    anchors: parts.anchors
      .filter(({ top }) => Math.hypot(top[0], top[2]) >= KEEP_RADIUS && keep(top[0], top[2]))
      .map((anchor) => anchorIn(anchor, frameMatrix(frame).invert(), -headingOf(frame))),
    smokeAnchors: [],
  });
  const gateModule = module(atGate, { origin: gate, outward: { x: 0, z: 1 }, stretch: 1 });
  return {
    side: module(along, { origin: sideMiddle, outward: unit(sideMiddle), stretch: 1 }),
    sideLength: Math.hypot(to.x - from.x, to.z - from.z),
    corner: module(near(corner, CORNER_REACH), { origin: corner, outward: unit(corner), stretch: 1 }),
    gate: gateModule,
    gateWidth: Math.max(0.3, footprintWidthOf(gateModule)),
  };
}

export function realmGateOffset(radius: number): Planar {
  return gateVertexOf(boardOutline(radius));
}

function boardOutline(radius: number): BoardEdge[] {
  const plots = plotCentres(radius);
  const hasPlotAt = (x: number, z: number) => plots.some((plot) => Math.hypot(plot.x - x, plot.z - z) < 0.1);
  const edges: BoardEdge[] = [];
  for (const centre of plots) {
    for (let side = 0; side < 6; side += 1) {
      const facing = side * (Math.PI / 3);
      const outward = { x: Math.cos(facing), z: Math.sin(facing) };
      const across = HEX_HORIZONTAL_SPACING;
      if (hasPlotAt(centre.x + outward.x * across, centre.z + outward.z * across)) continue;
      const corner = (angle: number) => ({
        x: centre.x + Math.cos(angle) * HEX_SIZE,
        z: centre.z + Math.sin(angle) * HEX_SIZE,
      });
      edges.push({ from: corner(facing - Math.PI / 6), to: corner(facing + Math.PI / 6), outward });
    }
  }
  return edges;
}

function plotCentres(radius: number): Planar[] {
  const origin = localHexPosition({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] });
  return getLocalHexDisk({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] }, radius).map((cell) => {
    const at = localHexPosition(cell);
    return { x: at.x - origin.x, z: at.z - origin.z };
  });
}

function gateVertexOf(edges: readonly BoardEdge[]): Planar {
  const vertices = edges.flatMap((edge) => [edge.from, edge.to]);
  return vertices.reduce((best, vertex) =>
    Math.abs(vertex.x) < Math.abs(best.x) - 1e-6 ||
    (Math.abs(Math.abs(vertex.x) - Math.abs(best.x)) < 1e-6 && vertex.z > best.z)
      ? vertex
      : best,
  );
}

function convexVertices(edges: readonly BoardEdge[], radius: number): Array<{ at: Planar; outward: Planar }> {
  const plots = plotCentres(radius);
  const seen = new Map<string, { at: Planar; normals: Planar[] }>();
  for (const edge of edges) {
    for (const at of [edge.from, edge.to]) {
      const key = `${at.x.toFixed(3)},${at.z.toFixed(3)}`;
      const entry = seen.get(key) ?? { at, normals: [] };
      entry.normals.push(edge.outward);
      seen.set(key, entry);
    }
  }
  const sharedBy = (at: Planar) => plots.filter((c) => Math.hypot(c.x - at.x, c.z - at.z) < HEX_SIZE + 1e-3).length;
  return [...seen.values()]
    .filter(({ at }) => sharedBy(at) === 1)
    .map(({ at, normals }) => ({
      at,
      outward: unit({ x: normals.reduce((sum, n) => sum + n.x, 0), z: normals.reduce((sum, n) => sum + n.z, 0) }),
    }));
}

function anchorIn(anchor: FlagAnchor, matrix: Matrix4, turn: number): FlagAnchor {
  const top = new Vector3(...anchor.top).applyMatrix4(matrix);
  return { top: [top.x, top.y, top.z], width: anchor.width, facing: anchor.facing + turn };
}

function headingOf({ outward }: Frame): number {
  return (Math.atan2(outward.x, outward.z) * 180) / Math.PI;
}

function intoFrame(part: KitPart, frame: Frame): KitPart {
  return transformed(part, frameMatrix(frame).invert());
}

function transformed(part: KitPart, matrix: Matrix4): KitPart {
  return { geometry: part.geometry.clone().applyMatrix4(matrix), color: part.color };
}

function frameMatrix({ origin, outward, stretch }: Frame): Matrix4 {
  const across = new Vector3(outward.z, 0, -outward.x).multiplyScalar(stretch);
  return new Matrix4()
    .makeBasis(across, new Vector3(0, 1, 0), new Vector3(outward.x, 0, outward.z))
    .setPosition(origin.x, 0, origin.z);
}

function centreOf(part: KitPart): [number, number] {
  part.geometry.computeBoundingBox();
  const centre = part.geometry.boundingBox!.getCenter(new Vector3());
  return [centre.x, centre.z];
}

function footprintWidthOf(module: RealmKitParts): number {
  const bounds = new Box3();
  for (const part of module.masonry) {
    part.geometry.computeBoundingBox();
    const box = part.geometry.boundingBox!;
    if (box.min.y < GROUND_TOUCH && Math.abs(centreOf(part)[1]) < GATE_LINE_DEPTH) bounds.union(box);
  }
  return bounds.isEmpty() ? 0 : bounds.max.x - bounds.min.x;
}

function unit({ x, z }: Planar): Planar {
  const length = Math.hypot(x, z) || 1;
  return { x: x / length, z: z / length };
}

function toward(from: Planar, to: Planar, distance: number): Planar {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const t = Math.min(1, distance / length);
  return { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
}

function sameVertex(a: Planar, b: Planar): boolean {
  return Math.abs(a.x - b.x) < 1e-3 && Math.abs(a.z - b.z) < 1e-3;
}
