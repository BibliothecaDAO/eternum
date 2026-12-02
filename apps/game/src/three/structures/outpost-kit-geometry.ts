import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Quaternion,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weldVertices } from "./procgen-geometry";

export interface SolidKitPart {
  readonly geometry: BufferGeometry;
  readonly color: string;
  readonly smooth?: boolean;
}

export interface CombineBodyOptions {
  readonly tintVariance?: number;
  readonly topWear?: number;
  readonly noTintColors?: ReadonlySet<string>;
  readonly noWearColors?: ReadonlySet<string>;
}

export interface ProceduralKitRegistry<K extends string> {
  readonly paths: Readonly<Record<K, string>>;
  parse(path: string): K | null;
  isPath(path: string): boolean;
  resolve(path: string): GLTF | null;
}

export function createProceduralKitRegistry<K extends string>(
  prefix: string,
  kinds: readonly K[],
  build: (kind: K) => GLTF,
): ProceduralKitRegistry<K> {
  const known = new Set<string>(kinds);
  const paths = Object.fromEntries(kinds.map((kind) => [kind, `${prefix}${kind}`])) as Record<K, string>;
  const parse = (path: string): K | null => {
    if (!path.startsWith(prefix)) return null;
    const kind = path.slice(prefix.length);
    return known.has(kind) ? (kind as K) : null;
  };
  return {
    paths,
    parse,
    isPath: (path: string) => parse(path) !== null,
    resolve: (path: string) => {
      const kind = parse(path);
      return kind ? build(kind) : null;
    },
  };
}

export function wrapProceduralGltf(scene: Group): GLTF {
  return {
    animations: [],
    scene,
    scenes: [scene],
    cameras: [],
    asset: {},
    parser: {} as GLTF["parser"],
    userData: {},
  };
}

function minGeometryY(geometry: BufferGeometry): number {
  geometry.computeBoundingBox();
  return geometry.boundingBox ? geometry.boundingBox.min.y : 0;
}

export function groundGeometriesToZero(geometries: readonly (BufferGeometry | null | undefined)[]): number {
  let minY = Infinity;
  for (const geometry of geometries) {
    if (!geometry) continue;
    minY = Math.min(minY, minGeometryY(geometry));
  }
  if (!Number.isFinite(minY) || minY === 0) return 0;
  for (const geometry of geometries) {
    geometry?.translate(0, -minY, 0);
  }
  return -minY;
}

export function preparePartGeometry(geometry: BufferGeometry, smooth: boolean): BufferGeometry {
  const prepared = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (!smooth || !prepared.getAttribute("normal")) prepared.computeVertexNormals();
  prepared.deleteAttribute("uv");
  return prepared;
}

export function mergeAndIndexGeometries(
  prepared: readonly BufferGeometry[],
  sources: readonly BufferGeometry[] = [],
): BufferGeometry {
  const merged = mergeGeometries([...prepared]);
  for (const geometry of prepared) geometry.dispose();
  for (const geometry of sources) geometry.dispose();
  if (!merged) throw new Error("Failed to merge procedural kit geometries");
  const indexed = weldVertices(merged, 1e-6);
  merged.dispose();
  return indexed;
}

export function combineBodyParts(parts: readonly SolidKitPart[], options: CombineBodyOptions = {}): BufferGeometry {
  const { tintVariance = 0.022, topWear = 0.024, noTintColors, noWearColors } = options;
  const geometries = parts.map(({ geometry, color, smooth = false }, index) => {
    const prepared = preparePartGeometry(geometry, smooth);
    const tint = new Color(color);
    if (!noTintColors?.has(color)) {
      tint.offsetHSL(0, 0, Math.sin(index * 19.37) * tintVariance);
    }
    const normal = prepared.getAttribute("normal");
    const faceTint = new Color();
    const colors = new Float32Array(normal.count * 3);
    const skipWear = Boolean(noWearColors?.has(color));
    for (let vertex = 0; vertex < normal.count; vertex++) {
      const wear = skipWear ? 0 : Math.max(0, normal.getY(vertex)) * topWear;
      faceTint
        .copy(tint)
        .offsetHSL(0, 0, wear)
        .toArray(colors, vertex * 3);
    }
    prepared.setAttribute("color", new Float32BufferAttribute(colors, 3));
    return prepared;
  });
  return mergeAndIndexGeometries(
    geometries,
    parts.map((part) => part.geometry),
  );
}

export function addBox(
  target: SolidKitPart[],
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  color: string,
  yaw = 0,
): void {
  const geometry = new BoxGeometry(width, height, depth);
  if (yaw !== 0) geometry.rotateY(yaw);
  geometry.translate(x, y, z);
  target.push({ geometry, color });
}

export function addCylinder(
  target: SolidKitPart[],
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  color: string,
  smooth = false,
  yaw = 0,
  openEnded = false,
): void {
  const geometry = new CylinderGeometry(radiusTop, radiusBottom, height, segments, 1, openEnded);
  if (yaw !== 0) geometry.rotateY(yaw);
  geometry.translate(x, y, z);
  target.push({ geometry, color, smooth });
}

export function addTimber(
  target: SolidKitPart[],
  start: readonly [number, number, number],
  end: readonly [number, number, number],
  radius: number,
  color: string,
  segments = 6,
  openEnded = false,
): void {
  const a = new Vector3(start[0], start[1], start[2]);
  const b = new Vector3(end[0], end[1], end[2]);
  const delta = b.clone().sub(a);
  const length = delta.length();
  if (length < 1e-4) return;
  const geometry = new CylinderGeometry(radius, radius, length, segments, 1, openEnded);
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
  geometry.applyQuaternion(rotation);
  geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  target.push({ geometry, color });
}

export function buildQuadGrid(
  rows: number,
  cols: number,
  sample: (row: number, col: number) => readonly [number, number, number],
  flip = false,
): BufferGeometry {
  const positions: number[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const [x, y, z] = sample(row, col);
      positions.push(x, y, z);
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (flip) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildTriangleGeometry(points: readonly (readonly [number, number, number])[]): BufferGeometry {
  const positions = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i++) {
    positions[i * 3] = points[i][0];
    positions[i * 3 + 1] = points[i][1];
    positions[i * 3 + 2] = points[i][2];
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}
