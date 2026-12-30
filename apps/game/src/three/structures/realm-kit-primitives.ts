import { RealmLevels } from "@bibliothecadao/types";
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Quaternion,
  Shape,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { flatCopyOf, weldVertices } from "./procgen-geometry";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { attribute, varying } from "three/tsl";
import type { FlagAnchor } from "./flag-anchors";
import { createProcgenMasonryMaterial } from "./procgen-masonry-material";

export interface KitPart {
  readonly geometry: BufferGeometry;
  readonly color: string;
}

export interface KitParts {
  readonly masonry: KitPart[];
  readonly glow: KitPart[];
  readonly anchors: FlagAnchor[];
}

export interface WallSegment {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
}

export interface RealmKitParts extends KitParts {
  readonly smokeAnchors: Array<readonly [number, number, number]>;
}

export interface RealmPerimeter {
  readonly side: WallSegment;
  readonly corner: readonly [number, number];
  readonly gateZ: number;
}

export interface KitGeometry {
  readonly masonry: BufferGeometry;
  readonly glow: BufferGeometry | null;
  readonly anchors?: FlagAnchor[];
}

export interface RealmKitGeometry extends KitGeometry {
  readonly anchors: FlagAnchor[];
  readonly smokeAnchors: Array<readonly [number, number, number]>;
}

export interface RealmKitSides {
  readonly keep: RealmKitParts;
  readonly wall: RealmKitParts;
}

export interface RealmKitBuild extends RealmKitSides {
  readonly whole: RealmKitParts;
}

export interface RealmKitBlueprint extends RealmKitBuild {
  readonly perimeter: RealmPerimeter;
  dress(geometry: RealmKitGeometry): GLTF;
}

export const REALM_KIT_LEVELS: readonly RealmLevels[] = Object.values(RealmLevels).filter(
  (level): level is RealmLevels => typeof level === "number",
);

export function extrudedGable(width: number, height: number, depth: number): BufferGeometry {
  const half = width / 2;
  const shape = new Shape();
  shape.moveTo(-half, 0);
  shape.lineTo(half, 0);
  shape.lineTo(0, height);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 }).translate(0, 0, -depth / 2);
}

export function cutStoneBlock(width: number, height: number, depth: number): BufferGeometry {
  const bevel = Math.min(width, height, depth) * 0.12;
  const x = width / 2 - bevel;
  const y = height / 2 - bevel;
  const outline = new Shape();
  outline.moveTo(-x, -y);
  outline.lineTo(x, -y);
  outline.lineTo(x, y);
  outline.lineTo(-x, y);
  outline.closePath();
  return new ExtrudeGeometry(outline, {
    depth: depth - 2 * bevel,
    steps: 1,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: 1,
  }).translate(0, 0, -depth / 2 + bevel);
}

export function beamBetween(start: Vector3, end: Vector3, width: number): BufferGeometry {
  const direction = end.clone().sub(start);
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize());
  const center = start.clone().add(end).multiplyScalar(0.5);
  return new BoxGeometry(width, direction.length(), width)
    .applyQuaternion(rotation)
    .translate(center.x, center.y, center.z);
}

export function piece(geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0, yaw = 0): KitPart {
  geometry.rotateY(yaw).translate(x, y, z);
  return { geometry, color };
}

const EDGE_WEAR = 0.12;

function indexedPart(geometry: BufferGeometry) {
  const source = geometry.index && !geometry.hasAttribute("normal") ? flatCopyOf(geometry) : geometry;
  const part = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) part.setAttribute(name, attribute);
  if (!part.hasAttribute("normal")) part.computeVertexNormals();
  const count = part.getAttribute("position").count;
  part.setIndex(source.index ?? Array.from({ length: count }, (_, vertex) => vertex));
  return part;
}

