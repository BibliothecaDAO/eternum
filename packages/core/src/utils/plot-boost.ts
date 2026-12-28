import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import { BUILDINGS_CENTER, type BuildingType, type HexPosition } from "@bibliothecadao/types";

import { readBoard, touchingOn } from "./realm-plots";

export type PlotBoost = { kind: "gets"; bps: number } | { kind: "gives"; buildings: number; bps: number };

export const readPlotBoost = (
  store: NativeFactStore,
  realm: Pick<NativeRows["Structure"], "game_id" | "entity_id">,
  plot: HexPosition,
  category: BuildingType,
): PlotBoost | undefined => {
  const { gains } = store.require("NatureRules", { game_id: realm.game_id });
  const board = readBoard(store, realm);
  const given = gains.filter(({ place }) => place === category);
  if (given.length === 0) {
    const touching = touchingOn(board, plot).map((beside) => beside.category);
    const got = gains.filter(({ place, building }) => building === category && touching.includes(place));
    const bps = got.reduce((sum, { gain_bps }) => sum + gain_bps, 0);
    return bps > 0 ? { kind: "gets", bps } : undefined;
  }
  const raised = touchingOn(board, plot).flatMap((beside) => {
    if (isCastle(beside) || touchingOn(board, beside).some((place) => place.category === category)) return [];
    return given.filter(({ building }) => building === beside.category);
  });
  return { kind: "gives", buildings: raised.length, bps: Math.max(...given.map(({ gain_bps }) => gain_bps)) };
};

const isCastle = ({ col, row }: HexPosition): boolean => col === BUILDINGS_CENTER[0] && row === BUILDINGS_CENTER[1];
