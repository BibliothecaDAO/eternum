import { placeDeepFloor } from "@/three/terrain/deep-floor-material";
import { getWorldPositionForHex } from "@/three/utils";
import { DEEP_RULES, deepRingRates } from "../../../../../packages/core/src/test-support/deep-rules";
import { deepBoard } from "@/three/terrain/deep-lands";
import {
  sharedWords,
  BiomeType,
  LAYER_PLACES,
  StructureType,
  TROOP_TIERS,
  TroopType,
  deepSites,
  structureName,
  type LayerPlace,
  type MapLayer,
  type TroopTier,
} from "@bibliothecadao/types";
import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { MAP_SITES, type MapSiteKind } from "@/config/map-sites";
import type { LabLight } from "@/three/debug/lab-world";
import { WeatherType } from "@/three/managers/weather-manager";
import { getStructureModelPaths } from "@/three/constants/scene-constants";
import { FRONTIER_BEAST_SPECIES } from "@/three/structures/frontier-beast";
import { HYPERSTRUCTURE_MODEL_PATH } from "@/three/structures/hyperstructure-design";
import { REALM_ASSETS } from "@/three/structures/realm-design";
import { SPIRE_LAYER_VARIANTS, spireLayerLabel, type SpireLayerVariant } from "@/three/structures/spire-layer";
import type { TerrainCellInput, TerrainPageRequest } from "@/three/terrain/terrain-types";

interface BiomesLabLayer {
  depth: MapLayer;
  name: string;
  place: LayerPlace | null;
}

export const BIOMES_LAB_LAYERS: readonly BiomesLabLayer[] = sharedWords.layerNames.map((name, depth) => ({
  depth: depth as MapLayer,
  name,
  place: LAYER_PLACES[depth as MapLayer],
}));

export const BIOMES_LAB_BIOMES: readonly BiomeType[] = Object.values(BiomeType).filter(
  (biome) => biome !== BiomeType.None,
);

interface BiomesLabTroop {
  category: TroopType;
  tier: TroopTier;
}

export const BIOMES_LAB_TROOPS: readonly BiomesLabTroop[] = Object.values(TroopType).flatMap((category) =>
  TROOP_TIERS.map((tier) => ({ category, tier })),
);

export const BIOMES_LAB_BEASTS = FRONTIER_BEAST_SPECIES;

export type BiomesLabStructure =
  | { id: string; label: string; kind: "model"; path: string; name: string }
  | { id: string; label: string; kind: "hyperstructure" }
  | { id: string; label: string; kind: "site"; site: MapSiteKind }
  | { id: string; label: string; kind: "deep"; site: (typeof deepSites)[number] }
  | { id: string; label: string; kind: "spire"; layer: SpireLayerVariant };

const realmPaths = new Set(REALM_ASSETS.map((asset) => asset.path));
const fileOf = (path: string) =>
  path
    .split(/[/:]/)
    .at(-1)!
    .replace(/\.glb$/, "");

const modelStructures = (Object.entries(getStructureModelPaths()) as [string, string[]][]).flatMap(([key, paths]) => {
  const type = Number(key) as StructureType;
  return paths
    .filter((path) => !realmPaths.has(path) && path !== HYPERSTRUCTURE_MODEL_PATH)
    .map((path) => ({ type, path }));
});

export const BIOMES_LAB_STRUCTURES: readonly BiomesLabStructure[] = [
  ...REALM_ASSETS.map((asset) => ({
    id: asset.id,
    label: asset.label,
    kind: "model" as const,
    path: asset.path,
    name: asset.label,
  })),
  ...[...new Map(modelStructures.map((entry) => [entry.path, entry])).values()].map(({ type, path }) => ({
    id: path,
    label: `${structureName(type)} · ${fileOf(path)}`,
    kind: "model" as const,
    path,
    name: structureName(type),
  })),
  { id: "hyperstructure", label: structureName(StructureType.Hyperstructure), kind: "hyperstructure" },
  ...MAP_SITES.map(({ kind }) => ({ id: `site-${kind}`, label: kind, kind: "site" as const, site: kind })),
  ...deepSites.map((site) => ({ id: `deep-${site.key}`, label: site.name, kind: "deep" as const, site })),
  ...SPIRE_LAYER_VARIANTS.map((layer) => ({
    id: `spire-${layer}`,
    label: `Spire · ${spireLayerLabel(layer)}`,
    kind: "spire" as const,
    layer,
  })),
];

