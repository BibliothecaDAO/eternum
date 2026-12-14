import { ShardOperator, type ShardTarget, type TileSite } from "@realms-world/value-ledger/shard";
import { NativeTileOccupier, type NativeModelName } from "../../../contracts/l3/world-native/schema/client.gen";
import { recordedRosterSize } from "../../../packages/value-ledger/src/blitz-roster";
import { readGames } from "./frontier-games";
import { forEachGame } from "./shard-jobs";
import { ShardReader, type ShardConnection } from "./shard-rpc";
import { readConfirmedSnapshot, type ConfirmedSnapshot } from "./shard-snapshot";

const SEATING_MODELS = ["PlayerEntry", "TileOccupancy"] as const satisfies readonly NativeModelName[];

export async function seatBlitzGames(target: ShardTarget & ShardConnection, heraldUrl: string) {
  const { games } = await readGames(target, heraldUrl);
  const reader = new ShardReader(target);
  const now = (await reader.header("latest")).timestamp;
  const operator = new ShardOperator(target);
  return forEachGame(
    games.filter(({ mode }) => mode === "blitz"),
    async ({ game_id: gameId, clock }) => {
      if (!isPlayable(clock, now)) return;
      const players = await recordedRosterSize(reader.provider(), target.gamesAddress, gameId);
      if (players === 0) return;
      const board = await readConfirmedSnapshot(target, heraldUrl, gameId, SEATING_MODELS);
      if (rowsOf(board, "PlayerEntry").length < players) await operator.seatBlitzRoster(gameId);
      for (const site of reservedSites(board)) await operator.raiseHyperstructure(gameId, site);
    },
  );
}

function isPlayable({ start_settling_at, end_at }: { start_settling_at: number; end_at: number }, now: number) {
  if (![start_settling_at, end_at].every(Number.isSafeInteger)) throw new Error("game_clock_missing");
  return start_settling_at <= now && now < end_at;
}

const reservedSites = (board: ConfirmedSnapshot): TileSite[] =>
  rowsOf(board, "TileOccupancy")
    .filter(({ category }) => Number(category) === NativeTileOccupier.ReservedHyperstructure)
    .map(({ alt, col, row }) => ({ alt: alt === true, x: Number(col), y: Number(row) }));

const rowsOf = (board: ConfirmedSnapshot, name: (typeof SEATING_MODELS)[number]) =>
  board.models.find(({ model }) => model === name)!.rows.map(({ value }) => value);
