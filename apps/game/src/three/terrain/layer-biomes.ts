import { deepLandAt, type DeepBoard, type DeepLand, DEEP_LAND_TONES } from "./deep-lands";
import type { BiomeClimateConfig } from "@bibliothecadao/eternum";
import type { HexPosition } from "@bibliothecadao/types";

import { crackLands, gladeLands, landSeed, stepsFrom } from "./layer-lands";
import type { TerrainGround } from "./terrain-palette";

export type PersonalLayer = 1 | 2 | 3;

export const LAYER_BIOMES = {
  3: Object.keys(DEEP_LAND_TONES) as DeepLand[],
  1: ["glowcap-grove", "rootweave", "bloomvault", "amber-seep"],
  2: ["pearl-flats", "stillstone", "lantern-drift", "frostfall"],
} as const satisfies Record<PersonalLayer, readonly string[]>;

export function layerOfSurface(surface: unknown): PersonalLayer | null {
  if (surface === "deep") return 3;
  if (surface === 1) return 1;
  if (surface === 2 || surface === 3) return 2;
  return null;
}

export type LayerBiome = (typeof LAYER_BIOMES)[PersonalLayer][number];

type LayerBiomeLook = {
  name: string;
  ground: TerrainGround;
  tones: readonly [shadow: string, body: string, light: string];
  glow: string;
};

export const LAYER_BIOME_LOOKS = {
  coal: {
    name: "Still cinders",
    ground: "ash",
    tones: ["#24221f", DEEP_LAND_TONES.coal.rim, "#434141"],
    glow: "#000000",
  },
  fissures: {
    name: "Close cinders",
    ground: "ash",
    tones: ["#24221f", DEEP_LAND_TONES.fissures.rim, "#625e59"],
    glow: "#e25634",
  },
  cinder: {
    name: "Cinder beds",
    ground: "ash",
    tones: ["#24221f", DEEP_LAND_TONES.cinder.rim, "#625e59"],
    glow: "#e25634",
  },
  basalt: {
    name: "Basalt",
    ground: "rock",
    tones: ["#363736", DEEP_LAND_TONES.basalt.rim, "#888788"],
    glow: "#969798",
  },
  ash: { name: "Ash dunes", ground: "sand", tones: ["#686b6d", DEEP_LAND_TONES.ash.rim, "#b8bcbf"], glow: "#a9b0b3" },
  glass: {
    name: "Obsidian",
    ground: "rock",
    tones: ["#151719", DEEP_LAND_TONES.glass.rim, "#44484a"],
    glow: "#737678",
  },
  "lantern-drift": {
    name: "Lantern drift",
    ground: "forest",
    tones: ["#286073", "#4c98ab", "#87c6d1"],
    glow: "#9ad3e6",
  },
  "pearl-flats": { name: "Pearl flats", ground: "sand", tones: ["#6391a6", "#93bbc6", "#bbe0e6"], glow: "#b2d7e4" },
  frostfall: { name: "Frostfall", ground: "snow", tones: ["#a1bed0", "#c3dfe4", "#d8e7eb"], glow: "#bcddeb" },
  stillstone: { name: "Stillstone", ground: "rock", tones: ["#315a71", "#477e96", "#79aab9"], glow: "#9ad9ef" },
  rootweave: { name: "Rootweave", ground: "forest", tones: ["#754337", "#ab7059", "#b88265"], glow: "#e39c6c" },
  "glowcap-grove": {
    name: "Glowcap grove",
    ground: "grass",
    tones: ["#b79c81", "#dcc6a9", "#f4e6d2"],
    glow: "#f9d6ac",
  },
  bloomvault: { name: "Bloomvault", ground: "forest", tones: ["#934f51", "#d78d88", "#dc9c96"], glow: "#f4aa92" },
  "amber-seep": { name: "Amber seep", ground: "ash", tones: ["#a97143", "#c49459", "#eac88c"], glow: "#ffd485" },
} as const satisfies Record<LayerBiome, LayerBiomeLook>;

export const EVERY_LAYER_BIOME: readonly LayerBiome[] = [...LAYER_BIOMES[1], ...LAYER_BIOMES[2], ...LAYER_BIOMES[3]];

export type LayerClimate = BiomeClimateConfig & { layerCentre?: HexPosition; deepBoard?: DeepBoard | null };

const LANDS_OF_LAYER = { 1: gladeLands, 2: crackLands } as const satisfies Record<1 | 2, unknown>;
const drawnLands = new Map<PersonalLayer, { seed: number; landAt: ReturnType<typeof gladeLands> }>();

export function layerBiomeAt(layer: PersonalLayer, col: number, row: number, climate: LayerClimate): LayerBiome {
  if (layer === 3) {
    if (!climate.deepBoard) throw new Error("The Deep needs its board");
    return deepLandAt({ col, row }, climate.deepBoard);
  }
  const centre = climate.layerCentre;
  if (!centre) throw new Error("The lands of the Veil and the Hollow need the centre of their map");
  const land = landsOf(layer, centre, climate)(stepsFrom(centre, { col, row }));
  return LAYER_BIOMES[layer][land];
}

function landsOf(layer: 1 | 2, centre: HexPosition, climate: BiomeClimateConfig) {
  const seed = landSeed(centre.col, centre.row, climate.elevation_seed ?? 0, climate.moisture_seed ?? 0, layer);
  const drawn = drawnLands.get(layer);
  if (drawn?.seed === seed) return drawn.landAt;
  const landAt = LANDS_OF_LAYER[layer](seed);
  drawnLands.set(layer, { seed, landAt });
  return landAt;
}
