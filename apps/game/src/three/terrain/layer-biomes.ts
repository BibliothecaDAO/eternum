import type { BiomeClimateConfig } from "@bibliothecadao/eternum";
import { TerrainNoise } from "./terrain-noise";
import type { TerrainGround } from "./terrain-palette";

export type PersonalLayer = 1 | 2;

export const LAYER_BIOMES = {
  1: ["rootweave", "glowcap-grove", "bloomvault", "amber-seep"],
  2: ["lantern-drift", "pearl-flats", "frostfall", "stillstone"],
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

const ZONE_HEXES = 5;
const fields = new Map<string, TerrainNoise>();

export function layerBiomeAt(layer: PersonalLayer, col: number, row: number, climate: BiomeClimateConfig): LayerBiome {
  const seeds = `${climate.elevation_seed ?? 0}:${climate.moisture_seed ?? 0}`;
  let field = fields.get(seeds);
  if (!field) {
    field = new TerrainNoise(climate.elevation_seed ?? 0, climate.moisture_seed ?? 0);
    fields.set(seeds, field);
  }
  const drift = field.sample(col / ZONE_HEXES, row / ZONE_HEXES, `layer-${layer}-drift`);
  const chill = field.sample(col / ZONE_HEXES, row / ZONE_HEXES, `layer-${layer}-chill`);
  return LAYER_BIOMES[layer][(drift > 0.5 ? 1 : 0) + (chill > 0.5 ? 2 : 0)];
}
