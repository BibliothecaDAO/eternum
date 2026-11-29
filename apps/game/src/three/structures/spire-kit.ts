import {
  AdditiveBlending,
  AnimationClip,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  Mesh,
  NumberKeyframeTrack,
  SphereGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import MeshBasicNodeMaterial from "three/src/materials/nodes/MeshBasicNodeMaterial.js";
import type Node from "three/src/nodes/core/Node.js";
import {
  abs,
  bumpMap,
  atan,
  attribute,
  clamp,
  cos,
  exp,
  float,
  fract,
  hash,
  instanceIndex,
  materialReference,
  max,
  mix,
  mx_noise_float,
  mx_worley_noise_vec2,
  normalLocal,
  normalView,
  positionLocal,
  positionViewDirection,
  pow,
  sin,
  smoothstep,
  uv,
  varying,
  vec3,
} from "three/tsl";
import { applyEndgameFrost } from "../effects/endgame/field";
import { mapAnimationTime } from "../effects/endgame/state";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import { SPIRE_LAYER_VARIANTS, type SpireLayerVariant } from "./spire-layer";

export const SPIRE_MODEL_PATH = "procedural:spire";
const SPIRE_MODEL_PREFIX = `${SPIRE_MODEL_PATH}:`;

const SPIRE_PORTAL_RADIUS = 0.3;
const SPIRE_PORTAL_Y = 0.53;
const SPIRE_APEX_Y = 3.959;
const SPIRE_LOOP_DURATION = 8;
const SPIRE_HOVER_AMPLITUDE = 0.042;

const SPIRE_OUTCROP_CACHE_KEY = "eternum-spire-outcrop-v2";
const SPIRE_BASALT_CACHE_KEY = "eternum-spire-basalt-v2";
const SPIRE_PORTAL_CACHE_KEY = "eternum-spire-portal-v2";
const SPIRE_AURA_CACHE_KEY = "eternum-spire-aura-v2";
const SPIRE_HOVER_GROUP_NAME = "SPIRE • suspended basalt core";
const SPIRE_PORTAL_GROUP_NAME = "PORTAL • spherical dimensional rift";
const HEX_SIDES = 6;
const SQRT3 = Math.sqrt(3);
const TAU = Math.PI * 2;

interface AxialCell {
  readonly q: number;
  readonly r: number;
  readonly ring: 0 | 1 | 2 | 3;
}

interface TileMotionMeta {
  readonly ring: number;
  readonly angle: number;
  readonly seed: number;
}

interface OrbitMotionMeta {
  readonly phase: number;
  readonly radialAmp: number;
  readonly verticalAmp: number;
}

interface BasaltPiece {
  readonly geometry: BufferGeometry;
  readonly color: string;
  readonly veinColor?: readonly [number, number, number];
  readonly tileMotion?: TileMotionMeta;
  readonly orbitMotion?: OrbitMotionMeta;
}

interface SatelliteSpec {
  readonly angle: number;
  readonly radius: number;
  readonly y: number;
  readonly hexRadius: number;
  readonly height: number;
  readonly tiltX: number;
  readonly tiltZ: number;
  readonly yaw: number;
  readonly toneIndex: 0 | 1 | 2;
  readonly sparkVein?: boolean;
}

interface SpireLayerStyle {
  readonly outcropTones: readonly [string, string, string];
  readonly shaftTones: readonly [string, string, string];
  readonly centralTone: string;
  readonly satelliteTones: readonly [string, string, string];
  readonly veinPalette: readonly (readonly [number, number, number])[];
  readonly veinBaseHex: readonly string[];
  readonly seamColorA: string;
  readonly seamColorB: string;
  readonly portalCoreDark: string;
  readonly portalCoreMid: string;
  readonly portalCoronaA: string;
  readonly portalCoronaB: string;
  readonly portalRibbonA: string;
  readonly portalRibbonB: string;
  readonly portalRibbonC: string;
  readonly auraPrimary: string;
  readonly auraSecondary: string;
  readonly auraMode: "mist" | "runes";
  readonly groundLight: string;
  readonly finColor?: string;
  readonly finVein?: readonly [number, number, number];
  readonly hollowSpikes?: boolean;
}

const SPIRE_LAYER_STYLES = {
  surface: {
    outcropTones: ["#282e38", "#313844", "#3a4250"],
    shaftTones: ["#313742", "#3c4350", "#292f39"],
    centralTone: "#38404d",
    satelliteTones: ["#39404c", "#313742", "#3f4754"],
    veinPalette: [
      [0.08, 0.58, 1.0],
      [1.0, 0.38, 0.08],
      [1.0, 0.14, 0.58],
    ],
    veinBaseHex: ["#3888ff", "#ff6830", "#ff3898"],
    seamColorA: "#3cb8ff",
    seamColorB: "#d446ff",
    portalCoreDark: "#05010e",
    portalCoreMid: "#1c0638",
    portalCoronaA: "#8a34f5",
    portalCoronaB: "#f046ff",
    portalRibbonA: "#ff2496",
    portalRibbonB: "#ff7224",
    portalRibbonC: "#36b8ff",
    auraPrimary: "#6cd8ff",
    auraSecondary: "#b878ff",
    auraMode: "mist",
    groundLight: "#6cd8ff",
  },
  veil: {
    outcropTones: ["#2e2318", "#3b2d1f", "#4a3926"],
    shaftTones: ["#5a4430", "#6e5538", "#4a3926"],
    centralTone: "#6a5236",
    satelliteTones: ["#5c6a2c", "#3b2d1f", "#8d6597"],
    veinPalette: [
      [1.0, 0.72, 0.3],
      [1.0, 0.5, 0.15],
      [0.79, 0.5, 0.86],
    ],
    veinBaseHex: ["#ffb84d", "#ff8a2a", "#c97fdc"],
    seamColorA: "#ffb84d",
    seamColorB: "#c97fdc",
    portalCoreDark: "#1a0d04",
    portalCoreMid: "#4a2a0c",
    portalCoronaA: "#ffb84d",
    portalCoronaB: "#c97fdc",
    portalRibbonA: "#ffc061",
    portalRibbonB: "#ff8a2a",
    portalRibbonC: "#d79ae6",
    auraPrimary: "#ffc061",
    auraSecondary: "#c97fdc",
    auraMode: "mist",
    groundLight: "#d79ae6",
    finColor: "#7d8a3a",
    finVein: [1.0, 0.72, 0.3],
  },
  hollow: {
    outcropTones: ["#262d40", "#323b52", "#3f4966"],
    shaftTones: ["#6f7d8c", "#8697b3", "#55627a"],
    centralTone: "#98a6b4",
    satelliteTones: ["#aebdd6", "#636a86", "#c3cfda"],
    veinPalette: [
      [0.72, 0.78, 1.0],
      [0.55, 0.7, 1.0],
      [0.85, 0.9, 1.0],
    ],
    veinBaseHex: ["#b9c8ff", "#8ca8ff", "#d6e2f2"],
    seamColorA: "#c8d4ff",
    seamColorB: "#a9b4ff",
    portalCoreDark: "#060b18",
    portalCoreMid: "#1c2a48",
    portalCoronaA: "#a9b4ff",
    portalCoronaB: "#e2ecff",
    portalRibbonA: "#c8d4ff",
    portalRibbonB: "#8ca8ff",
    portalRibbonC: "#eef3ff",
    auraPrimary: "#c8d4ff",
    auraSecondary: "#a9b4ff",
    auraMode: "runes",
    groundLight: "#c8d4ff",
    hollowSpikes: true,
  },
} as const satisfies Record<SpireLayerVariant, SpireLayerStyle>;

const SHAFT_HEX_CELLS = buildConcentricHexCells(2);
const OUTCROP_HEX_CELLS = buildConcentricHexCells(3);

const SATELLITE_SPECS: readonly SatelliteSpec[] = [
  {
    angle: 0.38,
    radius: 0.51,
    y: 1.26,
    hexRadius: 0.056,
    height: 0.3,
    tiltX: 0.18,
    tiltZ: -0.14,
    yaw: 0.4,
    toneIndex: 0,
  },
  {
    angle: 1.42,
    radius: 0.47,
    y: 2.38,
    hexRadius: 0.048,
    height: 0.28,
    tiltX: -0.16,
    tiltZ: 0.21,
    yaw: 1.1,
    toneIndex: 1,
  },
  {
    angle: 2.34,
    radius: 0.55,
    y: 1.66,
    hexRadius: 0.062,
    height: 0.34,
    tiltX: 0.22,
    tiltZ: 0.15,
    yaw: 0.8,
    toneIndex: 2,
    sparkVein: true,
  },
  {
    angle: 3.28,
    radius: 0.46,
    y: 2.98,
    hexRadius: 0.044,
    height: 0.25,
    tiltX: -0.2,
    tiltZ: -0.16,
    yaw: 1.9,
    toneIndex: 0,
  },
  {
    angle: 4.18,
    radius: 0.54,
    y: 1.92,
    hexRadius: 0.054,
    height: 0.31,
    tiltX: 0.15,
    tiltZ: 0.22,
    yaw: 2.4,
    toneIndex: 1,
  },
  {
    angle: 5.06,
    radius: 0.45,
    y: 3.36,
    hexRadius: 0.039,
    height: 0.22,
    tiltX: -0.14,
    tiltZ: 0.18,
    yaw: 0.2,
    toneIndex: 2,
    sparkVein: true,
  },
  {
    angle: 5.84,
    radius: 0.49,
    y: 2.66,
    hexRadius: 0.046,
    height: 0.26,
    tiltX: 0.19,
    tiltZ: -0.19,
    yaw: 1.5,
    toneIndex: 0,
  },
];

export function spireModelPath(layer: SpireLayerVariant = "surface"): string {
  return layer === "surface" ? SPIRE_MODEL_PATH : `${SPIRE_MODEL_PREFIX}${layer}`;
}

export function parseSpireModelPath(path: string): SpireLayerVariant | null {
  if (path === SPIRE_MODEL_PATH) return "surface";
  if (!path.startsWith(SPIRE_MODEL_PREFIX)) return null;
  const suffix = path.slice(SPIRE_MODEL_PREFIX.length);
  return (SPIRE_LAYER_VARIANTS as readonly string[]).includes(suffix) ? (suffix as SpireLayerVariant) : null;
}

export function isSpireModelPath(path: string): boolean {
  return parseSpireModelPath(path) !== null;
}

export function createSpireKit(layer: SpireLayerVariant = "surface"): GLTF {
  const style = SPIRE_LAYER_STYLES[layer];
  const scene = new Group();
  scene.name = `Spire kit (${layer})`;

  scene.add(buildOutcropMesh(style));
  scene.add(buildGroundLightMesh(style));

  const hoverGroup = new Group();
  hoverGroup.name = SPIRE_HOVER_GROUP_NAME;
  hoverGroup.add(buildHoveringSpireMesh(style));
  scene.add(hoverGroup);

  const portalGroup = new Group();
  portalGroup.name = SPIRE_PORTAL_GROUP_NAME;
  portalGroup.position.y = SPIRE_PORTAL_Y;
  portalGroup.add(buildPortalMesh(style));
  portalGroup.add(buildPortalAuraMesh(style));
  scene.add(portalGroup);

  return {
    scene,
    scenes: [scene],
    animations: [createSpireLoopClip()],
    cameras: [],
    asset: { version: "2.0" },
    parser: null,
    userData: { spireLayer: layer },
  } as unknown as GLTF;
}

const GROUND_LIGHT_REACH = 1.7;
const GROUND_LIGHT_RINGS = 12;
const GROUND_LIGHT_SPOKES = 36;
const GROUND_LIGHT_LIFT = 0.018;

function buildGroundLightMesh(style: SpireLayerStyle): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= GROUND_LIGHT_RINGS; ring += 1) {
    const radius = (ring / GROUND_LIGHT_RINGS) * GROUND_LIGHT_REACH;
    for (let spoke = 0; spoke < GROUND_LIGHT_SPOKES; spoke += 1) {
      const angle = (spoke / GROUND_LIGHT_SPOKES) * TAU;
      positions.push(Math.cos(angle) * radius, GROUND_LIGHT_LIFT, Math.sin(angle) * radius);
    }
  }
  for (let ring = 0; ring < GROUND_LIGHT_RINGS; ring += 1) {
    for (let spoke = 0; spoke < GROUND_LIGHT_SPOKES; spoke += 1) {
      const a = ring * GROUND_LIGHT_SPOKES + spoke;
      const b = ring * GROUND_LIGHT_SPOKES + ((spoke + 1) % GROUND_LIGHT_SPOKES);
      indices.push(a, a + GROUND_LIGHT_SPOKES, b, b, a + GROUND_LIGHT_SPOKES, b + GROUND_LIGHT_SPOKES);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, createSpireGroundLightMaterial(style));
  mesh.name = "GROUND / spire light";
  mesh.userData.spirePart = "ground-light";
  return mesh;
}

