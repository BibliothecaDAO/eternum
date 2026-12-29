import { modelPath } from "../utils/model-url";
import { getFloraSpeciesMetadata } from "./flora-kit";

export type TerrainPropLod = "near" | "far";
export type TerrainPropRole = "canopy" | "groundcover" | "rigid" | "understory";
export type TerrainPropPlacementLayer = "canopy" | "debris" | "groundcover" | "understory";
type LayerPropAnchor = "scatter" | "edge" | "corner";

export const SURFACE_PROP_IDS = Object.freeze([
  "broadleaf",
  "birch",
  "rainforest-canopy",
  "conifer",
  "palm",
  "dead-tree",
  "shrub",
  "cactus",
  "boulder",
  "mushroom",
  "fallen-log",
  "grass-tuft",
  "fern",
  "cycad",
  "wildflower",
] as const);

export const LAYER_PROP_IDS = Object.freeze([
  "charred-slab",
  "honey-pod",
  "glowcap",
  "root-arch",
  "bloom-coral",
  "ice-crystal",
  "frost-tuft",
] as const);

export const TERRAIN_PROP_ARCHETYPE_IDS = Object.freeze([...SURFACE_PROP_IDS, ...LAYER_PROP_IDS]);

export type SurfacePropId = (typeof SURFACE_PROP_IDS)[number];
export type LayerPropId = (typeof LAYER_PROP_IDS)[number];
export type TerrainPropArchetypeId = SurfacePropId | LayerPropId;

export const SHIPPED_FLORA_IDS = Object.freeze([
  "birch",
  "broadleaf",
  "conifer",
  "rainforest-canopy",
  "shrub",
] as const);
export type ShippedFloraId = (typeof SHIPPED_FLORA_IDS)[number];
export type ProceduralFloraId = Exclude<TerrainPropArchetypeId, ShippedFloraId>;

const SHIPPED_FLORA_SET: ReadonlySet<string> = new Set(SHIPPED_FLORA_IDS);

export const PROCEDURAL_FLORA_IDS: readonly ProceduralFloraId[] = Object.freeze(
  TERRAIN_PROP_ARCHETYPE_IDS.filter((id): id is ProceduralFloraId => !SHIPPED_FLORA_SET.has(id)),
);

interface ShippedFloraSpec {
  readonly id: ShippedFloraId;
  readonly path: string;
  readonly height: number;
  readonly radius: number;
  readonly variants: number;
  readonly triangles: readonly number[];
  readonly bytes: number;
}

interface TerrainPropSpeciesMetadata {
  readonly id: TerrainPropArchetypeId;
  readonly height: number;
  readonly radius: number;
  readonly variants: number;
  readonly triangles: readonly number[];
  readonly bytes: number;
  readonly source: "glb" | "procedural";
}

export const LOW_FLORA_SHAPES = ["light", "far"] as const;

export type FloraShape = "near" | (typeof LOW_FLORA_SHAPES)[number];

export const SHIPPED_FLORA_SPECIES = Object.freeze({
  birch: {
    id: "birch",
    path: modelPath("terrain-flora/birch.glb"),
    height: 1.6,
    radius: 0.486,
    variants: 3,
    triangles: [680, 720, 742],
    bytes: 78156,
  },
  broadleaf: {
    id: "broadleaf",
    path: modelPath("terrain-flora/broadleaf.glb"),
    height: 1.5,
    radius: 0.735,
    variants: 3,
    triangles: [1508, 1544, 1550],
    bytes: 165760,
  },
  conifer: {
    id: "conifer",
    path: modelPath("terrain-flora/conifer.glb"),
    height: 1.9,
    radius: 0.511,
    variants: 3,
    triangles: [628, 818, 616],
    bytes: 76892,
  },
  "rainforest-canopy": {
    id: "rainforest-canopy",
    path: modelPath("terrain-flora/rainforest-canopy.glb"),
    height: 2,
    radius: 1.19,
    variants: 3,
    triangles: [901, 891, 905],
    bytes: 99648,
  },
  shrub: {
    id: "shrub",
    path: modelPath("terrain-flora/shrub.glb"),
    height: 0.5,
    radius: 0.416,
    variants: 3,
    triangles: [216, 216, 236],
    bytes: 31664,
  },
} as const satisfies Record<ShippedFloraId, ShippedFloraSpec>);

export function isShippedFloraId(archetype: TerrainPropArchetypeId): archetype is ShippedFloraId {
  return SHIPPED_FLORA_SET.has(archetype);
}

