import { ShardOperator, type ShardTarget } from "@realms-world/value-ledger/shard";
import { recordedRosterSize } from "../../../packages/value-ledger/src/blitz-roster";
import { readGames } from "./frontier-games";
import { forEachGame } from "./shard-jobs";
import { ShardReader, type ShardConnection } from "./shard-rpc";
import { readConfirmedSnapshot } from "./shard-snapshot";

export async function seatBlitzGames(target: ShardTarget & ShardConnection, heraldUrl: string) {
  const { games } = await readGames(target, heraldUrl);
  const reader = new ShardReader(target);
  const now = (await reader.header("latest")).timestamp;
  const operator = new ShardOperator(target);
  return forEachGame(
    games.filter(({ mode }) => mode === "blitz"),
    async ({ game_id: gameId, clock }) => {
      if (hasEnded(clock, now)) return;
      const players = await recordedRosterSize(reader.provider(), target.gamesAddress, gameId);
      if (players === 0) return;
      const board = await readConfirmedSnapshot(target, heraldUrl, gameId, ["PlayerEntry"]);
      if (board.models[0]!.rows.length < players) await operator.seatBlitzRoster(gameId);
    },
  );
}

function hasEnded({ end_at }: { end_at: number }, now: number) {
  if (!Number.isSafeInteger(end_at)) throw new Error("game_clock_missing");
  return now >= end_at;
}