function createSpireGroundLightMaterial(style: SpireLayerStyle): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    side: DoubleSide,
  });
  material.name = "Spire ground light";
  const at = positionLocal.xz;
  const reach = at.length();
  const cell = mx_worley_noise_vec2(at.mul(2.4).add(mx_noise_float(at.mul(1.3)).mul(0.3)), 1);
  const cracks = smoothstep(0.07, 0.0, cell.y.sub(cell.x));
  const fade = smoothstep(GROUND_LIGHT_REACH, 0.25, reach);
  const wave = sin(mapAnimationTime.mul(0.9).sub(reach.mul(2.6)))
    .mul(0.3)
    .add(0.75);
  const spill = smoothstep(0.95, 0.12, reach).mul(0.22);
  const tint = vec3(...new Color(style.groundLight).toArray());
  material.colorNode = tint.mul(cracks.mul(fade).mul(wave).mul(2.4).add(spill.mul(wave)));
  return material;
}

function buildOutcropMesh(style: SpireLayerStyle): Mesh {
  const spacing = 0.272;
  const columnRadius = 0.118;
  const parts: BasaltPiece[] = OUTCROP_HEX_CELLS.map((cell, index) => {
    const center = outcropCellToWorld(cell, spacing);
    const seed = hash01(index * 13.7 + 1.3);
    const topY =
      cell.ring === 0
        ? 0.115
        : cell.ring === 1
          ? 0.105 + seed * 0.048
          : cell.ring === 2
            ? 0.072 + seed * 0.044
            : 0.048 + seed * 0.036;
    const tone = style.outcropTones[index % 3];
    const geometry = buildFlatBeveledHexColumn(center.x, center.z, columnRadius, -0.006, topY, 0.011, 0);
    return {
      geometry,
      color: tone,
      tileMotion: {
        ring: cell.ring,
        angle: Math.atan2(center.z, center.x),
        seed,
      },
    };
  });

  const mesh = new Mesh(
    mergeBasaltPieces(parts, { withVein: false, withTileMotion: true, withOrbit: false }),
    createSpireOutcropMaterial(style),
  );
  mesh.name = "OUTCROP / animated basalt tiles";
  mesh.userData.spirePart = "outcrop";
  return mesh;
}