export const BIOMES_LAB_TIMES = { noon: 42, dusk: 65, night: 0 } as const;
export type BiomesLabTime = keyof typeof BIOMES_LAB_TIMES;
export type BiomesLabCamera = "map" | "ground";

export interface BiomesLabSettings {
  layer: MapLayer;
  biome: BiomeType | "all";
  armies: boolean;
  beasts: boolean;
  structures: boolean;
  time: BiomesLabTime;
  storm: boolean;
  mist: boolean;
  grid: boolean;
  check: boolean;
  camera: BiomesLabCamera;
}

export const DEFAULT_BIOMES_LAB_SETTINGS: BiomesLabSettings = {
  layer: 0,
  biome: "all",
  armies: false,
  beasts: false,
  structures: false,
  time: "noon",
  storm: false,
  mist: false,
  grid: false,
  check: false,
  camera: "map",
};

const TOGGLES = ["armies", "beasts", "structures", "storm", "mist", "grid", "check"] as const;

export function readBiomesLabSettings(search: URLSearchParams): BiomesLabSettings {
  const layer = Number(search.get("layer"));
  const biome = search.get("biome");
  const time = search.get("time");
  const settings: BiomesLabSettings = {
    ...DEFAULT_BIOMES_LAB_SETTINGS,
    layer: BIOMES_LAB_LAYERS.some((entry) => entry.depth === layer) ? (layer as MapLayer) : 0,
    biome: BIOMES_LAB_BIOMES.find((entry) => entry === biome) ?? "all",
    time: time !== null && Object.hasOwn(BIOMES_LAB_TIMES, time) ? (time as BiomesLabTime) : "noon",
    camera: search.get("camera") === "ground" ? "ground" : "map",
  };
  for (const toggle of TOGGLES) settings[toggle] = search.get(toggle) === "1";
  return settings;
}

export function writeBiomesLabSettings(settings: BiomesLabSettings): URLSearchParams {
  const search = new URLSearchParams();
  if (settings.layer !== DEFAULT_BIOMES_LAB_SETTINGS.layer) search.set("layer", String(settings.layer));
  if (settings.biome !== DEFAULT_BIOMES_LAB_SETTINGS.biome) search.set("biome", settings.biome);
  if (settings.time !== DEFAULT_BIOMES_LAB_SETTINGS.time) search.set("time", settings.time);
  if (settings.camera !== DEFAULT_BIOMES_LAB_SETTINGS.camera) search.set("camera", settings.camera);
  for (const toggle of TOGGLES) if (settings[toggle]) search.set(toggle, "1");
  return search;
}

export const biomesLabLight = (settings: BiomesLabSettings): LabLight => ({
  cycleProgress: BIOMES_LAB_TIMES[settings.time],
  place: BIOMES_LAB_LAYERS[settings.layer].place,
  weather: settings.storm ? WeatherType.STORM : WeatherType.SUNNY,
  grid: settings.grid,
  sunFrom: null,
});

export interface HeightPlaneSample {
  label: string;
  baseY: number;
  groundYs: readonly number[];
}

export interface HeightPlaneVerdict {
  pass: boolean;
  checked: number;
  worst: { label: string; clearance: number } | null;
}

const HEIGHT_PLANE_TOLERANCE = 0.05;

export function judgeHeightPlane(samples: readonly HeightPlaneSample[]): HeightPlaneVerdict {
  let worst: HeightPlaneVerdict["worst"] = null;
  for (const sample of samples) {
    const clearance = sample.baseY - Math.max(...sample.groundYs);
    if (!worst || clearance < worst.clearance) worst = { label: sample.label, clearance };
  }
  return { pass: !worst || worst.clearance >= -HEIGHT_PLANE_TOLERANCE, checked: samples.length, worst };
}