export function combineParts(parts: KitPart[]): BufferGeometry {
  const geometries = parts.map(({ geometry, color }, partIndex) => {
    const part = indexedPart(geometry);
    const positions = part.getAttribute("position");
    if (!part.getAttribute("uv")) {
      part.setAttribute("uv", new Float32BufferAttribute(new Float32Array(positions.count * 2), 2));
    }
    const tint = new Color(color);
    tint.offsetHSL(0, 0, Math.sin(partIndex * 17.13) * 0.02);
    const normal = part.getAttribute("normal");
    const edges = part.getAttribute("wear");
    const faceTint = new Color();
    const colors = new Float32Array(positions.count * 3);
    for (let vertex = 0; vertex < positions.count; vertex++) {
      const wear = Math.max(0, normal.getY(vertex)) * 0.04 + (edges ? edges.getX(vertex) * EDGE_WEAR : 0);
      faceTint
        .copy(tint)
        .offsetHSL(0, 0, wear)
        .toArray(colors, vertex * 3);
    }
    part.setAttribute("color", new Float32BufferAttribute(colors, 3));
    if (edges) part.deleteAttribute("wear");
    return part;
  });
  const merged = mergeGeometries(geometries)!;
  for (const geometry of geometries) geometry.dispose();
  const indexed = weldVertices(merged, 1e-6);
  merged.dispose();
  indexed.computeBoundingBox();
  indexed.computeBoundingSphere();
  return indexed;
}

function combineRealmKit(parts: RealmKitParts): RealmKitGeometry {
  return {
    masonry: combineParts(parts.masonry),
    glow: parts.glow.length > 0 ? combineParts(parts.glow) : null,
    anchors: parts.anchors,
    smokeAnchors: parts.smokeAnchors,
  };
}

class SideList<T> extends Array<T> {
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  public constructor(private readonly whole: T[]) {
    super();
  }

  public override push(...items: T[]): number {
    this.whole.push(...items);
    return super.push(...items);
  }
}

function sideOf(whole: RealmKitParts): RealmKitParts {
  return {
    masonry: new SideList(whole.masonry),
    glow: new SideList(whole.glow),
    anchors: new SideList(whole.anchors),
    smokeAnchors: new SideList(whole.smokeAnchors),
  };
}

export function emptyRealmKit(): RealmKitBuild {
  const whole: RealmKitParts = { masonry: [], glow: [], anchors: [], smokeAnchors: [] };
  return { whole, keep: sideOf(whole), wall: sideOf(whole) };
}

export function assembleRealmKit(blueprint: RealmKitBlueprint, parts: RealmKitParts = blueprint.whole): GLTF {
  return blueprint.dress(combineRealmKit(parts));
}

const KIT_GLOW_KEY = "eternum-kit-glow-v1";
const KIT_GLOW_INTENSITY = 1.35;

class KitGlowNodeMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super();
    this.name = "Kit glow";
    this.roughness = 0.28;
    this.metalness = 0.1;
    this.flatShading = false;
    const glow = varying(attribute("color", "vec3"), "vKitGlow");
    this.colorNode = glow;
    this.emissiveNode = glow.mul(KIT_GLOW_INTENSITY);
  }

  override customProgramCacheKey(): string {
    return KIT_GLOW_KEY;
  }
}

export function assembleKitGltf(
  name: string,
  parts: { readonly masonry: KitPart[]; readonly glow: KitPart[]; readonly anchors?: FlagAnchor[] },
  rotateY = 0,
): GLTF {
  const glow = parts.glow.length > 0 ? combineParts(parts.glow) : null;
  return dressKitGltf(name, { masonry: combineParts(parts.masonry), glow, anchors: parts.anchors }, rotateY);
}

export function dressKitGltf(
  name: string,
  geometry: KitGeometry,
  rotateY = 0,
  masonry = createProcgenMasonryMaterial(),
): GLTF {
  const scene = new Group();
  scene.name = name;
  if (rotateY !== 0) geometry.masonry.rotateY(rotateY);
  const masonryMesh = new Mesh(geometry.masonry, masonry);
  masonryMesh.name = `${name}:masonry`;
  scene.add(masonryMesh);
  if (geometry.glow) {
    if (rotateY !== 0) geometry.glow.rotateY(rotateY);
    const glowMesh = new Mesh(geometry.glow, new KitGlowNodeMaterial());
    glowMesh.name = `${name}:glow`;
    scene.add(glowMesh);
  }
  if (geometry.anchors) scene.userData.flagAnchors = geometry.anchors;
  return asProceduralGltf(scene);
}

export function asProceduralGltf(scene: Group): GLTF {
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
