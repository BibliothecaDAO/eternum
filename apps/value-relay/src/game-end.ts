import { ShardOperator, type ShardTarget } from "@realms-world/value-ledger/shard";
import { assertGameClock, readGames } from "./frontier-games";
import { forEachGame } from "./shard-jobs";
import { ShardReader, type ShardConnection } from "./shard-rpc";

export async function settleEndedGames(target: ShardTarget & ShardConnection, heraldUrl: string) {
  const { games } = await readGames(target, heraldUrl);
  const now = (await new ShardReader(target).header("latest")).timestamp;
  const operator = new ShardOperator(target);
  return forEachGame(games, async (game) => {
    assertGameClock(game);
    if (game.status !== "Settled" && game.clock.end_at <= now) await operator.settleGame(game.game_id);
  });
}
