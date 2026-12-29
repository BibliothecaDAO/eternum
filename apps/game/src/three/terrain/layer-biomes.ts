import type { BiomeClimateConfig } from "@bibliothecadao/eternum";
import type { HexPosition } from "@bibliothecadao/types";

import { crackLands, gladeLands, landSeed, stepsFrom } from "./layer-lands";
import type { TerrainGround } from "./terrain-palette";

export type PersonalLayer = 1 | 2;

export const LAYER_BIOMES = {
  1: ["glowcap-grove", "rootweave", "bloomvault", "amber-seep"],
  2: ["pearl-flats", "stillstone", "lantern-drift", "frostfall"],
} as const satisfies Record<PersonalLayer, readonly string[]>;

export function layerOfSurface(surface: unknown): PersonalLayer | null {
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
  "lantern-drift": {
    name: "Lantern drift",
    ground: "forest",
    tones: ["#1f3346", "#2f4a63", "#4a6a86"],
    glow: "#b9c8ff",
  },
  "pearl-flats": { name: "Pearl flats", ground: "sand", tones: ["#3e5c78", "#5f82a3", "#8cb0cf"], glow: "#c8d4ff" },
  frostfall: { name: "Frostfall", ground: "snow", tones: ["#5d7fa6", "#86a7cc", "#b9d3ee"], glow: "#c8d4ff" },
  stillstone: { name: "Stillstone", ground: "rock", tones: ["#26304a", "#3a4766", "#56658a"], glow: "#a9b4ff" },
  rootweave: { name: "Rootweave", ground: "forest", tones: ["#3a2c1e", "#56412a", "#76603c"], glow: "#ffb84d" },
  "glowcap-grove": {
    name: "Glowcap grove",
    ground: "grass",
    tones: ["#4f5a26", "#6f7c33", "#929f47"],
    glow: "#ffb84d",
  },
  bloomvault: { name: "Bloomvault", ground: "forest", tones: ["#4a2e52", "#6a4574", "#8d6597"], glow: "#c97fdc" },
  "amber-seep": { name: "Amber seep", ground: "ash", tones: ["#4a3020", "#6e4a2e", "#93693f"], glow: "#ffc061" },
} as const satisfies Record<LayerBiome, LayerBiomeLook>;

export const EVERY_LAYER_BIOME: readonly LayerBiome[] = [...LAYER_BIOMES[1], ...LAYER_BIOMES[2]];

export type LayerClimate = BiomeClimateConfig & { layerCentre?: HexPosition };

const LANDS_OF_LAYER = { 1: gladeLands, 2: crackLands } as const satisfies Record<PersonalLayer, unknown>;
const drawnLands = new Map<PersonalLayer, { seed: number; landAt: ReturnType<typeof gladeLands> }>();

export function layerBiomeAt(layer: PersonalLayer, col: number, row: number, climate: LayerClimate): LayerBiome {
  const centre = climate.layerCentre;
  if (!centre) throw new Error("The lands of the Veil and the Hollow need the centre of their map");
  const land = landsOf(layer, centre, climate)(stepsFrom(centre, { col, row }));
  return LAYER_BIOMES[layer][land];
}

function landsOf(layer: PersonalLayer, centre: HexPosition, climate: BiomeClimateConfig) {
  const seed = landSeed(centre.col, centre.row, climate.elevation_seed ?? 0, climate.moisture_seed ?? 0, layer);
  const drawn = drawnLands.get(layer);
  if (drawn?.seed === seed) return drawn.landAt;
  const landAt = LANDS_OF_LAYER[layer](seed);
  drawnLands.set(layer, { seed, landAt });
  return landAt;
}
