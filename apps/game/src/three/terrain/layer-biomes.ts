import { terrainCellKey } from "./terrain-coordinates";
import { expeditionCenter } from "@bibliothecadao/eternum/expeditions";
import { getHexDistance, getHexesWithinRadius, getNeighborHexes } from "@bibliothecadao/types";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { nativeRingConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import type { BiomeClimateConfig } from "@bibliothecadao/eternum";
import { TerrainNoise } from "./terrain-noise";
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
    tones: ["#6d849e", "#819eb9", "#9fbcd0"],
    glow: "#9ad3e6",
  },
  "pearl-flats": { name: "Pearl flats", ground: "sand", tones: ["#7488a0", "#92abc0", "#a8bdcc"], glow: "#b2d7e4" },
  frostfall: { name: "Frostfall", ground: "snow", tones: ["#a1bed0", "#bcd5de", "#d8e7eb"], glow: "#bcddeb" },
  stillstone: { name: "Stillstone", ground: "rock", tones: ["#596382", "#727995", "#9299b4"], glow: "#b6b1db" },
  rootweave: { name: "Rootweave", ground: "forest", tones: ["#694752", "#805458", "#9d7170"], glow: "#c68a66" },
  "glowcap-grove": {
    name: "Glowcap grove",
    ground: "grass",
    tones: ["#735565", "#946e79", "#ab8990"],
    glow: "#e3bcac",
  },
  bloomvault: { name: "Bloomvault", ground: "forest", tones: ["#805052", "#9e6462", "#b27b73"], glow: "#d6a29a" },
  "amber-seep": { name: "Amber seep", ground: "ash", tones: ["#9f685c", "#b77d67", "#c79277"], glow: "#e7b38c" },
} as const satisfies Record<LayerBiome, LayerBiomeLook>;

export const EVERY_LAYER_BIOME: readonly LayerBiome[] = [...LAYER_BIOMES[1], ...LAYER_BIOMES[2]];

const width = nativeRingConstants.RING_WIDTH_STEPS;
const reach = nativeRingConstants.RING_COUNT * width;
type Tile = { col: number; row: number };
const fields = new Map<PersonalLayer, { key: string; land: Map<string, LayerBiome> }>();

function growLayer(layer: PersonalLayer, centre: Tile, climate: BiomeClimateConfig) {
  const noise = new TerrainNoise(climate.elevation_seed ?? 0, climate.moisture_seed ?? 0);
  const family = LAYER_BIOMES[layer];
  const tiles = [centre, ...getHexesWithinRadius(centre.col, centre.row, reach)];
  const land = new Map<string, LayerBiome>();
  for (const tile of tiles) {
    const { col, row } = tile;
    const radius = getHexDistance(tile, centre);
    const growth = noise.sample(col / 5, row / 5, `layer-${layer}-growth`) - 0.5;
    const heat = noise.sample(col / 10, row / 10, `layer-${layer}-heat`) - 0.5;
    const drift = Math.min(2, radius / 2);
    const inward = reach - radius + Math.max(-drift, Math.min(drift, growth * 4.5 + heat * 2.5));
    const band = Math.floor((inward + width / 2) / width);
    land.set(terrainCellKey(tile.col, tile.row), family[band]!);
  }
  for (const tile of tiles) {
    const cell = terrainCellKey(tile.col, tile.row);
    const around = getNeighborHexes(tile.col, tile.row).map((n) => land.get(terrainCellKey(n.col, n.row)) ?? family[0]);
    if (!around.includes(land.get(cell)!)) {
      const neighbour = around.find((b) => around.indexOf(b) !== around.lastIndexOf(b))!;
      land.set(cell, neighbour);
    }
  }
  return land;
}

export function layerBiomeAt(layer: PersonalLayer, col: number, row: number, climate: BiomeClimateConfig): LayerBiome {
  const tile = { col, row };
  const centre = expeditionCenter(release.definition.settlement, tile);
  if (getHexDistance(tile, centre) >= reach) return LAYER_BIOMES[layer][0];
  const key = [centre.col, centre.row, climate.elevation_seed, climate.moisture_seed].join("/");
  let field = fields.get(layer);
  if (field?.key !== key) {
    field = { key, land: growLayer(layer, centre, climate) };
    fields.set(layer, field);
  }
  return field.land.get(terrainCellKey(tile.col, tile.row))!;
}
