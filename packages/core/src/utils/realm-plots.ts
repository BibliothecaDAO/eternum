import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import type { BuildingType, HexPosition } from "@bibliothecadao/types";

export interface StandingPlot extends HexPosition {
  category: BuildingType;
}

type Board = ReadonlyMap<string, StandingPlot>;

const plotKey = ({ col, row }: HexPosition) => `${col},${row}`;

export const readBoard = (
  store: NativeFactStore,
  realm: Pick<NativeRows["Structure"], "game_id" | "entity_id">,
): Board =>
  new Map(
    [...store.inGame("Building", realm.game_id)]
      .filter(({ structure_id }) => structure_id === realm.entity_id)
      .map(({ inner_col, inner_row, category }) => {
        const plot = { col: inner_col, row: inner_row, category };
        return [plotKey(plot), plot];
      }),
  );