function buildHoveringSpireMesh(style: SpireLayerStyle): Mesh {
  const parts: BasaltPiece[] = [
    ...buildSpireShaftColumns(style),
    ...buildLayerSilhouetteAccents(style),
    ...buildSatelliteFragments(style),
    ...buildVerticalMineralVeins(style),
  ];

  const mesh = new Mesh(
    mergeBasaltPieces(parts, { withVein: true, withTileMotion: false, withOrbit: true }),
    createSpireBasaltMaterial(style),
  );
  mesh.name = "SPIRE / Basalt";
  mesh.userData.spirePart = "spire";
  return mesh;
}

function buildSpireShaftColumns(style: SpireLayerStyle): BasaltPiece[] {
  const spacing = 0.156;
  const columnRadius = 0.091;
  const parts: BasaltPiece[] = [];

  SHAFT_HEX_CELLS.forEach((cell, index) => {
    const center = axialToWorld(cell, spacing);
    const seed = hash01(index * 19.3 + 4.1);
    const seedAlt = hash01(index * 7.9 + 2.7);
    const tone = style.shaftTones[index % 3];

    if (cell.ring === 0) {
      parts.push({
        geometry: buildCentralSpireShaft(columnRadius * 1.05),
        color: style.centralTone,
      });
      return;
    }

    const bottomBase = cell.ring === 1 ? 1.06 + seed * 0.24 : 1.38 + seed * 0.44;
    const topOuter = cell.ring === 1 ? 2.74 + seedAlt * 0.44 : 1.98 + seedAlt * 0.56;
    const topInner = Math.min(3.438, topOuter + (cell.ring === 1 ? 0.24 : 0.18));
    const bottomInner = Math.max(0.95, bottomBase - (cell.ring === 1 ? 0.11 : 0.15));
    const segments = cell.ring === 1 ? 4 : 3;

    parts.push({
      geometry: buildSlopedHexColumn(
        center.x,
        center.z,
        columnRadius * (cell.ring === 1 ? 1.01 : 0.94),
        bottomInner,
        bottomBase,
        topOuter,
        topInner,
        segments,
      ),
      color: tone,
    });
  });

  return parts;
}

function buildLayerSilhouetteAccents(style: SpireLayerStyle): BasaltPiece[] {
  const parts: BasaltPiece[] = [];
  if (style.finColor && style.finVein) {
    for (const side of [-1, 1] as const) {
      const fin = buildDoublePointedHexShard(0.058, 1.38)
        .scale(0.68, 1, 1.35)
        .rotateZ(side * -0.17)
        .translate(side * 0.34, 2.52, 0.02);
      parts.push({
        geometry: fin,
        color: style.finColor,
        veinColor: [style.finVein[0] * 0.32, style.finVein[1] * 0.32, style.finVein[2] * 0.32],
      });
    }
  }
  if (style.hollowSpikes) {
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * TAU + Math.PI * 0.25;
      const spike = buildDoublePointedHexShard(0.046, 0.52)
        .rotateZ(Math.cos(angle) * 0.26)
        .rotateX(Math.sin(angle) * 0.26)
        .translate(Math.cos(angle) * 0.22, 3.24 + (i % 2) * 0.14, Math.sin(angle) * 0.22);
      parts.push({
        geometry: spike,
        color: style.shaftTones[i % 3],
      });
    }
  }
  return parts;
}

function buildSatelliteFragments(style: SpireLayerStyle): BasaltPiece[] {
  return SATELLITE_SPECS.map((spec, index) => {
    const x = Math.cos(spec.angle) * spec.radius;
    const z = Math.sin(spec.angle) * spec.radius;
    const geometry = buildDoublePointedHexShard(spec.hexRadius, spec.height)
      .rotateX(spec.tiltX)
      .rotateZ(spec.tiltZ)
      .rotateY(spec.yaw)
      .translate(x, spec.y, z);
    const vein = spec.sparkVein ? style.veinPalette[index % style.veinPalette.length] : undefined;
    return {
      geometry,
      color: style.satelliteTones[spec.toneIndex],
      veinColor: vein ? [vein[0] * 0.65, vein[1] * 0.65, vein[2] * 0.65] : undefined,
      orbitMotion: {
        phase: spec.angle + index * 0.85,
        radialAmp: 0.028 + (index % 3) * 0.009,
        verticalAmp: 0.048 + (index % 2) * 0.022,
      },
    };
  });
}

