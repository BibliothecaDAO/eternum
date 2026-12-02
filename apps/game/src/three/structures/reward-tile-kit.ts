import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  OctahedronGeometry,
  Quaternion,
  Shape,
  TorusGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weldVertices } from "./procgen-geometry";
import { createProcgenMasonryMaterial } from "./procgen-masonry-material";
import { createEssenceRiftKit, createEssenceRiftTileKit } from "./rift-kit";

export const PROCEDURAL_RIFT_PATH = "procedural:reward-tile:rift";
export const PROCEDURAL_RIFT_TILE_PATH = "procedural:reward-tile:rift-tile";
export const PROCEDURAL_CHEST_PATH = "procedural:reward-tile:chest";

export const REWARD_CHEST_HEIGHT = 0.9;

interface ColoredPart {
  readonly geometry: BufferGeometry;
  readonly color: string;
}

const ENAMEL_MAIN = "#6b4b94";
const ENAMEL_DEEP = "#553878";
const ENAMEL_LID = "#7453a0";
const ENAMEL_CROWN = "#8260ae";
const GOLD_MAIN = "#e5b54b";
const GOLD_BRIGHT = "#f5d06e";
const BRONZE_DEEP = "#6c4b28";
const CYAN_BASE = "#3ed0e4";
const CYAN_MID = "#76eefb";
const CYAN_HIGHLIGHT = "#d6fdff";
const LID_SEAM_VIOLET = "#9454d6";

export function isProceduralRewardTilePath(path: string): boolean {
  return path === PROCEDURAL_RIFT_PATH || path === PROCEDURAL_RIFT_TILE_PATH || path === PROCEDURAL_CHEST_PATH;
}

export function resolveProceduralRewardTileKit(path: string): GLTF | null {
  if (path === PROCEDURAL_RIFT_PATH) return createEssenceRiftKit();
  if (path === PROCEDURAL_RIFT_TILE_PATH) return createEssenceRiftTileKit();
  if (path === PROCEDURAL_CHEST_PATH) return createArcaneChestKit();
  return null;
}

export function createArcaneChestKit(): GLTF {
  const chestParts: ColoredPart[] = [];

  buildCofferBaseAndWalls(chestParts);
  buildCofferDomedLid(chestParts);
  buildCofferTrimAndStraps(chestParts);
  buildCofferClaspAndGem(chestParts);
  buildCofferHandlesAndHinges(chestParts);

  const scene = new Group();
  scene.name = "procedural-arcane-chest";

  const chestBody = new Group();
  chestBody.name = "ChestBody";

  const chestMesh = new Mesh(combineColoredParts(chestParts), createProcgenMasonryMaterial());
  chestMesh.name = "arcane-chest:body";
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  chestBody.add(chestMesh);
  scene.add(chestBody);

  return wrapKitGltf(scene);
}

function buildCofferBaseAndWalls(parts: ColoredPart[]): void {
  const lowerFootprint = createOctagonPoints(0.98, 0.66, 0.11);
  const upperFootprint = createOctagonPoints(1.03, 0.7, 0.12);

  parts.push({
    geometry: createLoftedOctagon(lowerFootprint, 0.065, upperFootprint, 0.515),
    color: ENAMEL_MAIN,
  });

  const basePlinth = createOctagonPrism(0.96, 0.64, 0.1, 0.05, 0.085);
  parts.push({ geometry: basePlinth, color: ENAMEL_DEEP });

  for (const x of [-0.34, 0.34]) {
    for (const z of [-0.23, 0.23]) {
      const foot = new BoxGeometry(0.155, 0.072, 0.145);
      foot.translate(x, 0.036, z);
      parts.push({ geometry: foot, color: GOLD_MAIN });
    }
  }

  const seam = createOctagonPrism(1.045, 0.715, 0.125, 0.518, 0.538);
  parts.push({ geometry: seam, color: LID_SEAM_VIOLET });
}

function buildCofferDomedLid(parts: ColoredPart[]): void {
  const tier0 = createOctagonPoints(1.065, 0.73, 0.13);
  const tier1 = createOctagonPoints(1.025, 0.7, 0.13);
  const tier2 = createOctagonPoints(0.86, 0.55, 0.115);
  const tier3 = createOctagonPoints(0.68, 0.39, 0.09);

  parts.push({ geometry: createLoftedOctagon(tier0, 0.54, tier1, 0.625), color: ENAMEL_MAIN });
  parts.push({ geometry: createLoftedOctagon(tier1, 0.625, tier2, 0.815), color: ENAMEL_LID });
  parts.push({ geometry: createLoftedOctagon(tier2, 0.815, tier3, 0.875), color: ENAMEL_CROWN });
  parts.push({ geometry: createOctagonPrism(0.68, 0.39, 0.09, 0.862, 0.878), color: ENAMEL_CROWN });
}