const GRID = { cols: 15, rows: 7 };
const BIOME_BLOCK = 5;
const BIOME_BLOCKS_PER_ROW = 6;

export function biomesLabBiomeAt(biome: BiomesLabSettings["biome"], col: number, row: number): BiomeType {
  if (biome !== "all") return biome;
  const block =
    Math.floor((col + GRID.cols) / BIOME_BLOCK) + BIOME_BLOCKS_PER_ROW * Math.floor((row + GRID.rows) / BIOME_BLOCK);
  return BIOMES_LAB_BIOMES[((block % BIOMES_LAB_BIOMES.length) + BIOMES_LAB_BIOMES.length) % BIOMES_LAB_BIOMES.length];
}

function surfaceOfLayer(layer: MapLayer): Pick<TerrainCellInput, "surfacePresentation" | "deepZone"> {
  if (layer === 0) return {};
  if (layer === 3) return { surfacePresentation: "deep", deepZone: "field" };
  return { surfacePresentation: layer };
}

const LAB_DEEP_SIZE = 1;

export function placeBiomesLabFloor(request: TerrainPageRequest) {
  const board = request.climate.deepBoard;
  if (board) placeDeepFloor(getWorldPositionForHex(board.centre), DEEP_RULES, LAB_DEEP_SIZE);
}

export function biomesLabTerrainRequest(settings: BiomesLabSettings): TerrainPageRequest {
  const cells: TerrainCellInput[] = [];
  const halo: TerrainCellInput[] = [];
  const surface = surfaceOfLayer(settings.layer);
  const layerCentre = { col: 0, row: 0 };
  const size = LAB_DEEP_SIZE;
  const board =
    surface.surfacePresentation === "deep"
      ? deepBoard(layerCentre, DEEP_RULES, size, (ring) => BigInt(deepRingRates(size, ring).poison))
      : null;
  for (let row = -GRID.rows - 1; row <= GRID.rows + 1; row++) {
    for (let col = -GRID.cols - 1; col <= GRID.cols + 1; col++) {
      const biome = biomesLabBiomeAt(settings.biome, col, row);
      const inside = Math.abs(col) <= GRID.cols && Math.abs(row) <= GRID.rows;
      const border = Math.abs(col) >= GRID.cols - 1 || Math.abs(row) >= GRID.rows - 1;
      const explored = !(settings.mist && border);
      const cell = { col, row, biome: explored ? biome : null, previewBiome: biome, occupied: false };
      (inside ? cells : halo).push({ ...cell, ...surface });
    }
  }
  return {
    cells,
    halo,
    climate: { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991, layerCentre, deepBoard: board },
    mapCenter: 0,
    pageKey: `biomes-lab:${settings.layer}:${settings.biome}:${settings.mist}`,
    roadSegments: [],
    settlementAnchors: [],
  };
}

export interface BiomesLabSlot {
  col: number;
  row: number;
}

interface BiomesLabBand {
  firstRow: number;
  rowStep: 1 | -1;
  colStep: number;
}

const BAND_HALF_WIDTH = 12;

export const BIOMES_LAB_BANDS = {
  armies: { firstRow: -5, rowStep: -1, colStep: 4 },
  beasts: { firstRow: -1, rowStep: -1, colStep: 1 },
  structures: { firstRow: 1, rowStep: 1, colStep: 3 },
} as const satisfies Record<"armies" | "beasts" | "structures", BiomesLabBand>;

export function biomesLabSlots(count: number, band: BiomesLabBand): BiomesLabSlot[] {
  const perRow = Math.floor((2 * BAND_HALF_WIDTH) / band.colStep) + 1;
  return Array.from({ length: count }, (_, index) => ({
    col: -BAND_HALF_WIDTH + (index % perRow) * band.colStep,
    row: band.firstRow + band.rowStep * Math.floor(index / perRow),
  }));
}