function buildVerticalMineralVeins(style: SpireLayerStyle): BasaltPiece[] {
  const spacing = 0.156;
  const columnRadius = 0.091;
  const parts: BasaltPiece[] = [];
  const ring1 = ringCentersOrdered(1, spacing);
  const ring2 = ringCentersOrdered(2, spacing);

  ring2.forEach((cell, index) => {
    const next = ring2[(index + 1) % ring2.length];
    const midX = (cell.x + next.x) * 0.5;
    const midZ = (cell.z + next.z) * 0.5;
    const len = Math.hypot(midX, midZ) || 1;
    const push = columnRadius * 0.72;
    const x = midX + (midX / len) * push;
    const z = midZ + (midZ / len) * push;
    const angle = Math.atan2(z, x);
    const seed = hash01(index * 17.3 + 2.1);
    const height = (style.hollowSpikes ? 0.24 : 0.15) + seed * 0.08;
    const centerY = 1.62 + (index % 3) * 0.16 + seed * 0.06;
    const colorIndex = index % style.veinPalette.length;
    parts.push({
      geometry: buildCrystalVeinSliver(style.hollowSpikes ? 0.024 : 0.017, height, 0.026)
        .rotateY(-angle + Math.PI * 0.5)
        .translate(x, centerY, z),
      color: style.veinBaseHex[colorIndex],
      veinColor: style.veinPalette[colorIndex],
    });
  });

  for (let tier = 0; tier < 2; tier++) {
    ring1.forEach((cell, index) => {
      const next = ring1[(index + 1) % ring1.length];
      const midX = (cell.x + next.x) * 0.5;
      const midZ = (cell.z + next.z) * 0.5;
      const len = Math.hypot(midX, midZ) || 1;
      const push = columnRadius * 0.88;
      const x = midX + (midX / len) * push;
      const z = midZ + (midZ / len) * push;
      const angle = Math.atan2(z, x);
      const seed = hash01((index + tier * 6) * 29.1 + 5.7);
      const height = (style.hollowSpikes ? 0.23 : 0.145) + seed * 0.075;
      const centerY = tier === 0 ? 2.34 + seed * 0.24 : 2.86 + seed * 0.26;
      const colorIndex = (index + tier + 1) % style.veinPalette.length;
      parts.push({
        geometry: buildCrystalVeinSliver(style.hollowSpikes ? 0.022 : 0.016, height, 0.024)
          .rotateY(-angle + Math.PI * 0.5)
          .translate(x, centerY, z),
        color: style.veinBaseHex[colorIndex],
        veinColor: style.veinPalette[colorIndex],
      });
    });
  }

  return parts;
}

function ringCentersOrdered(ring: 1 | 2, spacing: number): Array<{ x: number; z: number }> {
  return SHAFT_HEX_CELLS.filter((cell) => cell.ring === ring)
    .map((cell) => axialToWorld(cell, spacing))
    .sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
}

