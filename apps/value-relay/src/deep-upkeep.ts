import { ShardOperator, type ShardTarget } from "@realms-world/value-ledger/shard";
import { readFrontierGames } from "./frontier-games";
import { forEachGame } from "./shard-jobs";
import { ShardReader, type ShardConnection } from "./shard-rpc";
import { readConfirmedSnapshot, singleRow, snapshotUint } from "./shard-snapshot";

const LATE_SECONDS = 300;

export async function keepDeepPaid(target: ShardTarget & ShardConnection, heraldUrl: string) {
  const { games } = await readFrontierGames(target, heraldUrl);
  const now = (await new ShardReader(target).header("latest")).timestamp;
  const operator = new ShardOperator(target);
  const running = games.filter((game) => game.status === "Live" && game.clock.end_at > now);
  return forEachGame(running, async ({ game_id }) => {
    if (now - (await deepPaidUntil(target, heraldUrl, game_id)) > LATE_SECONDS) await operator.payDeep(game_id);
  });
}

async function deepPaidUntil(connection: ShardConnection, heraldUrl: string, gameId: number) {
  const snapshot = await readConfirmedSnapshot(connection, heraldUrl, gameId, ["DeepTick", "SliceRules"]);
  const rules = singleRow(snapshot, "SliceRules").tick_config as Record<string, unknown>;
  const paidTick = snapshotUint(singleRow(snapshot, "DeepTick").paid_tick, 64);
  return Number(paidTick * snapshotUint(rules.armies_tick_in_seconds, 64));
}
