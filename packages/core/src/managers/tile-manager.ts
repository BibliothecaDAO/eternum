import { extractErrorMessage } from "@bibliothecadao/provider";
import { buildableRadius } from "../utils/castle-reach";
import { realmShowsWonder } from "../utils/realm-skin";
import {
  type GameplayAccount,
  BUILDINGS_CENTER,
  BuildingType,
  Direction,
  HexPosition,
  ID,
  RealmLevels,
  StructureType,
  SystemCalls,
  getDirectionBetweenAdjacentHexes,
  getHexesWithinRadius,
  getNeighborHexes,
  getProducedResource,
} from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { DEFAULT_COORD_ALT } from "../utils/tile";
import { structureLocalPosition } from "../utils/expeditions";
import { configManager } from "./config-manager";
import { buildingTypeTier } from "../utils/realm-research";

const BUILDING_SLOT_COORDINATES = [
  { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] },
  ...getHexesWithinRadius(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1], buildableRadius(RealmLevels.Empire)),
];
const OCCUPIED_SPACE_REASON = "space is occupied";

export class OccupiedSpaceError extends Error {
  readonly _tag = "OccupiedSpaceError";
  constructor() {
    super("This tile is occupied. Try another.");
    this.name = "OccupiedSpaceError";
  }
}

export class TileManager {
  private constructor(
    private readonly store: NativeFactStore,
    private readonly systemCalls: SystemCalls,
    private readonly structure: NativeRows["Structure"],
    private readonly gameId = configManager.getActiveGameId(),
  ) {}

  /** Bound to the structure, so callers name the structure instead of plumbing its hex. */
  static forStructure(store: NativeFactStore, systemCalls: SystemCalls, structureEntityId: ID): TileManager {
    const structure = store.require("Structure", {
      game_id: configManager.getActiveGameId(),
      entity_id: structureEntityId,
    });
    return new TileManager(store, systemCalls, structure);
  }

  getHexCoords = () => {
    const position = structureLocalPosition(this.store, this.structure);
    return { col: position.x, row: position.y };
  };

  getRealmLevel = (realmEntityId: number): RealmLevels => {
    const structure = this.store.require("Structure", { game_id: this.gameId, entity_id: realmEntityId });
    return (structure?.base.level || RealmLevels.Settlement) as RealmLevels;
  };

  showsWonder = (realmEntityId: number) =>
    realmShowsWonder(this.store, this.store.require("Structure", { game_id: this.gameId, entity_id: realmEntityId }));

  existingBuildings = () => {
    const buildings = BUILDING_SLOT_COORDINATES.flatMap(({ col, row }) => {
      const value = this.getBuilding({ col, row });
      if (!value || value.category === BuildingType.None) return [];
      const category = value.category;

      return [
        {
          col: Number(value.inner_col),
          row: Number(value.inner_row),
          category,
          resource: getProducedResource(category),
          paused: value.paused,
          facing: this.getFacing({ col, row }),
          tier: buildingTypeTier(this.store, this.gameId, this.structure.entity_id, category),
          structureType: null,
          pending: false,
        },
      ];
    });

    return buildings;
  };

  getBuilding = (hexCoords: HexPosition) =>
    this.store.get("Building", {
      game_id: this.gameId,
      structure_id: this.structure.entity_id,
      inner_col: hexCoords.col,
      inner_row: hexCoords.row,
    });

  private getFacing({ col, row }: HexPosition): number {
    const facing = this.store.requireOrAbsent("BuildingFacing", {
      game_id: this.gameId,
      structure_id: this.structure.entity_id,
      inner_col: col,
      inner_row: row,
    });
    if (!facing.known) throw new Error(`The side building ${col},${row} faces is not synchronized`);
    return facing.known.facing;
  }

  isHexOccupied = (hexCoords: HexPosition) => {
    const building = this.getBuilding(hexCoords);
    return building !== undefined && building.category !== BuildingType.None;
  };

  structureType = () => this.structure.base.category as StructureType;

  placeBuildings = async (
    signer: GameplayAccount,
    structureEntityId: ID,
    buildingType: BuildingType,
    hexes: HexPosition[],
    facing: number,
  ) => {
    if (hexes.some((hex) => this.isHexOccupied(hex))) {
      throw new OccupiedSpaceError();
    }

    const building = { signer, entity_id: structureEntityId, building_category: buildingType };
    try {
      if (configManager.isCommandEnabled("PlaceBuildings"))
        return await this.systemCalls.place_buildings({
          ...building,
          places: hexes.map(({ col, row }) => ({ alt: DEFAULT_COORD_ALT, x: col, y: row })),
        });
      const [hex, ...more] = hexes;
      if (hex === undefined || more.length > 0) throw new Error("A building order here builds one place");
      return await this.systemCalls.create_building({
        ...building,
        directions: getDirectionsArray([BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]], [hex.col, hex.row]),
        facing,
      });
    } catch (error) {
      console.error(error);
      if (extractErrorMessage(error).toLowerCase().includes(OCCUPIED_SPACE_REASON)) {
        throw new OccupiedSpaceError();
      }
      throw error;
    }
  };

  raiseBuilding = async (signer: GameplayAccount, structureEntityId: ID, { col, row }: HexPosition) =>
    await this.systemCalls.raise_building({
      signer,
      entity_id: structureEntityId,
      building_coord: { alt: DEFAULT_COORD_ALT, x: col, y: row },
    });

  destroyBuilding = async (signer: GameplayAccount, structureEntityId: ID, col: number, row: number) => {
    await this.systemCalls.destroy_building({
      signer,
      entity_id: structureEntityId,
      building_coord: { alt: DEFAULT_COORD_ALT, x: col, y: row },
    });
  };
}

function getDirectionsArray(start: [number, number], end: [number, number]): Direction[] {
  const [startCol, startRow] = start;
  const [endCol, endRow] = end;

  const queue: { col: number; row: number; path: Direction[] }[] = [{ col: startCol, row: startRow, path: [] }];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const { col, row, path } = queue.shift()!;

    if (col === endCol && row === endRow) {
      return path;
    }

    const key = `${col},${row}`;
    if (visited.has(key)) continue;
    visited.add(key);

    for (const { col: neighborCol, row: neighborRow } of getNeighborHexes(col, row)) {
      const direction = getDirectionBetweenAdjacentHexes({ col, row }, { col: neighborCol, row: neighborRow });
      if (direction !== null) {
        queue.push({ col: neighborCol, row: neighborRow, path: [...path, direction] });
      }
    }
  }

  return [];
}
