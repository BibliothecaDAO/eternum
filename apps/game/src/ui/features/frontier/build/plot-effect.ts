import {
  isSamePlot,
  placeFill,
  type PlaceFill,
  type PlaceRules,
  plotEdges,
  raisedOn,
  readPlaceRules,
  readRealmBoard,
  type RealmBoard,
  type StandingPlot,
  strengthNow,
} from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";

import { formatPercent, formatRate, type ResourcesIds } from "@bibliothecadao/types";
import type { GhostEffect } from "@/three/managers/building-ghost";
import { plotRate } from "../production/store-makers";
import { type MadeResource, storeMadeBy, FRONTIER_STORES } from "../stores";

export interface PlotFigure {
  resource: ResourcesIds;
  perSecond: number;
  said: string;
}

interface PlotEffect {
  figures: PlotFigure[];
  makes?: { resource: MadeResource; perSecond: number; fromPlaces: number };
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
  before: number;
}

export const readPlotEffect = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  raised: StandingPlot,
  now: number,
): PlotEffect | undefined => {
  const rules = readPlaceRules(store, realm.game_id);
  const standing = readRealmBoard(store, realm);
  const board = raisedOn(standing, raised);
  const makes = makesHere(store, realm, board, raised, now);
  const changes = rateChanges(store, realm, { standing, board }, raised, now);
  if (makes === null || changes === undefined) return undefined;
  return {
    makes,
    figures: byResource(makes ? [{ ...makes, before: 0 }, ...changes] : changes),
    ghost: {
      helped: changes.filter(({ perSecond }) => perSecond > 0).map(({ plot: { col, row } }) => ({ col, row })),
      edges: plotEdges(rules, board, raised).map(({ col, row, stepBps }) => ({
        beside: { col, row },
        liked: stepBps > 0,
      })),
    },
  };
};

export const placeStrength = (rules: PlaceRules, board: RealmBoard, plot: StandingPlot): number => {
  const building = rules.gains.find(({ place }) => place === plot.category)?.building;
  return building === undefined ? 0 : strengthNow(rules, board, plot, building);
};

export const readStanding = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  plot: StandingPlot,
  now: number,
): StandingNow => {
  const rules = readPlaceRules(store, realm.game_id);
  const board = readRealmBoard(store, realm);
  const makes = makesHere(store, realm, board, plot, now);
  const alone = makes ? makes.perSecond - makes.fromPlaces : 0;
  return {
    placesShare: makes && alone > 0 ? makes.fromPlaces / alone : 0,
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
  const alone = plotRate(store, realm, { ...board, plots: [raised] }, raised, resource, now);
  if (perSecond === undefined || alone === undefined) return null;
  return { resource, perSecond, fromPlaces: perSecond - alone };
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
    if (after !== before) changes.push({ plot, resource, perSecond: after - before, before });
  }
  return changes;
};

const LEAST_RATE = 1 / 60;

const figureSaid = (perSecond: number, before: number): string =>
  Math.abs(perSecond) >= LEAST_RATE || before === 0
    ? formatRate(perSecond)
    : formatPercent(perSecond / before, { signed: true });

const byResource = (
  changes: readonly { resource: ResourcesIds; perSecond: number; before: number }[],
): PlotFigure[] => {
  const sums = new Map<ResourcesIds, { perSecond: number; before: number }>();
  for (const { resource, perSecond, before } of changes) {
    const sum = sums.get(resource) ?? { perSecond: 0, before: 0 };
    sums.set(resource, { perSecond: sum.perSecond + perSecond, before: sum.before + before });
  }
  return [...sums].map(([resource, { perSecond, before }]) => ({
    resource,
    perSecond,
    said: figureSaid(perSecond, before),
  }));
};