function getTerrainPropSpeciesMetadata(archetype: TerrainPropArchetypeId): TerrainPropSpeciesMetadata {
  if (isShippedFloraId(archetype)) {
    const spec = SHIPPED_FLORA_SPECIES[archetype];
    return {
      id: spec.id,
      height: spec.height,
      radius: spec.radius,
      variants: spec.variants,
      triangles: spec.triangles,
      bytes: spec.bytes,
      source: "glb",
    };
  }
  const meta = getFloraSpeciesMetadata(archetype);
  return { ...meta, bytes: 0, source: "procedural" };
}

interface SurfaceFloraKind {
  family: "surface";
  role: TerrainPropRole;
  layer: TerrainPropPlacementLayer;
  measuredDensestPage: number;
  succession: number;
  disturbance: number;
  wetland: number;
  frostTender: boolean;
  paletteShift?: number;
}

interface LayerFloraKind {
  family: "layer";
  role: TerrainPropRole;
  layer: TerrainPropPlacementLayer;
  measuredDensestPage: number;
  anchor: LayerPropAnchor;
}

type FloraKind = SurfaceFloraKind | LayerFloraKind;

const DEFAULT_PALETTE_SHIFT = 0.25;
const SLOT_HEADROOM_MULTIPLIER = 1.5;
const SLOT_ALIGNMENT = 8;

const FLORA_KINDS = Object.freeze({
  broadleaf: {
    family: "surface",
    frostTender: false,
    role: "canopy",
    layer: "canopy",
    measuredDensestPage: 325,
    succession: 0.25,
    disturbance: 0.1,
    wetland: 0.45,
  },
  birch: {
    family: "surface",
    frostTender: false,
    role: "canopy",
    layer: "canopy",
    measuredDensestPage: 154,
    succession: 1,
    disturbance: 1,
    wetland: 0.35,
  },
  "rainforest-canopy": {
    family: "surface",
    frostTender: true,
    role: "canopy",
    layer: "canopy",
    measuredDensestPage: 192,
    succession: 0.35,
    disturbance: 0.25,
    wetland: 1,
  },
  conifer: {
    family: "surface",
    frostTender: false,
    role: "canopy",
    layer: "canopy",
    measuredDensestPage: 464,
    succession: 0.15,
    disturbance: 0.2,
    wetland: 0.2,
    paletteShift: 0.07,
  },
  palm: {
    family: "surface",
    frostTender: true,
    role: "canopy",
    layer: "canopy",
    measuredDensestPage: 197,
    succession: 0.65,
    disturbance: 0.2,
    wetland: 0.55,
  },
  "dead-tree": {
    family: "surface",
    frostTender: false,
    role: "rigid",
    layer: "debris",
    measuredDensestPage: 64,
    succession: 0,
    disturbance: 0.55,
    wetland: 0.35,
  },
  shrub: {
    family: "surface",
    frostTender: false,
    role: "understory",
    layer: "understory",
    measuredDensestPage: 378,
    succession: 1,
    disturbance: 1,
    wetland: 0.7,
  },
  cactus: {
    family: "surface",
    frostTender: true,
    role: "rigid",
    layer: "understory",
    measuredDensestPage: 256,
    succession: 0.55,
    disturbance: 0,
    wetland: 0,
  },
  boulder: {
    family: "surface",
    frostTender: false,
    role: "rigid",
    layer: "debris",
    measuredDensestPage: 288,
    succession: 0,
    disturbance: 0,
    wetland: 0.2,
  },
  mushroom: {
    family: "surface",
    frostTender: false,
    role: "rigid",
    layer: "debris",
    measuredDensestPage: 42,
    succession: 0,
    disturbance: 1,
    wetland: 0.3,
  },
  "fallen-log": {
    family: "surface",
    frostTender: false,
    role: "rigid",
    layer: "debris",
    measuredDensestPage: 69,
    succession: 0,
    disturbance: 0.85,
    wetland: 0.65,
  },
  "grass-tuft": {
    family: "surface",
    frostTender: false,
    role: "groundcover",
    layer: "groundcover",
    measuredDensestPage: 378,
    succession: 0.85,
    disturbance: 0.9,
    wetland: 0.65,
  },
  fern: {
    family: "surface",
    frostTender: true,
    role: "groundcover",
    layer: "groundcover",
    measuredDensestPage: 661,
    succession: 0.9,
    disturbance: 0.8,
    wetland: 0.9,
  },
  cycad: {
    family: "surface",
    frostTender: true,
    role: "groundcover",
    layer: "groundcover",
    measuredDensestPage: 181,
    succession: 1,
    disturbance: 0.7,
    wetland: 1,
  },
  wildflower: {
    family: "surface",
    frostTender: false,
    role: "groundcover",
    layer: "groundcover",
    measuredDensestPage: 213,
    succession: 0.95,
    disturbance: 1,
    wetland: 0.5,
  },
  "charred-slab": {
    family: "layer",
    role: "groundcover",
    layer: "groundcover",
    measuredDensestPage: 288,
    anchor: "scatter",
  },
  "honey-pod": {
    family: "layer",
    role: "groundcover",
    layer: "groundcover",
    measuredDensestPage: 288,
    anchor: "scatter",
  },
  glowcap: {
    family: "layer",
    role: "rigid",
    layer: "debris",
    measuredDensestPage: 218,
    anchor: "scatter",
  },
  "root-arch": {
    family: "layer",
    role: "rigid",
    layer: "understory",
    measuredDensestPage: 1301,
    anchor: "edge",
  },
  "bloom-coral": {
    family: "layer",
    role: "rigid",
    layer: "understory",
    measuredDensestPage: 128,
    anchor: "scatter",
  },
  "ice-crystal": {
    family: "layer",
    role: "rigid",
    layer: "debris",
    measuredDensestPage: 214,
    anchor: "corner",
  },
  "frost-tuft": {
    family: "layer",
    role: "groundcover",
    layer: "groundcover",
    measuredDensestPage: 592,
    anchor: "scatter",
  },
} as const satisfies Record<TerrainPropArchetypeId, FloraKind>);

