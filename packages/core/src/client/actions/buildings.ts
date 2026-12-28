import type { BuildingType, HexPosition, ID } from "@bibliothecadao/types";

import { TileManager } from "../../managers/tile-manager";
import { type ActionClient, requireSigner } from "./signer";

export interface PlaceBuildingsInput {
  structureId: ID;
  buildingType: BuildingType;
  hexes: HexPosition[];
  facing: number;
}

export interface BuildingSlotInput {
  structureId: ID;
  hex: HexPosition;
}

export type PlaceBuildingResult = Awaited<ReturnType<TileManager["placeBuildings"]>>;

export const placeBuildings = async (client: ActionClient, input: PlaceBuildingsInput): Promise<PlaceBuildingResult> =>
  structureTiles(client, input.structureId).placeBuildings(
    requireSigner(client),
    input.structureId,
    input.buildingType,
    input.hexes,
    input.facing,
  );

export const raiseBuilding = async (client: ActionClient, input: BuildingSlotInput): Promise<PlaceBuildingResult> =>
  structureTiles(client, input.structureId).raiseBuilding(requireSigner(client), input.structureId, input.hex);

export const destroyBuilding = async (client: ActionClient, input: BuildingSlotInput): Promise<void> =>
  structureTiles(client, input.structureId).destroyBuilding(
    requireSigner(client),
    input.structureId,
    input.hex.col,
    input.hex.row,
  );

const structureTiles = (client: ActionClient, structureId: ID): TileManager =>
  TileManager.forStructure(client.setup.store, client.setup.systemCalls, structureId);
