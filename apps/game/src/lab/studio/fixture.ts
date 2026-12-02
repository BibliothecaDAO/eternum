import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, BuildingType, StructureType, aspects } from "@bibliothecadao/types";

import { frontierPaintedBuildingPath, tieredBuildingFamily } from "@/three/structures/frontier-painted-buildings";
import { REALM_BUILDING_TIERS } from "@/three/structures/realm-building-kit";
import { terrainNeighborCoordinates } from "@/three/terrain/terrain-coordinates";
import type { TerrainCellInput, TerrainPageRequest } from "@/three/terrain/terrain-types";

type Hex = { col: number; row: number };

const MARCH_HEXES = 10;
const MARCH_RANKS = [14, 15, 16];
const MARCH_FILES = [2, 1, 0, -1];
const MUSTER_HEXES = 5;
const FACE_OFF_REACH = 2;
const FACE_OFF_HEXES = 2;

const BUILDING_ROW = 8;
const FIRST_BUILDING_COL = -2;

const topTierOf = (type: BuildingType): number =>
  tieredBuildingFamily(type) ? REALM_BUILDING_TIERS.at(-1)! : REALM_BUILDING_TIERS[0];

export const STUDIO_BUILDING_PATHS = [
  ...new Set(
    Object.values(BuildingType)
      .filter((type): type is BuildingType => typeof type === "number")
      .flatMap((type) => frontierPaintedBuildingPath(type, topTierOf(type)) ?? []),
  ),
];

interface LandExtent {
  colFrom: number;
  rowFrom: number;
  columns: number;
  rows: number;
}
const LAND: LandExtent = { colFrom: -8, rowFrom: -12, columns: 42, rows: 36 };

export const isOnLand = ({ col, row }: Hex): boolean =>
  col >= LAND.colFrom && col < LAND.colFrom + LAND.columns && row >= LAND.rowFrom && row < LAND.rowFrom + LAND.rows;

export const STUDIO_PLACES = (() => {
  const realm = { col: 7, row: 5 };
  const battleLine = [10, 11, 12, 13, 14].map((row) => ({ attacker: { col: 13, row }, defender: { col: 14, row } }));
  const centre = battleLine[2]!;
  const castles = aspects.map((_, index) => ({ col: 1 + index * 3, row: 17 }));
  const banner = { col: 22, row: 9 };
  const musters = terrainNeighborCoordinates(banner.col, banner.row)
    .filter(({ col, row }) => !(row === banner.row && col > banner.col))
    .map((goal) =>
      Array.from({ length: MUSTER_HEXES + 1 }, (_, step) => ({ col: goal.col - MUSTER_HEXES + step, row: goal.row })),
    );
  const faceOff = { col: 22, row: 16 };
  const sides = [
    { col: -1, row: 0 },
    { col: 1, row: 0 },
    { col: 0, row: -1 },
    { col: 0, row: 1 },
  ] as const;
  const rivals = aspects.map((_, index) => {
    const side = sides[index]!;
    const across = { col: side.row === 0 ? 0 : 1, row: side.row === 0 ? 1 : 0 };
    return [-1, 0, 1].map((rank) =>
      Array.from({ length: FACE_OFF_HEXES + 1 }, (_, step) => {
        const out = FACE_OFF_REACH + FACE_OFF_HEXES - step;
        return {
          col: faceOff.col + side.col * out + across.col * rank,
          row: faceOff.row + side.row * out + across.row * rank,
        };
      }),
    );
  });
  const routes = MARCH_RANKS.flatMap((row) =>
    MARCH_FILES.map((col) => Array.from({ length: MARCH_HEXES + 1 }, (_, step) => ({ col: col + step, row }))),
  );
  const columnCentre = routes[Math.floor(routes.length / 2)]!;
  const buildings = STUDIO_BUILDING_PATHS.map((_, index) => ({
    col: FIRST_BUILDING_COL + index * 2,
    row: BUILDING_ROW,
  }));
  return {
    realm,
    guards: terrainNeighborCoordinates(realm.col, realm.row),
    hyperstructure: { col: 17, row: 6 },
    king: { col: realm.col, row: realm.row + 4 },
    attacker: centre.attacker,
    defender: centre.defender,
    battleLine,
    castles,
    firstCastle: castles[0]!,
    lastCastle: castles.at(-1)!,
    columnFrom: columnCentre[0]!,
    columnTo: columnCentre.at(-1)!,
    routes,
    buildings,
    firstBuilding: buildings[0]!,
    lastBuilding: buildings.at(-1)!,
    banner,
    musters,
    faceOff,
    rivals,
  };
})();

export type StudioPlace = Exclude<
  keyof typeof STUDIO_PLACES,
  "guards" | "battleLine" | "castles" | "routes" | "musters" | "buildings" | "rivals"
>;

export function createStudioTerrainRequest(): TerrainPageRequest {
  const occupied = new Set(
    [
      STUDIO_PLACES.realm,
      STUDIO_PLACES.hyperstructure,
      STUDIO_PLACES.king,
      ...STUDIO_PLACES.battleLine.flatMap(({ attacker, defender }) => [attacker, defender]),
      ...STUDIO_PLACES.castles,
      ...STUDIO_PLACES.routes.flat(),
      ...STUDIO_PLACES.buildings,
      STUDIO_PLACES.banner,
      ...STUDIO_PLACES.musters.flat(),
      ...STUDIO_PLACES.rivals.flat(2),
    ].map(hexKey),
  );
  const cells: TerrainCellInput[] = Array.from({ length: LAND.columns * LAND.rows }, (_, index) => {
    const hex = { col: LAND.colFrom + (index % LAND.columns), row: LAND.rowFrom + Math.floor(index / LAND.columns) };
    const biome = studioBiomeAt(hex);
    return {
      ...hex,
      biome,
      previewBiome: biome,
      explored: true,
      occupied: occupied.has(hexKey(hex)),
    };
  });
  return {
    cells,
    climate: { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 },
    halo: [],
    mapCenter: 0,
    pageKey: "lab-studio",
    roadSegments: [],
    settlementAnchors: [
      { ...STUDIO_PLACES.realm, level: 1, structureId: "studio-realm", structureType: StructureType.Realm },
    ],
    strictBiomeParity: false,
    subdivisions: 3,
  };
}

export function studioBiomeAt({ col, row }: Hex): BiomeType {
  const x = col + Math.sin(row * 0.61) * 1.1;
  const y = row + Math.sin(col * 0.47) * 0.9;
  if (Math.hypot(x - 7, y - 5) < 3.6) return BiomeType.Grassland;
  if (Math.hypot(x - 17, y - 6) < 2.4) return BiomeType.TemperateDesert;
  const { faceOff } = STUDIO_PLACES;
  if (Math.hypot(col - faceOff.col, row - faceOff.row) < 6) return BiomeType.Grassland;
  if (x > 19 || y < 2) return BiomeType.Taiga;
  if (Math.hypot(x - 13.5, y - 12) < 4.5) return BiomeType.Grassland;
  if (Math.abs(x - 5.5) < 7 && Math.abs(y - 17) < 3.5) return BiomeType.Grassland;
  return BiomeType.TemperateDeciduousForest;
}

const hexKey = ({ col, row }: Hex) => `${col}:${row}`;
