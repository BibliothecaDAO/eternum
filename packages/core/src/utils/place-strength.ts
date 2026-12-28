import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import { type BuildingType, getHexDistance } from "@bibliothecadao/types";

import type { StandingPlot } from "./realm-plots";

type PlaceRules = Omit<NativeRows["PlaceRules"], "game_id">;

export interface PlacesAround {
  place: BuildingType;
  near: number;
  far: number;
}

export interface PlaceShare {
  bps: number;
  playBps: number;
}

const WHOLE_BPS = 10_000;
const BESIDE_ONLY: PlaceRules = { far_bps: 0, copy_bps: 0, plays: [] };

const share = (value: number, bps: number): number => Math.floor((value * bps) / WHOLE_BPS);

export const readPlaceRules = (store: Pick<NativeFactStore, "get">, gameId: number): PlaceRules =>
  store.get("PlaceRules", { game_id: gameId }) ?? BESIDE_ONLY;

export const placesAround = (
  gains: NativeRows["NatureRules"]["gains"],
  board: Iterable<StandingPlot>,
  building: StandingPlot,
): PlacesAround[] => {
  const standing = [...board];
  const helping = gains.filter((gain) => gain.building === building.category).map(({ place }) => place);
  return helping.flatMap((place) => {
    const steps = standing.filter(({ category }) => category === place).map((plot) => getHexDistance(plot, building));
    const near = steps.filter((step) => step === 1).length;
    const far = steps.filter((step) => step === 2).length;
    return near + far === 0 ? [] : [{ place, near, far }];
  });
};

export const placeShare = (
  gains: NativeRows["NatureRules"]["gains"],
  rules: PlaceRules,
  building: BuildingType,
  around: PlacesAround,
): PlaceShare => {
  const strength = strengthOf(rules, around);
  const gain = gains.find((row) => row.place === around.place && row.building === building)?.gain_bps ?? 0;
  const step = gain === 0 ? 0 : (rules.plays.find(({ place }) => place === around.place)?.step_bps ?? 0);
  return { bps: share(gain, strength), playBps: share(step, strength) };
};

const strengthOf = (rules: PlaceRules, { near, far }: PlacesAround): number => {
  let copy = WHOLE_BPS;
  let strength = 0;
  for (let index = 0; index < near + far; index += 1) {
    strength += index < near ? copy : share(copy, rules.far_bps);
    copy = share(copy, rules.copy_bps);
  }
  return strength;
};
