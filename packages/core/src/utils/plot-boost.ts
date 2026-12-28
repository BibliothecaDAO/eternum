import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import { playsToday } from "../client/views/place-days";
import { BUILDINGS_CENTER, type BuildingType, type HexPosition } from "@bibliothecadao/types";

import { placesAround, placeShare, readPlaceRules } from "./place-strength";
import { readBoard, type StandingPlot } from "./realm-plots";

type BoostedPlot = HexPosition & { bps: number };

export type PlotBoost = { kind: "gets"; bps: number } | { kind: "gives"; plots: BoostedPlot[] };

export const readPlotBoost = (
  store: NativeFactStore,
  realm: Pick<NativeRows["Structure"], "game_id" | "entity_id">,
  plot: HexPosition,
  category: BuildingType,
  now: number,
): PlotBoost | undefined => {
  const { gains } = store.require("NatureRules", { game_id: realm.game_id });
  const rules = readPlaceRules(store, realm.game_id);
  const plays = playsToday(store, realm, now);
  const standing = [...readBoard(store, realm).values()].filter(
    (beside) => !isCastle(beside) && !isSamePlot(beside, plot),
  );
  const boostOf = (building: StandingPlot, board: readonly StandingPlot[]): number =>
    placesAround(gains, board, building)
      .map((around) => ({ around, share: placeShare(gains, rules, building.category, around) }))
      .reduce((sum, { around, share }) => sum + share.bps + share.playBps * plays(around.place), 0);
  const raised = { ...plot, category };
  if (!gains.some(({ place }) => place === category)) {
    const bps = boostOf(raised, standing);
    return bps > 0 ? { kind: "gets", bps } : undefined;
  }
  const plots = standing
    .map((building) => ({
      col: building.col,
      row: building.row,
      bps: boostOf(building, [...standing, raised]) - boostOf(building, standing),
    }))
    .filter(({ bps }) => bps > 0);
  return { kind: "gives", plots };
};

const isSamePlot = (one: HexPosition, other: HexPosition): boolean => one.col === other.col && one.row === other.row;

const isCastle = ({ col, row }: HexPosition): boolean => col === BUILDINGS_CENTER[0] && row === BUILDINGS_CENTER[1];
