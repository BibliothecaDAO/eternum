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
    tones: ["#12203a", "#183875", "#357fa4"],
    glow: "#7effff",
  },
  "pearl-flats": { name: "Pearl flats", ground: "sand", tones: ["#27425d", "#5d95a6", "#a6e3de"], glow: "#98fff7" },
  frostfall: { name: "Frostfall", ground: "snow", tones: ["#77acd6", "#c1e5ef", "#f8ffff"], glow: "#b6ffff" },
  stillstone: { name: "Stillstone", ground: "rock", tones: ["#211d37", "#42325f", "#795491"], glow: "#b595ff" },
  rootweave: { name: "Rootweave", ground: "forest", tones: ["#272226", "#60402d", "#b4733b"], glow: "#ff9b41" },
  "glowcap-grove": {
    name: "Glowcap grove",
    ground: "grass",
    tones: ["#133739", "#357c60", "#9bc654"],
    glow: "#ceff70",
  },
  bloomvault: { name: "Bloomvault", ground: "forest", tones: ["#54203e", "#944878", "#f59ab5"], glow: "#ffc19c" },
  "amber-seep": { name: "Amber seep", ground: "ash", tones: ["#633323", "#bb6030", "#ffc39c"], glow: "#fff18d" },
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
