import { StructureType, VICTORY_POINTS_MULTIPLIER } from "@bibliothecadao/types";

import { nativeBlitzMapConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import { blitzMapBounds } from "./blitz-map";
import { structureMapPosition } from "./expeditions";

type BlitzHolding = { until: bigint; perSecond: bigint };
export type BlitzRacer = { player: bigint; paid: bigint; held: readonly BlitzHolding[] };
export type BlitzRace = { end: bigint; racers: readonly BlitzRacer[] };
type BlitzStanding = { points: number; place: number };

export const BLITZ_RACE_MODELS = [
  "BlitzPoints",
  "HyperstructurePaid",
  "Structure",
  "TileOccupancy",
  "GameRegistry",
] as const;

export const readBlitzRace = (store: NativeFactStore, gameId: number): BlitzRace => {
  const racers = new Map<bigint, { paid: bigint; held: BlitzHolding[] }>();
  const racer = (player: bigint) => racers.get(player) ?? racers.set(player, { paid: 0n, held: [] }).get(player)!;
  for (const row of store.rows("BlitzPoints"))
    if (row.game_id === gameId) racer(BigInt(row.player)).paid = BigInt(row.points);
  for (const paid of store.rows("HyperstructurePaid")) {
    const held = paid.game_id === gameId ? heldHyperstructure(store, gameId, paid.entity_id) : undefined;
    if (held) racer(held.owner).held.push({ until: BigInt(paid.until), perSecond: pointsPerSecond(store, held) });
  }
  const end = store.get("GameRegistry", { game_id: gameId })?.end_at ?? 0n;
  return { end: BigInt(end), racers: [...racers].map(([player, { paid, held }]) => ({ player, paid, held })) };
};

export const blitzPointsAt = ({ paid, held }: BlitzRacer, now: bigint, end: bigint): bigint => {
  const until = end !== 0n && now > end ? end : now;
  return held.reduce((sum, holding) => sum + paidSince(holding, until), paid);
};

export const blitzStanding = (race: BlitzRace, player: bigint, now: bigint): BlitzStanding => {
  const pointsOf = (racer: BlitzRacer) => blitzPointsAt(racer, now, race.end);
  const own = race.racers.find((racer) => racer.player === player);
  const points = own ? pointsOf(own) : 0n;
  return { points: shownPoints(points), place: 1 + race.racers.filter((racer) => pointsOf(racer) > points).length };
};

export const shownPoints = (raw: bigint): number => Number(raw / BigInt(VICTORY_POINTS_MULTIPLIER));

const paidSince = ({ until, perSecond }: BlitzHolding, now: bigint) => (now > until ? (now - until) * perSecond : 0n);

const heldHyperstructure = (store: NativeFactStore, gameId: number, entityId: bigint) => {
  const structure = store.get("Structure", { game_id: gameId, entity_id: entityId });
  const held = structure?.base.category === StructureType.Hyperstructure && structure.owner !== 0n;
  return held ? structure : undefined;
};

const pointsPerSecond = (store: NativeFactStore, hyperstructure: NativeRows["Structure"]): bigint => {
  const center = blitzMapBounds(store, hyperstructure.game_id)?.center;
  const site = structureMapPosition(store, hyperstructure);
  const central = center !== undefined && site !== null && site.x === center.col && site.y === center.row;
  return BigInt(
    central ? nativeBlitzMapConstants.CENTER_POINTS_PER_SECOND : nativeBlitzMapConstants.BORDER_POINTS_PER_SECOND,
  );
};