function buildCofferTrimAndStraps(parts: ColoredPart[]): void {
  const bodyOutline = createOctagonPoints(1.045, 0.712, 0.12);
  for (const y of [0.095, 0.135, 0.49, 0.535]) {
    addOctagonFrame(parts, bodyOutline, y, 0.022, y === 0.535 ? GOLD_BRIGHT : GOLD_MAIN);
  }

  for (const [x, z] of bodyOutline) {
    const post = new CylinderGeometry(0.024, 0.026, 0.455, 6);
    post.translate(x, 0.315, z);
    parts.push({ geometry: post, color: GOLD_MAIN });
  }

  for (const x of [-0.34, 0.34]) {
    for (const z of [-0.352, 0.352]) {
      const pilaster = new BoxGeometry(0.088, 0.395, 0.038);
      pilaster.translate(x, 0.305, z);
      parts.push({ geometry: pilaster, color: GOLD_MAIN });

      const rivetTop = new OctahedronGeometry(0.024, 0);
      rivetTop.scale(0.85, 1.25, 0.6);
      rivetTop.translate(x, 0.455, z + Math.sign(z) * 0.022);
      parts.push({ geometry: rivetTop, color: GOLD_BRIGHT });

      const rivetBot = new OctahedronGeometry(0.024, 0);
      rivetBot.scale(0.85, 1.25, 0.6);
      rivetBot.translate(x, 0.155, z + Math.sign(z) * 0.022);
      parts.push({ geometry: rivetBot, color: GOLD_BRIGHT });
    }
  }

  const lidBase = createOctagonPoints(1.072, 0.738, 0.13);
  const lidCrown = createOctagonPoints(0.692, 0.402, 0.092);
  addOctagonFrame(parts, lidBase, 0.548, 0.018, GOLD_BRIGHT);
  addOctagonFrame(parts, lidCrown, 0.878, 0.016, GOLD_BRIGHT);

  for (const x of [-0.22, 0.22]) {
    const profile: Array<[number, number]> = [
      [0.372, 0.548],
      [0.354, 0.628],
      [0.282, 0.818],
      [0.202, 0.882],
      [-0.202, 0.882],
      [-0.282, 0.818],
      [-0.354, 0.628],
      [-0.372, 0.548],
    ];
    for (let i = 0; i < profile.length - 1; i++) {
      const [z0, y0] = profile[i];
      const [z1, y1] = profile[i + 1];
      const p0 = new Vector3(x, y0, z0);
      const p1 = new Vector3(x, y1, z1);
      parts.push({ geometry: createBeam(p0, p1, 0.068, 0.024), color: GOLD_MAIN });
      parts.push({
        geometry: createBeam(
          p0.clone().add(new Vector3(-0.032, 0.004, 0)),
          p1.clone().add(new Vector3(-0.032, 0.004, 0)),
          0.014,
          0.016,
        ),
        color: GOLD_BRIGHT,
      });
      parts.push({
        geometry: createBeam(
          p0.clone().add(new Vector3(0.032, 0.004, 0)),
          p1.clone().add(new Vector3(0.032, 0.004, 0)),
          0.014,
          0.016,
        ),
        color: GOLD_BRIGHT,
      });
    }
  }
}

function buildCofferClaspAndGem(parts: ColoredPart[]): void {
  const claspY = 0.395;

  const bronzeBack = createDiamondPrism(0.325, 0.485, 0.048);
  bronzeBack.translate(0, claspY, 0.365);
  parts.push({ geometry: bronzeBack, color: BRONZE_DEEP });

  const goldBezel = createDiamondPrism(0.285, 0.43, 0.056);
  goldBezel.translate(0, claspY, 0.388);
  parts.push({ geometry: goldBezel, color: GOLD_BRIGHT });

  const gemBase = createDiamondPrism(0.215, 0.325, 0.036);
  gemBase.translate(0, claspY, 0.418);
  parts.push({ geometry: gemBase, color: CYAN_BASE });

  const gemMid = createDiamondPrism(0.155, 0.24, 0.034);
  gemMid.translate(0, claspY + 0.008, 0.435);
  parts.push({ geometry: gemMid, color: CYAN_MID });

  const gemTable = createDiamondPrism(0.075, 0.135, 0.02);
  gemTable.translate(-0.014, claspY + 0.022, 0.452);
  parts.push({ geometry: gemTable, color: CYAN_HIGHLIGHT });
}

function buildCofferHandlesAndHinges(parts: ColoredPart[]): void {
  for (const side of [-1, 1]) {
    const plate = new BoxGeometry(0.042, 0.125, 0.11);
    plate.translate(side * 0.532, 0.385, 0);
    parts.push({ geometry: plate, color: GOLD_MAIN });

    const pin = new OctahedronGeometry(0.032, 0);
    pin.translate(side * 0.558, 0.395, 0);
    parts.push({ geometry: pin, color: GOLD_BRIGHT });

    const ring = new TorusGeometry(0.082, 0.017, 6, 14);
    ring.rotateY(Math.PI / 2);
    ring.translate(side * 0.562, 0.305, 0);
    parts.push({ geometry: ring, color: GOLD_MAIN });
  }

  for (const x of [-0.29, 0.29]) {
    const leaf = new BoxGeometry(0.13, 0.13, 0.034);
    leaf.translate(x, 0.52, -0.365);
    parts.push({ geometry: leaf, color: GOLD_MAIN });

    const barrel = new CylinderGeometry(0.024, 0.024, 0.13, 8);
    barrel.rotateZ(Math.PI / 2);
    barrel.translate(x, 0.545, -0.385);
    parts.push({ geometry: barrel, color: GOLD_BRIGHT });
  }
}