function buildPortalMesh(style: SpireLayerStyle): Mesh {
  const geometry = new SphereGeometry(SPIRE_PORTAL_RADIUS, 32, 20);
  const material = createSpirePortalMaterial(style);
  const mesh = new Mesh(geometry, material);
  mesh.name = "PORTAL / core";
  mesh.userData.spirePart = "portal";
  mesh.userData.trueSphereRadius = SPIRE_PORTAL_RADIUS;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function buildPortalAuraMesh(style: SpireLayerStyle): Mesh {
  const geometry = style.auraMode === "runes" ? buildHollowRuneHaloGeometry() : buildSpiralMistRibbonGeometry();
  const material = createSpireAuraMaterial(style);
  const mesh = new Mesh(geometry, material);
  mesh.name = style.auraMode === "runes" ? "PORTAL / runic halo" : "PORTAL / mist ribbon";
  mesh.userData.spirePart = "portal";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

type SpireOutcropMaterial = FrostedStandardNodeMaterial & {
  spireSeamA: Color;
  spireSeamB: Color;
};

type SpireBasaltMaterial = FrostedStandardNodeMaterial & {
  spirePulseSpeed: number;
};

function spireColorRef(property: string): Node<"vec3"> {
  return materialReference(property, "color") as unknown as Node<"vec3">;
}

function spireFloatRef(property: string): Node<"float"> {
  return materialReference(property, "float") as unknown as Node<"float">;
}

let sharedSpireOutcropNodes: { positionNode: Node<"vec3">; emissiveNode: Node<"vec3"> } | null = null;
let sharedSpireBasaltNodes: { positionNode: Node<"vec3">; emissiveNode: Node<"vec3"> } | null = null;
let sharedSpirePortalNodes: { colorNode: Node<"vec3">; opacityNode: Node<"float"> } | null = null;
let sharedSpireAuraNodes: {
  positionNode: Node<"vec3">;
  colorNode: Node<"vec3">;
  opacityNode: Node<"float">;
} | null = null;

function getSharedSpireOutcropNodes(): { positionNode: Node<"vec3">; emissiveNode: Node<"vec3"> } {
  if (!sharedSpireOutcropNodes) {
    const seamA = spireColorRef("spireSeamA");
    const seamB = spireColorRef("spireSeamB");

    const tileMotion = attribute<"vec4">("aTileMotion", "vec4");
    const active = attribute<"float">("aSpireActive", "float");
    const instancePhase = varying(hash(instanceIndex).mul(TAU), "vSpireOutcropPhase");

    const ring = tileMotion.x;
    const polar = tileMotion.y;
    const tileSeed = tileMotion.z;
    const topWeight = tileMotion.w;

    const waveA = sin(
      mapAnimationTime.mul(0.95).sub(ring.mul(0.85)).add(polar.mul(1.0)).add(tileSeed.mul(TAU)).add(instancePhase),
    );
    const waveB = cos(
      mapAnimationTime
        .mul(0.58)
        .add(ring.mul(0.6))
        .sub(polar.mul(2.0))
        .add(tileSeed.mul(4.7))
        .add(instancePhase.mul(1.3)),
    );
    const ringBias = smoothstep(float(0.6), float(0.0), ring).mul(0.14);
    const drive = waveA.mul(0.62).add(waveB.mul(0.38)).add(ringBias);
    const presence = smoothstep(float(-0.08), float(0.55), drive);
    const effectivePresence = mix(float(0.88), presence, active);

    const visibility = smoothstep(float(0.0), float(0.16), effectivePresence);
    const animatedY = mix(float(-0.028), positionLocal.y.mul(float(0.22).add(effectivePresence.mul(0.9))), visibility);

    const seamBand = abs(normalLocal.y).oneMinus().clamp(0, 1);
    const emergeFlare = smoothstep(float(0.04), float(0.28), effectivePresence).mul(
      smoothstep(float(0.96), float(0.32), effectivePresence),
    );
    const steadyGlow = smoothstep(float(0.18), float(0.72), effectivePresence).mul(0.54);
    const seamTint = mix(seamA, seamB, fract(tileSeed.add(ring.mul(0.28))));
    const seamEmissive = seamTint
      .mul(seamBand.mul(steadyGlow.add(emergeFlare.mul(1.28))).add(emergeFlare.mul(topWeight).mul(0.28)))
      .mul(active);

    sharedSpireOutcropNodes = {
      positionNode: vec3(positionLocal.x, animatedY, positionLocal.z),
      emissiveNode: applyEndgameFrost(seamEmissive),
    };
  }
  return sharedSpireOutcropNodes;
}

function getSharedSpireBasaltNodes(): { positionNode: Node<"vec3">; emissiveNode: Node<"vec3"> } {
  if (!sharedSpireBasaltNodes) {
    const pulseSpeed = spireFloatRef("spirePulseSpeed");

    const orbit = attribute<"vec4">("aSpireOrbit", "vec4");
    const active = attribute<"float">("aSpireActive", "float");
    const instancePhase = varying(hash(instanceIndex).mul(TAU), "vSpireBasaltPhase");

    const orbitMask = orbit.x;
    const shardPhase = orbit.y;
    const radialAmp = orbit.z;
    const verticalAmp = orbit.w;

    const clock = mapAnimationTime.mul(1.9).add(shardPhase).add(instancePhase);
    const bobY = sin(clock).mul(verticalAmp).mul(orbitMask).mul(active);
    const driftX = cos(clock.mul(0.7)).mul(radialAmp).mul(orbitMask).mul(active);
    const driftZ = sin(clock.mul(0.7)).mul(radialAmp).mul(orbitMask).mul(active);

    const vein = attribute<"vec3">("aSpireVein", "vec3");
    const travel = sin(positionLocal.y.mul(4.2).sub(mapAnimationTime.mul(pulseSpeed)).add(instancePhase))
      .mul(0.38)
      .add(0.95);
    const veinGlow = vein.mul(float(2.9).mul(mix(float(0.45), travel, active)));

    sharedSpireBasaltNodes = {
      positionNode: positionLocal.add(vec3(driftX, bobY, driftZ)),
      emissiveNode: applyEndgameFrost(veinGlow),
    };
  }
  return sharedSpireBasaltNodes;
}

function getSharedSpirePortalNodes(): { colorNode: Node<"vec3">; opacityNode: Node<"float"> } {
  if (!sharedSpirePortalNodes) {
    const coreDark = spireColorRef("portalCoreDark");
    const coreMid = spireColorRef("portalCoreMid");
    const coronaA = spireColorRef("portalCoronaA");
    const coronaB = spireColorRef("portalCoronaB");
    const ribbonColorA = spireColorRef("portalRibbonA");
    const ribbonColorB = spireColorRef("portalRibbonB");
    const ribbonColorC = spireColorRef("portalRibbonC");

    const dir = positionLocal.normalize();
    const viewDot = normalView.dot(positionViewDirection).abs().clamp(0, 1);
    const fresnel = pow(max(float(0.0001), viewDot.oneMinus()), float(2.1));
    const rimTight = pow(max(float(0.0001), viewDot.oneMinus()), float(4.2));

    const spinA = mapAnimationTime.mul(1.15);
    const spinB = mapAnimationTime.mul(-1.55);
    const swirlCoord = vec3(
      dir.x.mul(cos(spinA)).sub(dir.z.mul(sin(spinA))),
      dir.y,
      dir.x.mul(sin(spinA)).add(dir.z.mul(cos(spinA))),
    );
    const turbulence = mx_noise_float(swirlCoord.mul(3.4).add(vec3(0, mapAnimationTime.mul(0.85), 0)))
      .mul(0.5)
      .add(0.5);
    const fineNoise = mx_noise_float(
      vec3(
        dir.x.mul(cos(spinB)).sub(dir.z.mul(sin(spinB))),
        dir.y.mul(1.4),
        dir.x.mul(sin(spinB)).add(dir.z.mul(cos(spinB))),
      ).mul(5.8),
    )
      .mul(0.5)
      .add(0.5);

    const ribbonA = buildPlasmaRibbon(dir, vec3(0.46, 0.84, 0.28).normalize(), spinA.mul(1.4), 1.0, turbulence);
    const ribbonB = buildPlasmaRibbon(
      dir,
      vec3(-0.74, 0.56, 0.37).normalize(),
      spinB.mul(1.3).add(2.1),
      1.35,
      fineNoise,
    );
    const ribbonC = buildPlasmaRibbon(
      dir,
      vec3(0.22, -0.45, 0.86).normalize(),
      spinA.mul(-1.7).add(4.2),
      0.9,
      turbulence,
    );

    const voidCore = mix(coreDark, coreMid, turbulence.mul(0.55).add(fresnel.mul(0.35)));
    const corona = mix(coronaA, coronaB, fineNoise).mul(fresnel.mul(1.65).add(rimTight.mul(1.45)));
    const ribbons = ribbonColorA
      .mul(ribbonA.mul(2.15))
      .add(ribbonColorB.mul(ribbonB.mul(2.1)))
      .add(ribbonColorC.mul(ribbonC.mul(1.75)));

    const composed = voidCore.add(corona).add(ribbons);
    const ribbonStrength = clamp(ribbonA.add(ribbonB).add(ribbonC), float(0), float(1));
    sharedSpirePortalNodes = {
      colorNode: applyEndgameFrost(composed),
      opacityNode: clamp(float(0.88).add(fresnel.mul(0.12)).add(ribbonStrength.mul(0.12)), float(0.86), float(1)),
    };
  }
  return sharedSpirePortalNodes;
}

function getSharedSpireAuraNodes(): {
  positionNode: Node<"vec3">;
  colorNode: Node<"vec3">;
  opacityNode: Node<"float">;
} {
  if (!sharedSpireAuraNodes) {
    const primary = spireColorRef("auraPrimary");
    const secondary = spireColorRef("auraSecondary");
    const runeMode = spireFloatRef("auraRuneMode");

    const angle = mapAnimationTime.mul(mix(float(0.55), float(-0.75), runeMode));
    const cosA = cos(angle);
    const sinA = sin(angle);
    const rotated = vec3(
      positionLocal.x.mul(cosA).sub(positionLocal.z.mul(sinA)),
      positionLocal.y.add(sin(mapAnimationTime.mul(1.7).add(uv().x.mul(TAU))).mul(0.022)),
      positionLocal.x.mul(sinA).add(positionLocal.z.mul(cosA)),
    );

    const coord = uv();
    const acrossEdge = sin(coord.y.mul(Math.PI)).clamp(0, 1);
    const alongFade = smoothstep(0.0, 0.14, coord.x).mul(smoothstep(1.0, 0.86, coord.x));

    const wispNoise = mx_noise_float(
      vec3(coord.x.mul(6.5).sub(mapAnimationTime.mul(0.85)), coord.y.mul(3.2), mapAnimationTime.mul(0.25)),
    )
      .mul(0.5)
      .add(0.5);
    const mistAlpha = acrossEdge.mul(alongFade).mul(wispNoise.mul(0.65).add(0.35)).mul(0.42);

    const ringTheta = atan(positionLocal.z, positionLocal.x).add(Math.PI).div(TAU);
    const glyphSlot = fract(ringTheta.mul(28.0));
    const glyphBar = smoothstep(0.18, 0.3, glyphSlot).mul(smoothstep(0.84, 0.7, glyphSlot));
    const ringCore = smoothstep(0.08, 0.35, coord.y).mul(smoothstep(0.92, 0.65, coord.y));
    const ringRim = smoothstep(0.14, 0.02, abs(coord.y.sub(0.5).mul(2.0).sub(0.82)));
    const runeAlpha = clamp(ringCore.mul(glyphBar).mul(0.82).add(ringRim.mul(0.55)), float(0), float(1)).mul(0.68);

    const tint = mix(primary, secondary, wispNoise);
    sharedSpireAuraNodes = {
      positionNode: rotated,
      colorNode: applyEndgameFrost(tint.mul(1.35)),
      opacityNode: mix(mistAlpha, runeAlpha, runeMode),
    };
  }
  return sharedSpireAuraNodes;
}

function attachSpireOutcropClone(material: SpireOutcropMaterial): SpireOutcropMaterial {
  const protoClone = Object.getPrototypeOf(material).clone as () => SpireOutcropMaterial;
  material.clone = function cloneSpireOutcrop(this: SpireOutcropMaterial) {
    const cloned = protoClone.call(this);
    cloned.spireSeamA = this.spireSeamA.clone();
    cloned.spireSeamB = this.spireSeamB.clone();
    cloned.customProgramCacheKey = () => SPIRE_OUTCROP_CACHE_KEY;
    return attachSpireOutcropClone(cloned);
  };
  return material;
}

function attachSpireBasaltClone(material: SpireBasaltMaterial): SpireBasaltMaterial {
  const protoClone = Object.getPrototypeOf(material).clone as () => SpireBasaltMaterial;
  material.clone = function cloneSpireBasalt(this: SpireBasaltMaterial) {
    const cloned = protoClone.call(this);
    cloned.spirePulseSpeed = this.spirePulseSpeed;
    cloned.customProgramCacheKey = () => SPIRE_BASALT_CACHE_KEY;
    return attachSpireBasaltClone(cloned);
  };
  return material;
}

class SpirePortalNodeMaterial extends MeshBasicNodeMaterial {
  portalCoreDark: Color;
  portalCoreMid: Color;
  portalCoronaA: Color;
  portalCoronaB: Color;
  portalRibbonA: Color;
  portalRibbonB: Color;
  portalRibbonC: Color;

  constructor(style: SpireLayerStyle = SPIRE_LAYER_STYLES.surface) {
    super({
      transparent: true,
      depthWrite: false,
      side: FrontSide,
    });
    this.name = "Spire dimensional portal";
    this.toneMapped = true;
    this.portalCoreDark = new Color(style.portalCoreDark);
    this.portalCoreMid = new Color(style.portalCoreMid);
    this.portalCoronaA = new Color(style.portalCoronaA);
    this.portalCoronaB = new Color(style.portalCoronaB);
    this.portalRibbonA = new Color(style.portalRibbonA);
    this.portalRibbonB = new Color(style.portalRibbonB);
    this.portalRibbonC = new Color(style.portalRibbonC);
    const nodes = getSharedSpirePortalNodes();
    this.colorNode = nodes.colorNode;
    this.opacityNode = nodes.opacityNode;
  }

  override copy(source: this): this {
    super.copy(source);
    this.portalCoreDark.copy(source.portalCoreDark);
    this.portalCoreMid.copy(source.portalCoreMid);
    this.portalCoronaA.copy(source.portalCoronaA);
    this.portalCoronaB.copy(source.portalCoronaB);
    this.portalRibbonA.copy(source.portalRibbonA);
    this.portalRibbonB.copy(source.portalRibbonB);
    this.portalRibbonC.copy(source.portalRibbonC);
    return this;
  }

  override customProgramCacheKey(): string {
    return SPIRE_PORTAL_CACHE_KEY;
  }
}

class SpireAuraNodeMaterial extends MeshBasicNodeMaterial {
  auraPrimary: Color;
  auraSecondary: Color;
  auraRuneMode: number;

  constructor(style: SpireLayerStyle = SPIRE_LAYER_STYLES.surface) {
    super({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    this.name = "Spire portal aura";
    this.auraPrimary = new Color(style.auraPrimary);
    this.auraSecondary = new Color(style.auraSecondary);
    this.auraRuneMode = style.auraMode === "runes" ? 1 : 0;
    const nodes = getSharedSpireAuraNodes();
    this.positionNode = nodes.positionNode;
    this.colorNode = nodes.colorNode;
    this.opacityNode = nodes.opacityNode;
  }

  override copy(source: this): this {
    super.copy(source);
    this.auraPrimary.copy(source.auraPrimary);
    this.auraSecondary.copy(source.auraSecondary);
    this.auraRuneMode = source.auraRuneMode;
    return this;
  }

  override customProgramCacheKey(): string {
    return SPIRE_AURA_CACHE_KEY;
  }
}

function createSpireStoneMaterial(): FrostedStandardNodeMaterial {
  const material = new FrostedStandardNodeMaterial({ roughness: 0.9, metalness: 0.04 });
  material.vertexColors = true;
  const streak = mx_noise_float(vec3(positionLocal.x.mul(26), positionLocal.y.mul(3.2), positionLocal.z.mul(26)))
    .mul(0.5)
    .add(0.5);
  const fleck = mx_noise_float(positionLocal.mul(60)).mul(0.5).add(0.5);
  const top = smoothstep(0.6, 0.95, normalLocal.y);
  const foot = mix(float(0.55), float(1), smoothstep(-0.01, 0.07, positionLocal.y));
  const finish = mix(float(0.74), float(1.1), streak)
    .mul(fleck.mul(0.14).add(0.93))
    .mul(top.mul(0.24).add(1))
    .mul(foot);
  material.colorNode = vec3(finish, finish, finish);
  material.roughnessNode = mix(float(0.92), float(0.52), top);
  material.normalNode = bumpMap(streak.mul(0.65).add(fleck.mul(0.35)), float(0.05));
  return material;
}

function createSpireOutcropMaterial(style: SpireLayerStyle): SpireOutcropMaterial {
  const material = createSpireStoneMaterial() as SpireOutcropMaterial;
  material.name = "Spire animated outcrop";
  material.spireSeamA = new Color(style.seamColorA);
  material.spireSeamB = new Color(style.seamColorB);
  const nodes = getSharedSpireOutcropNodes();
  material.positionNode = nodes.positionNode;
  material.emissiveNode = nodes.emissiveNode;
  material.customProgramCacheKey = () => SPIRE_OUTCROP_CACHE_KEY;
  return attachSpireOutcropClone(material);
}

function createSpireBasaltMaterial(style: SpireLayerStyle): SpireBasaltMaterial {
  const material = createSpireStoneMaterial() as SpireBasaltMaterial;
  material.name = "Spire basalt";
  material.spirePulseSpeed = style.auraMode === "runes" ? 3.2 : 2.3;
  const nodes = getSharedSpireBasaltNodes();
  material.positionNode = nodes.positionNode;
  material.emissiveNode = nodes.emissiveNode;
  material.customProgramCacheKey = () => SPIRE_BASALT_CACHE_KEY;
  return attachSpireBasaltClone(material);
}

function createSpirePortalMaterial(style: SpireLayerStyle): MeshBasicNodeMaterial {
  return new SpirePortalNodeMaterial(style);
}

function createSpireAuraMaterial(style: SpireLayerStyle): MeshBasicNodeMaterial {
  return new SpireAuraNodeMaterial(style);
}

function buildPlasmaRibbon(
  dir: Node<"vec3">,
  axis: Node<"vec3">,
  phase: Node<"float">,
  waveFreq: number,
  noise: Node<"float">,
): Node<"float"> {
  const latitude = dir.dot(axis);
  const warp = noise.sub(0.5).mul(0.28);
  const band = exp(abs(latitude.add(warp)).mul(-11.5));
  const azimuth = dir.x.mul(3.1).add(dir.z.mul(2.7)).add(dir.y.mul(1.9));
  const streak = sin(azimuth.mul(waveFreq).add(phase)).mul(0.5).add(0.5);
  return band.mul(smoothstep(0.18, 0.88, streak).mul(0.75).add(0.25));
}

function buildSpiralMistRibbonGeometry(): BufferGeometry {
  const segments = 52;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfWidth = 0.085;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = t * TAU * 1.45;
    const radius = 0.44 + Math.sin(t * Math.PI) * 0.14;
    const y = 0.25 + t * 2.15;
    const cx = Math.cos(theta) * radius;
    const cz = Math.sin(theta) * radius;
    const tilt = 0.04;
    positions.push(cx * (1 - tilt), y - halfWidth, cz * (1 - tilt));
    positions.push(cx * (1 + tilt), y + halfWidth, cz * (1 + tilt));
    uvs.push(t, 0, t, 1);
    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildHollowRuneHaloGeometry(): BufferGeometry {
  const segments = 48;
  const innerRadius = 0.44;
  const outerRadius = 0.6;
  const y = 0.02;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = t * TAU;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    positions.push(cosT * innerRadius, y, sinT * innerRadius);
    positions.push(cosT * outerRadius, y + 0.015, sinT * outerRadius);
    uvs.push(t, 0, t, 1);
    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createSpireLoopClip(): AnimationClip {
  const samples = 16;
  const times: number[] = [];
  const values: number[] = [];
  for (let step = 0; step <= samples; step++) {
    const t = (step / samples) * SPIRE_LOOP_DURATION;
    times.push(t);
    values.push(Math.sin((step / samples) * TAU) * SPIRE_HOVER_AMPLITUDE);
  }
  values[values.length - 1] = values[0];
  return new AnimationClip("Spire_Loop", SPIRE_LOOP_DURATION, [
    new NumberKeyframeTrack(`${SPIRE_HOVER_GROUP_NAME}.position[y]`, times, values),
  ]);
}

function buildConcentricHexCells(maxRing: 2 | 3): readonly AxialCell[] {
  const cells: AxialCell[] = [{ q: 0, r: 0, ring: 0 }];
  for (let q = -maxRing; q <= maxRing; q++) {
    for (let r = -maxRing; r <= maxRing; r++) {
      const s = -q - r;
      const dist = Math.max(Math.abs(q), Math.abs(r), Math.abs(s));
      if (dist >= 1 && dist <= maxRing) cells.push({ q, r, ring: dist as 1 | 2 | 3 });
    }
  }
  return cells;
}

function axialToWorld(cell: AxialCell, spacing: number): { x: number; z: number } {
  return {
    x: spacing * (cell.q + cell.r * 0.5),
    z: spacing * (SQRT3 * 0.5 * cell.r),
  };
}

function outcropCellToWorld(cell: AxialCell, spacing: number): { x: number; z: number } {
  return {
    x: spacing * (SQRT3 * 0.5 * cell.r),
    z: spacing * (cell.q + cell.r * 0.5),
  };
}

function buildFlatBeveledHexColumn(
  cx: number,
  cz: number,
  radius: number,
  bottomY: number,
  topY: number,
  bevel: number,
  angleOffset = Math.PI / 6,
): BufferGeometry {
  const positions: number[] = [];
  const ringBottom = hexRing(cx, cz, radius, bottomY, angleOffset);
  const ringShoulder = hexRing(cx, cz, radius, topY - bevel, angleOffset);
  const ringTop = hexRing(cx, cz, radius - bevel, topY, angleOffset);
  const centerTop = new Vector3(cx, topY, cz);
  const centerBottom = new Vector3(cx, bottomY, cz);

  for (let i = 0; i < HEX_SIDES; i++) {
    const next = (i + 1) % HEX_SIDES;
    pushQuad(positions, ringBottom[i], ringBottom[next], ringShoulder[next], ringShoulder[i]);
    pushQuad(positions, ringShoulder[i], ringShoulder[next], ringTop[next], ringTop[i]);
    pushTriangle(positions, ringTop[i], ringTop[next], centerTop);
    pushTriangle(positions, ringBottom[next], ringBottom[i], centerBottom);
  }

  return geometryFromPositions(positions);
}

function buildCentralSpireShaft(radius: number): BufferGeometry {
  const positions: number[] = [];
  const tipBottom = new Vector3(0, 0.93, 0);
  const ringLevels = [1.14, 1.82, 2.58, 3.32, 3.819];
  const rings = ringLevels.map((y, index) => {
    const shrink = index === 0 ? 0.95 : index === ringLevels.length - 1 ? 0.92 : 1;
    return hexRing(0, 0, radius * shrink, y);
  });
  const apex = new Vector3(0, SPIRE_APEX_Y, 0);

  for (let i = 0; i < HEX_SIDES; i++) {
    const next = (i + 1) % HEX_SIDES;
    pushTriangle(positions, rings[0][next], rings[0][i], tipBottom);
  }

  for (let level = 0; level < rings.length - 1; level++) {
    const lower = rings[level];
    const upper = rings[level + 1];
    for (let i = 0; i < HEX_SIDES; i++) {
      const next = (i + 1) % HEX_SIDES;
      pushQuad(positions, lower[i], lower[next], upper[next], upper[i]);
    }
  }

  const crown = rings[rings.length - 1];
  for (let i = 0; i < HEX_SIDES; i++) {
    const next = (i + 1) % HEX_SIDES;
    pushTriangle(positions, crown[i], crown[next], apex);
  }

  return geometryFromPositions(positions);
}

function buildSlopedHexColumn(
  cx: number,
  cz: number,
  radius: number,
  bottomInner: number,
  bottomOuter: number,
  topOuter: number,
  topInner: number,
  segments: number,
): BufferGeometry {
  const positions: number[] = [];
  const radialLen = Math.hypot(cx, cz) || 1;
  const dirX = cx / radialLen;
  const dirZ = cz / radialLen;

  const projectRing = (innerY: number, outerY: number, scale: number) =>
    hexRing(cx, cz, radius * scale, 0).map((vertex) => {
      const along = ((vertex.x - cx) * dirX + (vertex.z - cz) * dirZ) / radius;
      const t = (along + 1) * 0.5;
      return new Vector3(vertex.x, innerY + (outerY - innerY) * t, vertex.z);
    });

  const rings: Vector3[][] = [];
  for (let step = 0; step <= segments; step++) {
    const frac = step / segments;
    const innerY = bottomInner + (topInner - bottomInner) * frac;
    const outerY = bottomOuter + (topOuter - bottomOuter) * frac;
    const pinch = step > 0 && step < segments ? 0.96 : 1;
    rings.push(projectRing(innerY, outerY, pinch));
  }

  const bottomCenter = new Vector3(cx - dirX * radius * 0.25, bottomInner - 0.04, cz - dirZ * radius * 0.25);
  const topCenter = new Vector3(cx - dirX * radius * 0.25, topInner + 0.04, cz - dirZ * radius * 0.25);

  for (let i = 0; i < HEX_SIDES; i++) {
    const next = (i + 1) % HEX_SIDES;
    pushTriangle(positions, rings[0][next], rings[0][i], bottomCenter);
  }

  for (let level = 0; level < rings.length - 1; level++) {
    const lower = rings[level];
    const upper = rings[level + 1];
    for (let i = 0; i < HEX_SIDES; i++) {
      const next = (i + 1) % HEX_SIDES;
      pushQuad(positions, lower[i], lower[next], upper[next], upper[i]);
    }
  }

  const topRing = rings[rings.length - 1];
  for (let i = 0; i < HEX_SIDES; i++) {
    const next = (i + 1) % HEX_SIDES;
    pushTriangle(positions, topRing[i], topRing[next], topCenter);
  }

  return geometryFromPositions(positions);
}

function buildDoublePointedHexShard(radius: number, height: number): BufferGeometry {
  const positions: number[] = [];
  const half = height * 0.5;
  const lower = hexRing(0, 0, radius * 0.88, -half * 0.45);
  const upper = hexRing(0, 0, radius, half * 0.42);
  const bottomTip = new Vector3(0, -half, 0);
  const topTip = new Vector3(0, half, 0);

  for (let i = 0; i < HEX_SIDES; i++) {
    const next = (i + 1) % HEX_SIDES;
    pushTriangle(positions, lower[next], lower[i], bottomTip);
    pushQuad(positions, lower[i], lower[next], upper[next], upper[i]);
    pushTriangle(positions, upper[i], upper[next], topTip);
  }

  return geometryFromPositions(positions);
}

function buildCrystalVeinSliver(width: number, height: number, depth: number): BufferGeometry {
  const positions: number[] = [];
  const hw = width * 0.5;
  const hh = height * 0.5;
  const hd = depth * 0.5;
  const top = new Vector3(0, hh, 0);
  const bottom = new Vector3(0, -hh, 0);
  const ring = [new Vector3(-hw, 0, 0), new Vector3(0, 0, hd), new Vector3(hw, 0, 0), new Vector3(0, 0, -hd)];

  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    pushTriangle(positions, ring[i], ring[next], top);
    pushTriangle(positions, ring[next], ring[i], bottom);
  }

  return geometryFromPositions(positions);
}

function mergeBasaltPieces(
  parts: BasaltPiece[],
  options: { withVein: boolean; withTileMotion: boolean; withOrbit: boolean },
): BufferGeometry {
  const prepared = parts.map((part, partIndex) => {
    const flat = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    flat.computeVertexNormals();
    const positions = flat.getAttribute("position");
    const normals = flat.getAttribute("normal");
    flat.setAttribute("uv", new Float32BufferAttribute(new Float32Array(positions.count * 2), 2));

    const tint = new Color(part.color);
    if (!part.veinColor) {
      tint.offsetHSL(0, 0, Math.sin(partIndex * 11.3) * 0.022);
    }

    const colors = new Float32Array(positions.count * 3);
    const active = new Float32Array(positions.count).fill(1);
    const veins = options.withVein ? new Float32Array(positions.count * 3) : null;
    const tileMotion = options.withTileMotion ? new Float32Array(positions.count * 4) : null;
    const orbit = options.withOrbit ? new Float32Array(positions.count * 4) : null;
    const faceTint = new Color();

    for (let vertex = 0; vertex < positions.count; vertex++) {
      const y = positions.getY(vertex);
      const ny = normals.getY(vertex);
      const strata = part.veinColor ? 0 : Math.sin(y * 10.5) * 0.014;
      const topCatch = part.veinColor ? 0 : Math.max(0, ny) * 0.045;
      faceTint
        .copy(tint)
        .offsetHSL(0, 0, topCatch + strata)
        .toArray(colors, vertex * 3);
      if (veins && part.veinColor) {
        veins[vertex * 3] = part.veinColor[0];
        veins[vertex * 3 + 1] = part.veinColor[1];
        veins[vertex * 3 + 2] = part.veinColor[2];
      }
      if (tileMotion && part.tileMotion) {
        tileMotion[vertex * 4] = part.tileMotion.ring;
        tileMotion[vertex * 4 + 1] = part.tileMotion.angle;
        tileMotion[vertex * 4 + 2] = part.tileMotion.seed;
        tileMotion[vertex * 4 + 3] = y > 0.005 ? 1 : 0;
      }
      if (orbit && part.orbitMotion) {
        orbit[vertex * 4] = 1;
        orbit[vertex * 4 + 1] = part.orbitMotion.phase;
        orbit[vertex * 4 + 2] = part.orbitMotion.radialAmp;
        orbit[vertex * 4 + 3] = part.orbitMotion.verticalAmp;
      }
    }

    flat.setAttribute("color", new Float32BufferAttribute(colors, 3));
    flat.setAttribute("aSpireActive", new Float32BufferAttribute(active, 1));
    if (veins) flat.setAttribute("aSpireVein", new Float32BufferAttribute(veins, 3));
    if (tileMotion) flat.setAttribute("aTileMotion", new Float32BufferAttribute(tileMotion, 4));
    if (orbit) flat.setAttribute("aSpireOrbit", new Float32BufferAttribute(orbit, 4));
    return flat;
  });

  const merged = mergeGeometries(prepared)!;
  for (const geometry of new Set([...prepared, ...parts.map((part) => part.geometry)])) geometry.dispose();
  const indexed = mergeVertices(merged, 1e-6);
  merged.dispose();
  indexed.computeBoundingBox();
  indexed.computeBoundingSphere();
  return indexed;
}

function hexRing(cx: number, cz: number, radius: number, y: number, angleOffset = Math.PI / 6): Vector3[] {
  const vertices: Vector3[] = [];
  for (let i = 0; i < HEX_SIDES; i++) {
    const angle = -(i / HEX_SIDES) * TAU + angleOffset;
    vertices.push(new Vector3(cx + Math.cos(angle) * radius, y, cz + Math.sin(angle) * radius));
  }
  return vertices;
}

function pushTriangle(target: number[], a: Vector3, b: Vector3, c: Vector3): void {
  target.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

function pushQuad(target: number[], a: Vector3, b: Vector3, c: Vector3, d: Vector3): void {
  pushTriangle(target, a, b, c);
  pushTriangle(target, a, c, d);
}

function geometryFromPositions(positions: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function hash01(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}
