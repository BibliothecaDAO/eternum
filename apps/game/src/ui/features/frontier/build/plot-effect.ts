import {
  isPlace,
  isSamePlot,
  placeLiking,
  plotEdges,
  raisedOn,
  readPlaceRules,
  readRealmBoard,
  type RealmBoard,
  type StandingPlot,
  strengthNow,
} from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";

import type { ResourcesIds } from "@bibliothecadao/types";
import type { GhostEffect } from "@/hooks/store/use-build-mode-store";
import { plotRate } from "../production/store-makers";
import { type MadeResource, storeMadeBy, FRONTIER_STORES } from "../stores";

export interface PlotEffect {
  makes?: { resource: MadeResource; perSecond: number; fromPlaces: number };
  spotBps?: number;
  ghost: GhostEffect;
}

export interface StandingNow {
  fromPlaces: number;
  strengthBps: number;
  helps: number;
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
  const rules = readPlaceRules(store, realm.game_id);
  const standing = readRealmBoard(store, realm);
  const board = raisedOn(standing, raised);
  const makes = makesHere(store, realm, board, raised, now);
  const changes = rateChanges(store, realm, { standing, board }, raised, now);
  if (makes === null || changes === undefined) return undefined;
  return {
    makes,
    spotBps: isPlace(rules, raised.category) ? placeLiking(rules, board, raised) : undefined,
    ghost: {
      figures: byResource(makes ? [makes, ...changes] : changes),
      helped: changes.filter(({ perSecond }) => perSecond > 0).map(({ plot: { col, row } }) => ({ col, row })),
      edges: plotEdges(rules, board, raised).map(({ col, row, stepBps }) => ({
        beside: { col, row },
        liked: stepBps > 0,
      })),
    },
  };
};

export const readStanding = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  plot: StandingPlot,
  now: number,
): StandingNow => {
  const rules = readPlaceRules(store, realm.game_id);
  const board = readRealmBoard(store, realm);
  const without = { ...board, plots: board.plots.filter((standing) => !isSamePlot(standing, plot)) };
  const helped = rateChanges(store, realm, { standing: without, board }, plot, now) ?? [];
  const building = rules.gains.find(({ place }) => place === plot.category)?.building;
  return {
    fromPlaces: makesHere(store, realm, board, plot, now)?.fromPlaces ?? 0,
    strengthBps: building === undefined ? 0 : strengthNow(rules, board, plot, building),
    helps: helped.filter(({ perSecond }) => perSecond > 0).length,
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
    if (after !== before) changes.push({ plot, resource, perSecond: after - before });
  }
  return changes;
};

const byResource = (changes: readonly GhostEffect["figures"][number][]): GhostEffect["figures"] => {
  const sums = new Map<ResourcesIds, number>();
  for (const { resource, perSecond } of changes) sums.set(resource, (sums.get(resource) ?? 0) + perSecond);
  return [...sums].map(([resource, perSecond]) => ({ resource, perSecond }));
};
