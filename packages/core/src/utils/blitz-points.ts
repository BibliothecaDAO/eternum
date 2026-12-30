import { StructureType, VICTORY_POINTS_MULTIPLIER } from "@bibliothecadao/types";

import { nativeBlitzMapConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import type { HeraldGameSnapshot } from "../sync/herald-http-types";
import { blitzMapBounds } from "./blitz-map";
import { structureMapPosition } from "./expeditions";

type BlitzRacer = { player: bigint; paid: bigint };
type BlitzHyperstructure = { entity: bigint; holder: bigint; perSecond: bigint; until: bigint | null };
export type BlitzRace = {
  end: bigint;
  toWin: bigint | null;
  racers: readonly BlitzRacer[];
  hyperstructures: readonly BlitzHyperstructure[];
};
export type BlitzPlace = { player: bigint; points: number; place: number };

export const BLITZ_RACE_MODELS = [
  "PlayerEntry",
  "BlitzPoints",
  "HyperstructurePaid",
  "Structure",
  "TileOccupancy",
  "GameRegistry",
  "BlitzRules",
] as const;

export const readBlitzRace = (store: NativeFactStore, gameId: number): BlitzRace => ({
  end: BigInt(store.get("GameRegistry", { game_id: gameId })?.end_at ?? 0n),
  toWin: pointsToWin(store, gameId),
  racers: readRacers(store, gameId),
  hyperstructures: readHyperstructures(store, gameId),
});

export const SETTLED_BLITZ_RACE_MODELS = ["PlayerEntry", "BlitzPoints"] as const;

export const readSettledBlitzRace = (snapshot: HeraldGameSnapshot): BlitzRace => {
  const points = new Map(
    snapshotRows(snapshot, "BlitzPoints").map((row) => [BigInt(String(row.player)), BigInt(String(row.points))]),
  );
  const racers = snapshotRows(snapshot, "PlayerEntry").map((entry) => ({
    player: BigInt(String(entry.player)),
    paid: points.get(BigInt(String(entry.owner))) ?? 0n,
  }));
  return { end: 0n, toWin: null, racers, hyperstructures: [] };
};

export const blitzPlaces = (race: BlitzRace, now: bigint): BlitzPlace[] => {
  const scores = scoresAt(race, now);
  return scores
    .map(({ player, raw }) => placeShown(player, raw, scores))
    .toSorted((a, b) => a.place - b.place || (a.player < b.player ? -1 : 1));
};

export const blitzStanding = (race: BlitzRace, player: bigint, now: bigint): BlitzPlace => {
  const scores = scoresAt(race, now);
  return placeShown(player, scores.find((score) => score.player === player)?.raw ?? 0n, scores);
};

export const blitzWinReached = (race: BlitzRace, now: bigint): boolean => {
  const { toWin } = race;
  return toWin !== null && now < race.end && scoresAt(race, now).some(({ raw }) => raw >= toWin);
};

export const shownPoints = (raw: bigint): number => Number(raw / BigInt(VICTORY_POINTS_MULTIPLIER));

type Score = { player: bigint; raw: bigint };

const scoresAt = (race: BlitzRace, now: bigint): Score[] => {
  const until = race.end !== 0n && now > race.end ? race.end : now;
  return race.racers.map(({ player, paid }) => ({
    player,
    raw: race.hyperstructures
      .filter((hyperstructure) => hyperstructure.holder === player)
      .reduce((sum, hyperstructure) => sum + paidSince(hyperstructure, until), paid),
  }));
};

const placeShown = (player: bigint, raw: bigint, scores: readonly Score[]): BlitzPlace => ({
  player,
  points: shownPoints(raw),
  place: 1 + scores.filter((score) => score.raw > raw).length,
});

const paidSince = ({ until, perSecond }: BlitzHyperstructure, now: bigint) =>
  until !== null && now > until ? (now - until) * perSecond : 0n;

const snapshotRows = (snapshot: HeraldGameSnapshot, model: (typeof SETTLED_BLITZ_RACE_MODELS)[number]) =>
  snapshot.models.find((each) => each.model === model)?.rows.map(({ value }) => value) ?? [];

const pointsToWin = (store: NativeFactStore, gameId: number): bigint | null => {
  const rules = store.get("BlitzRules", { game_id: gameId });
  return rules === undefined ? null : BigInt(rules.points_to_win);
};

const readRacers = (store: NativeFactStore, gameId: number): BlitzRacer[] => {
  const paid = new Map<bigint, bigint>();
  for (const entry of store.rows("PlayerEntry")) if (entry.game_id === gameId) paid.set(BigInt(entry.owner), 0n);
  for (const row of store.rows("BlitzPoints"))
    if (row.game_id === gameId) paid.set(BigInt(row.player), BigInt(row.points));
  return [...paid].map(([player, points]) => ({ player, paid: points }));
};

const readHyperstructures = (store: NativeFactStore, gameId: number): BlitzHyperstructure[] => {
  const paidUntil = new Map(
    [...store.rows("HyperstructurePaid")]
      .filter((row) => row.game_id === gameId)
      .map((row) => [BigInt(row.entity_id), BigInt(row.until)]),
  );
  return [...store.rows("Structure")]
    .filter((structure) => structure.game_id === gameId && structure.base.category === StructureType.Hyperstructure)
    .map((structure) => ({
      entity: BigInt(structure.entity_id),
      holder: BigInt(structure.owner),
      perSecond: pointsPerSecond(store, structure),
      until: paidUntil.get(BigInt(structure.entity_id)) ?? null,
    }));
};

const pointsPerSecond = (store: NativeFactStore, hyperstructure: NativeRows["Structure"]): bigint => {
  const center = blitzMapBounds(store, hyperstructure.game_id)?.center;
  const site = structureMapPosition(store, hyperstructure);
  const central = center !== undefined && site !== null && site.x === center.col && site.y === center.row;
  return BigInt(
    central ? nativeBlitzMapConstants.CENTER_POINTS_PER_SECOND : nativeBlitzMapConstants.BORDER_POINTS_PER_SECOND,
  );
};