function createOctagonPoints(width: number, depth: number, chamfer: number): Array<[number, number]> {
  const hx = width * 0.5;
  const hz = depth * 0.5;
  return [
    [hx - chamfer, -hz],
    [hx, -hz + chamfer],
    [hx, hz - chamfer],
    [hx - chamfer, hz],
    [-hx + chamfer, hz],
    [-hx, hz - chamfer],
    [-hx, -hz + chamfer],
    [-hx + chamfer, -hz],
  ];
}

function createOctagonPrism(
  width: number,
  depth: number,
  chamfer: number,
  bottomY: number,
  topY: number,
): BufferGeometry {
  const pts = createOctagonPoints(width, depth, chamfer);
  const shape = new Shape();
  pts.forEach(([x, z], idx) => {
    if (idx === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  const extrude = new ExtrudeGeometry(shape, { depth: topY - bottomY, bevelEnabled: false });
  extrude.rotateX(-Math.PI / 2);
  extrude.translate(0, bottomY, 0);
  return extrude;
}

function createLoftedOctagon(
  lower: readonly [number, number][],
  lowerY: number,
  upper: readonly [number, number][],
  upperY: number,
): BufferGeometry {
  const n = lower.length;
  const positions: number[] = [];
  for (const [x, z] of lower) positions.push(x, lowerY, z);
  for (const [x, z] of upper) positions.push(x, upperY, z);

  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    indices.push(i, n + next, next);
    indices.push(i, n + i, n + next);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addOctagonFrame(
  parts: ColoredPart[],
  outline: readonly [number, number][],
  y: number,
  thickness: number,
  hexColor: string,
): void {
  for (let i = 0; i < outline.length; i++) {
    const [x0, z0] = outline[i];
    const [x1, z1] = outline[(i + 1) % outline.length];
    parts.push({
      geometry: createBeam(new Vector3(x0, y, z0), new Vector3(x1, y, z1), thickness, thickness),
      color: hexColor,
    });
  }
}

function createDiamondPrism(width: number, height: number, depth: number): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, height * 0.5);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(0, -height * 0.5);
  shape.lineTo(-width * 0.5, 0);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth * 0.6,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: width * 0.08,
    bevelThickness: depth * 0.25,
  });
  geometry.translate(0, 0, -depth * 0.3);
  return geometry;
}

function createBeam(start: Vector3, end: Vector3, width: number, thickness: number): BufferGeometry {
  const delta = new Vector3().subVectors(end, start);
  const lengthSpan = delta.length();
  const geometry = new BoxGeometry(width, thickness, lengthSpan);
  const mid = new Vector3().addVectors(start, end).multiplyScalar(0.5);
  const quat = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), delta.clone().normalize());
  const matrix = new Matrix4().compose(mid, quat, new Vector3(1, 1, 1));
  geometry.applyMatrix4(matrix);
  return geometry;
}

function combineColoredParts(parts: readonly ColoredPart[]): BufferGeometry {
  const normalized: BufferGeometry[] = [];
  const scratchColor = new Color();

  for (const part of parts) {
    const nonIndexed = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    part.geometry.dispose();
    if (!nonIndexed.getAttribute("normal")) nonIndexed.computeVertexNormals();
    for (const key of Object.keys(nonIndexed.attributes)) {
      if (key !== "position" && key !== "normal") nonIndexed.deleteAttribute(key);
    }
    const vertexCount = nonIndexed.getAttribute("position").count;
    const colors = new Float32Array(vertexCount * 3);
    scratchColor.set(part.color);
    for (let i = 0; i < vertexCount; i++) {
      colors[i * 3] = scratchColor.r;
      colors[i * 3 + 1] = scratchColor.g;
      colors[i * 3 + 2] = scratchColor.b;
    }
    nonIndexed.setAttribute("color", new Float32BufferAttribute(colors, 3));
    normalized.push(nonIndexed);
  }

  const merged = mergeGeometries(normalized, false);
  for (const geometry of normalized) geometry.dispose();
  if (!merged) throw new Error("Failed to merge procedural reward tile geometry");
  const welded = weldVertices(merged, 1e-4);
  merged.dispose();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
}

function wrapKitGltf(scene: Group): GLTF {
  return {
    animations: [],
    scene,
    scenes: [scene],
    cameras: [],
    asset: { version: "2.0" },
    parser: {} as GLTF["parser"],
    userData: {},
  };
}