const alignSlotCapacity = (measuredDensestPage: number): number =>
  Math.ceil((measuredDensestPage * SLOT_HEADROOM_MULTIPLIER) / SLOT_ALIGNMENT) * SLOT_ALIGNMENT;

export const TERRAIN_PROP_PAGE_SLOT_CAPACITY: Readonly<Record<TerrainPropArchetypeId, number>> = Object.freeze(
  Object.fromEntries(
    TERRAIN_PROP_ARCHETYPE_IDS.map((archetype) => [
      archetype,
      alignSlotCapacity(FLORA_KINDS[archetype].measuredDensestPage),
    ]),
  ) as Record<TerrainPropArchetypeId, number>,
);

export const TERRAIN_PROP_PALETTE_SHIFT: Readonly<Record<SurfacePropId, number>> = Object.freeze(
  Object.fromEntries(
    SURFACE_PROP_IDS.map((archetype) => {
      const kind = FLORA_KINDS[archetype];
      return [archetype, "paletteShift" in kind ? kind.paletteShift : DEFAULT_PALETTE_SHIFT];
    }),
  ) as Record<SurfacePropId, number>,
);

const FLORA_FOOTPRINT_RADIUS = Object.fromEntries(
  TERRAIN_PROP_ARCHETYPE_IDS.map((archetype) => [archetype, getTerrainPropSpeciesMetadata(archetype).radius]),
) as Record<TerrainPropArchetypeId, number>;

const SPACING_SHARE: Readonly<Record<TerrainPropPlacementLayer, number>> = Object.freeze({
  canopy: 0.55,
  debris: 0.8,
  groundcover: 0,
  understory: 0.8,
});

function requireFloraKind(archetype: TerrainPropArchetypeId): FloraKind {
  const kind = FLORA_KINDS[archetype];
  if (!kind) throw new Error(`Unknown terrain prop archetype: ${archetype}`);
  return kind;
}

export function getLayerPropAnchor(archetype: LayerPropId): LayerPropAnchor {
  return FLORA_KINDS[archetype].anchor;
}

export function getTerrainPropRole(archetype: TerrainPropArchetypeId): TerrainPropRole {
  return requireFloraKind(archetype).role;
}

export function getTerrainPropPlacementLayer(archetype: TerrainPropArchetypeId): TerrainPropPlacementLayer {
  return requireFloraKind(archetype).layer;
}

export function getTerrainPropFootprintRadius(archetype: TerrainPropArchetypeId): number {
  return FLORA_FOOTPRINT_RADIUS[archetype];
}

export function getTerrainPropSpacingRadius(archetype: TerrainPropArchetypeId): number {
  return FLORA_FOOTPRINT_RADIUS[archetype] * SPACING_SHARE[getTerrainPropPlacementLayer(archetype)];
}

export function getTerrainPropSuccessionAffinity(archetype: SurfacePropId): number {
  return FLORA_KINDS[archetype].succession;
}

export function getTerrainPropDisturbanceAffinity(archetype: SurfacePropId): number {
  return FLORA_KINDS[archetype].disturbance;
}

export function needsWarmGround(archetype: TerrainPropArchetypeId): boolean {
  const kind = requireFloraKind(archetype);
  return kind.family === "surface" && kind.frostTender;
}

export function getTerrainPropWetlandAffinity(archetype: SurfacePropId): number {
  return FLORA_KINDS[archetype].wetland;
}

export function isTerrainGroundCover(archetype: TerrainPropArchetypeId): boolean {
  return getTerrainPropRole(archetype) === "groundcover";
}

export function isTerrainPropVisibleAtLod(archetype: TerrainPropArchetypeId, lod: TerrainPropLod): boolean {
  return lod === "near" || !isTerrainGroundCover(archetype);
}
