import { BiomeType, BiomeTypeToId } from "../../../packages/types/src/constants";

const OPEN_END = 65_535;

type LandBand = { coolerThan: number; lands: [drierThan: number, land: BiomeType][] };

const bands: LandBand[] = [
  {
    coolerThan: 2_000,
    lands: [
      [4_000, BiomeType.Tundra],
      [OPEN_END, BiomeType.Snow],
    ],
  },
  {
    coolerThan: 3_200,
    lands: [
      [3_000, BiomeType.Bare],
      [6_200, BiomeType.Tundra],
      [OPEN_END, BiomeType.Taiga],
    ],
  },
  {
    coolerThan: 4_600,
    lands: [
      [3_000, BiomeType.Bare],
      [4_200, BiomeType.Shrubland],
      [OPEN_END, BiomeType.Taiga],
    ],
  },
  {
    coolerThan: 6_600,
    lands: [
      [2_800, BiomeType.TemperateDesert],
      [3_800, BiomeType.Shrubland],
      [4_800, BiomeType.Grassland],
      [6_200, BiomeType.TemperateDeciduousForest],
      [OPEN_END, BiomeType.TemperateRainForest],
    ],
  },
  {
    coolerThan: OPEN_END,
    lands: [
      [2_000, BiomeType.Scorched],
      [3_400, BiomeType.SubtropicalDesert],
      [4_600, BiomeType.Grassland],
      [6_200, BiomeType.TropicalSeasonalForest],
      [OPEN_END, BiomeType.TropicalRainForest],
    ],
  },
];

const dayKinds = {
  coldNorth: { warmth: 3_800, cooling: 4_400, wetness: 4_800, rain: 1_600, sea: 1_600 },
  dryCoast: { warmth: 7_600, cooling: 3_000, wetness: 3_200, rain: 2_400, sea: 2_000 },
  woodland: { warmth: 5_400, cooling: 2_700, wetness: 5_500, rain: 1_600, sea: 1_200 },
  wetCoast: { warmth: 7_500, cooling: 2_600, wetness: 5_600, rain: 2_600, sea: 2_000 },
};

export const surfaceLand = {
  numbers: {
    first_day: 124_871,
    ground: 800,
    shore_drop: 20_000,
    shore_from: 18,
    realm_lift: 10_000,
    realm_reach: 6,
    deep_ocean: 1_700,
    ocean: 2_600,
    beach: 3_800,
  },
  kinds: Object.values(dayKinds),
  steps: bands.flatMap(({ coolerThan, lands }) =>
    lands.map(([drierThan, land]) => ({
      cooler_than: coolerThan,
      drier_than: drierThan,
      land: BiomeTypeToId[land],
    })),
  ),
};
