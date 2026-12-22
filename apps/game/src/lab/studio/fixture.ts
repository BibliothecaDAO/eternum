import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, BuildingType, StructureType, aspects } from "@bibliothecadao/types";

import { frontierPaintedBuildingPath, tieredBuildingFamily } from "@/three/structures/frontier-painted-buildings";
import { BASE_REALM_ASSETS } from "@/three/structures/base-realm-kit";
import { REALM_BUILDING_TIERS } from "@/three/structures/realm-building-kit";
import { STARKNET_REALM_KIT_PATHS } from "@/three/structures/starknet-realm-kit";
import { terrainHexToWorld, terrainNeighborCoordinates } from "@/three/terrain/terrain-coordinates";
import type { TerrainCellInput, TerrainPageRequest } from "@/three/terrain/terrain-types";

type Hex = { col: number; row: number };

const MARCH_HEXES = 10;
const MARCH_RANKS = [14, 15, 16];
const MARCH_FILES = [2, 1, 0, -1];
const MUSTER_HEXES = 5;
const FACE_OFF_REACH = 2;
const FACE_OFF_HEXES = 2;

const BUILDING_ROW = 8;
const BUILDING_SPACING = 2;

const topTierOf = (type: BuildingType): number =>
  tieredBuildingFamily(type) ? REALM_BUILDING_TIERS.at(-1)! : REALM_BUILDING_TIERS[0];

export const STUDIO_BUILDING_PATHS = [
  ...new Set(
    Object.values(BuildingType)
      .filter((type): type is BuildingType => typeof type === "number")
      .flatMap((type) => frontierPaintedBuildingPath(type, topTierOf(type)) ?? []),
  ),
];

export const STUDIO_REALM_KITS = {
  base: BASE_REALM_ASSETS.map((asset) => asset.path),
  starknet: STARKNET_REALM_KIT_PATHS,
} as const satisfies Record<string, readonly string[]>;

export type StudioRealmKit = keyof typeof STUDIO_REALM_KITS;

export const isStudioRealmKit = (name: string | null): name is StudioRealmKit =>
  name !== null && Object.hasOwn(STUDIO_REALM_KITS, name);

const MIST = { colFrom: 6, colTo: 33, rowFrom: -12, rowTo: 3 };
const VEIL = { colFrom: 0, colTo: 15, rowFrom: -2, rowTo: 10 };

export const isInStudioMist = ({ col, row }: Hex): boolean =>
  col >= MIST.colFrom && col <= MIST.colTo && row >= MIST.rowFrom && row <= MIST.rowTo;

const hexDistance = (a: Hex, b: Hex): number => {
  const from = terrainHexToWorld(a.col, a.row);
  const to = terrainHexToWorld(b.col, b.row);
  return Math.hypot(to.x - from.x, to.z - from.z);
};

const walkToward = (from: Hex, to: Hex): Hex[] => {
  const route = [from];
  while (hexDistance(route.at(-1)!, to) > 0.5) {
    const here = route.at(-1)!;
    const next = terrainNeighborCoordinates(here.col, here.row).reduce((best, hex) =>
      hexDistance(hex, to) < hexDistance(best, to) ? hex : best,
    );
    route.push(next);
  }
  return route;
};

const foundBeside = (route: readonly Hex[], step: number): Hex =>
  terrainNeighborCoordinates(route[step]!.col, route[step]!.row).find(
    (hex) => hex.row < route[step]!.row && !route.some((walked) => walked.col === hex.col && walked.row === hex.row),
  )!;

interface LandExtent {
  colFrom: number;
  rowFrom: number;
  columns: number;
  rows: number;
}
const LAND: LandExtent = { colFrom: -8, rowFrom: -12, columns: 42, rows: 36 };

