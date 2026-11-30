import { BiomeType } from "@bibliothecadao/types/terrain";

export type TerrainBlanketKind = "snow" | "dunes" | "beach" | "rock" | "crag" | "earth";

interface GroundDressing {
  blades: number;
  bladeHeight: number;
  leaves: number;
  leafTint: string;
  stones: number;
  stoneTones: BiomeType;
  blanket: "none" | TerrainBlanketKind;
}

export const GROUND_WIND = { x: 0.8, z: 0.6 } as const;
export const GROUND_EMBER = [2.8, 0.75, 0.12] as const;

const BARE: GroundDressing = {
  blades: 0,
  bladeHeight: 0,
  leaves: 0,
  leafTint: "#000000",
  stones: 0,
  stoneTones: BiomeType.Bare,
  blanket: "none",
};
const dressed = (dressing: Partial<GroundDressing>): GroundDressing => ({ ...BARE, ...dressing });

export const TERRAIN_DRESSING = {
  [BiomeType.Underground]: BARE,
  [BiomeType.None]: BARE,
  [BiomeType.DeepOcean]: BARE,
  [BiomeType.Ocean]: BARE,
  [BiomeType.Beach]: dressed({ blanket: "beach", stones: 0 }),
  [BiomeType.Scorched]: dressed({ blanket: "rock", stones: 7, stoneTones: BiomeType.Scorched }),
  [BiomeType.Bare]: dressed({ blanket: "crag", stones: 5, blades: 10, bladeHeight: 0.1 }),
  [BiomeType.Tundra]: dressed({ blades: 40, bladeHeight: 0.11, stones: 4 }),
  [BiomeType.Snow]: dressed({ blanket: "snow" }),
  [BiomeType.TemperateDesert]: dressed({
    blanket: "earth",
    stones: 5,
    stoneTones: BiomeType.TemperateDesert,
    blades: 16,
    bladeHeight: 0.12,
  }),
  [BiomeType.Shrubland]: dressed({ blades: 100, bladeHeight: 0.17, stones: 0 }),
  [BiomeType.Taiga]: dressed({ blades: 40, bladeHeight: 0.12, leaves: 60, leafTint: "#5a4326" }),
  [BiomeType.Grassland]: dressed({ blades: 140, bladeHeight: 0.2 }),
  [BiomeType.TemperateDeciduousForest]: dressed({ blades: 50, bladeHeight: 0.14, leaves: 120, leafTint: "#b8621c" }),
  [BiomeType.TemperateRainForest]: dressed({ blades: 65, bladeHeight: 0.16, leaves: 80, leafTint: "#4a5a2a" }),
  [BiomeType.SubtropicalDesert]: dressed({ blanket: "dunes", stones: 0 }),
  [BiomeType.TropicalSeasonalForest]: dressed({ blades: 50, bladeHeight: 0.15, leaves: 110, leafTint: "#c08a2a" }),
  [BiomeType.TropicalRainForest]: dressed({ blades: 75, bladeHeight: 0.18, leaves: 80, leafTint: "#3c5a24" }),
} satisfies Record<BiomeType, GroundDressing>;
