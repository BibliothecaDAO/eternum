import { BiomeType } from "@bibliothecadao/types/terrain";

export const BIOME_GROUND_TONES = {
  [BiomeType.Underground]: ["#262021", "#393131", "#4d4444"],
  [BiomeType.None]: ["#232724", "#303530", "#3f4640"],
  [BiomeType.DeepOcean]: ["#172c4b", "#214670", "#2f5c8c"],
  [BiomeType.Ocean]: ["#206777", "#368995", "#4fa6b0"],
  [BiomeType.Beach]: ["#cfac68", "#f0d79e", "#fcebbd"],
  [BiomeType.Scorched]: ["#372627", "#59403b", "#815a46"],
  [BiomeType.Bare]: ["#565258", "#867c77", "#b5a39a"],
  [BiomeType.Tundra]: ["#75795b", "#a4a77d", "#d1c39c"],
  [BiomeType.Snow]: ["#b1bfd0", "#dce9f1", "#fff7ec"],
  [BiomeType.TemperateDesert]: ["#934629", "#c87845", "#ecab6d"],
  [BiomeType.Shrubland]: ["#797838", "#a79f55", "#c4be65"],
  [BiomeType.Taiga]: ["#393541", "#505e52", "#909f91"],
  [BiomeType.Grassland]: ["#62823c", "#9dc04b", "#d0d966"],
  [BiomeType.TemperateDeciduousForest]: ["#385c25", "#639431", "#a1b53f"],
  [BiomeType.TemperateRainForest]: ["#152f17", "#18652c", "#68b725"],
  [BiomeType.SubtropicalDesert]: ["#bd7538", "#e4b05d", "#f5d382"],
  [BiomeType.TropicalSeasonalForest]: ["#556629", "#93a131", "#bbbb49"],
  [BiomeType.TropicalRainForest]: ["#163b24", "#238842", "#67b23b"],
} satisfies Record<BiomeType, [shadow: string, body: string, light: string]>;