export const STUDIO_CENTRE_SHIFT = -Math.min(LAND.colFrom, LAND.rowFrom);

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
  const spires = [
    { col: 2, row: 1 },
    { col: 13, row: 7 },
  ];
  const exploration = walkToward({ col: 4, row: 2 }, { col: 12, row: 2 });
  const landMiddle = LAND.colFrom + (LAND.columns - 1) / 2;
  const firstBuildingCol = Math.round(landMiddle - ((STUDIO_BUILDING_PATHS.length - 1) * BUILDING_SPACING) / 2);
  const buildings = STUDIO_BUILDING_PATHS.map((_, index) => ({
    col: firstBuildingCol + index * BUILDING_SPACING,
    row: BUILDING_ROW,
  }));
  return {
    realm,
    guards: terrainNeighborCoordinates(realm.col, realm.row),
    hyperstructure: { col: 17, row: 6 },
    king: { col: realm.col, row: realm.row + 4 },
    spires,
    spire: spires.at(-1)!,
    caught: [
      { col: 11, row: 9 },
      { col: 10, row: 6 },
      { col: 9, row: 2 },
      { col: 4, row: 3 },
      { col: 5, row: 8 },
      { col: 13, row: 4 },
    ],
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
    exploration,
    explorerFrom: exploration[0]!,
    explorerTo: exploration.at(-1)!,
    rift: foundBeside(exploration, 3),
    fragmentMine: foundBeside(exploration, 6),
  };
})();

export type StudioPlace = Exclude<
  keyof typeof STUDIO_PLACES,
  | "guards"
  | "battleLine"
  | "castles"
  | "routes"
  | "musters"
  | "buildings"
  | "rivals"
  | "exploration"
  | "rift"
  | "fragmentMine"
  | "spires"
  | "caught"
>;

export const clearedAtStep = (step: number): Set<string> =>
  new Set(
    STUDIO_PLACES.exploration
      .slice(0, step + 1)
      .flatMap((hex) => [hex, ...terrainNeighborCoordinates(hex.col, hex.row)].map(hexKey)),
  );

const isUnderStudioVeil = ({ col, row }: Hex): boolean =>
  col >= VEIL.colFrom && col <= VEIL.colTo && row >= VEIL.rowFrom && row <= VEIL.rowTo;

export function createStudioEndgameFixture() {
  const { realm, spires } = STUDIO_PLACES;
  const land = createStudioTerrainRequest();
  const cells = [...land.cells, ...createStudioMistRequest(null).cells].filter(isUnderStudioVeil);
  return { request: { ...land, cells }, spires, realms: [realm], realm, armies: [] };
}

export function createStudioTerrainRequest(): TerrainPageRequest {
  return studioPage(
    "lab-studio",
    (hex) => !isInStudioMist(hex),
    () => true,
  );
}

export function createStudioMistRequest(step: number | null): TerrainPageRequest {
  const cleared = step === null ? null : clearedAtStep(step);
  return studioPage("lab-studio-mist", isInStudioMist, (hex) => !cleared || cleared.has(hexKey(hex)));
}

function studioPage(
  pageKey: string,
  holds: (hex: Hex) => boolean,
  explored: (hex: Hex) => boolean,
): TerrainPageRequest {
  const occupied = new Set(placedHexes(STUDIO_PLACES).map(hexKey));
  const cells: TerrainCellInput[] = Array.from({ length: LAND.columns * LAND.rows }, (_, index) => ({
    col: LAND.colFrom + (index % LAND.columns),
    row: LAND.rowFrom + Math.floor(index / LAND.columns),
  }))
    .filter(holds)
    .map((hex) => {
      const biome = studioBiomeAt(hex);
      return {
        ...hex,
        biome: explored(hex) ? biome : null,
        previewBiome: biome,
        occupied: occupied.has(hexKey(hex)),
      };
    });
  return {
    cells,
    climate: { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 },
    halo: [],
    mapCenter: 0,
    pageKey,
    roadSegments: [],
    settlementAnchors: [
      { ...STUDIO_PLACES.realm, level: 1, structureId: "studio-realm", structureType: StructureType.Realm },
    ].filter(holds),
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

const isHex = (value: unknown): value is Hex =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Hex).col === "number" &&
  typeof (value as Hex).row === "number";

const placedHexes = (value: unknown): Hex[] =>
  isHex(value) ? [value] : typeof value === "object" && value !== null ? Object.values(value).flatMap(placedHexes) : [];
