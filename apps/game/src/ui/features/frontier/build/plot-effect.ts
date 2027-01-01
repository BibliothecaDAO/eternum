import {
  pastureGain,
  isSamePlot,
  placeFill,
  placesGain,
  type PlaceFill,
  type PlaceRules,
  raisedOn,
  readPlaceRules,
  readRealmBoard,
  type RealmBoard,
  type StandingPlot,
} from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";

import { formatRate, type ResourcesIds } from "@bibliothecadao/types";
import type { GhostEffect } from "@/three/managers/building-ghost";
import { formatBps } from "./place-gain";
import { plotRate } from "../production/store-makers";
import { type MadeResource, storeMadeBy, FRONTIER_STORES } from "../stores";

export interface PlotFigure {
  resource: ResourcesIds;
  perSecond: number;
  said: string;
}

interface PlotEffect {
  figures: PlotFigure[];
  makes?: { resource: MadeResource; perSecond: number };
  ghost: GhostEffect;
}

interface StandingNow {
  placesShare: number;
  strengthBps: number;
  fill?: PlaceFill;
}

interface RateChange {
  plot: StandingPlot;
  resource: MadeResource;
  perSecond: number;
}

export const readPlotEffect = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  raised: StandingPlot,
  now: number,
): PlotEffect | undefined => {
  const standing = readRealmBoard(store, realm);
  const board = raisedOn(standing, raised);
  const makes = makesHere(store, realm, board, raised, now);
  const changes = rateChanges(store, realm, { standing, board }, raised, now);
  if (makes === null || changes === undefined) return undefined;
  return {
    makes,
    figures: makes
      ? [{ ...makes, said: formatRate(makes.perSecond) }]
      : byResource(changes, placeStrength(readPlaceRules(store, realm), board, raised)),
    ghost: {
      helped: changes.filter(({ perSecond }) => perSecond > 0).map(({ plot: { col, row } }) => ({ col, row })),
    },
  };
};

export const placeStrength = (rules: PlaceRules, board: RealmBoard, plot: StandingPlot): number => {
  const fill = placeFill(rules, board, plot);
  if (fill) return pastureGain(board, plot);
  return rules.gains.find(({ place }) => place === plot.category)?.gain_bps ?? 0;
};

export const readStanding = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  plot: StandingPlot,
): StandingNow => {
  const rules = readPlaceRules(store, realm);
  const board = readRealmBoard(store, realm);
  return {
    placesShare: placesGain(rules, board, plot) / 10_000,
    strengthBps: placeStrength(rules, board, plot),
    fill: placeFill(rules, board, plot),
  };
};

const madeAt = ({ category }: StandingPlot): MadeResource | undefined => {
  const made = storeMadeBy(category);
  return made && FRONTIER_STORES[made].resource;
};

const makesHere = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  board: RealmBoard,
  raised: StandingPlot,
  now: number,
): PlotEffect["makes"] | null => {
  const resource = madeAt(raised);
  if (resource === undefined) return undefined;
  const perSecond = plotRate(store, realm, board, raised, resource, now);
  return perSecond === undefined ? null : { resource, perSecond };
};

const rateChanges = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  { standing, board }: { standing: RealmBoard; board: RealmBoard },
  raised: StandingPlot,
  now: number,
): RateChange[] | undefined => {
  const changes: RateChange[] = [];
  for (const plot of standing.plots) {
    const resource = madeAt(plot);
    if (resource === undefined || isSamePlot(plot, raised)) continue;
    const before = plotRate(store, realm, standing, plot, resource, now);
    const after = plotRate(store, realm, board, plot, resource, now);
    if (before === undefined || after === undefined) return undefined;
    if (after !== before) changes.push({ plot, resource, perSecond: after - before });
  }
  return changes;
};

const LEAST_RATE = 1 / 60;

const byResource = (changes: readonly RateChange[], bonusBps: number): PlotFigure[] => {
  const sums = new Map<ResourcesIds, number>();
  for (const { resource, perSecond } of changes) {
    sums.set(resource, (sums.get(resource) ?? 0) + perSecond);
  }
  return [...sums].map(([resource, perSecond]) => ({
    resource,
    perSecond,
    said: perSecond >= LEAST_RATE ? formatRate(perSecond) : formatBps(bonusBps),
  }));
};
