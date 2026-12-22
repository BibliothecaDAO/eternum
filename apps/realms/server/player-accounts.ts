import { readHerald, type HeraldGameSnapshot } from "@bibliothecadao/eternum/game-sync";
import { RESOURCE_PRECISION } from "@bibliothecadao/types";

import { directoryShardOf, whileAwaited } from "./directory";
import type { IdentityEnv } from "./env";

export async function gloryOn(
  env: Pick<IdentityEnv, "DB">,
  fetchShard: typeof fetch,
  game: { chainId: string; gameId: number },
): Promise<Map<string, number> | null> {
  const shard = await directoryShardOf(env.DB, game.chainId);
  if (!shard) return null;
  try {
    return gloryByAccount(
      await raceSnapshot(shard.url, game.gameId, fetchShard, RACE_MODELS, { aspect_members: true }),
    );
  } catch {
    return null;
  }
}

export async function veilBossWinnersOn(
  env: Pick<IdentityEnv, "DB">,
  fetchShard: typeof fetch,
  game: { chainId: string; gameId: number },
): Promise<Set<string> | null> {
  const shard = await directoryShardOf(env.DB, game.chainId);
  if (!shard) return null;
  try {
    return veilBossWinners(
      await raceSnapshot(shard.url, game.gameId, fetchShard, VEIL_BOSS_MODELS, { aspect_members: true }),
    );
  } catch {
    return null;
  }
}

/** One spelling per account address, whatever its padding or case. */
export const accountKey = (address: string) => `0x${BigInt(address).toString(16)}`;

export async function raceEndedAt(
  env: Pick<IdentityEnv, "DB">,
  fetchShard: typeof fetch,
  game: { chainId: string; gameId: number },
): Promise<number | null> {
  const shard = await directoryShardOf(env.DB, game.chainId);
  if (!shard) return null;
  try {
    const snapshot = await raceSnapshot(shard.url, game.gameId, fetchShard, ["RaceResult"]);
    const result = snapshot.models[0]?.rows[0]?.value;
    return result ? Number(BigInt(String(result.ended_at))) : null;
  } catch {
    return null;
  }
}

const RACE_MODELS = ["RaceMember", "Structure"];
const VEIL_BOSS_MODELS = ["VeilBoss", "Structure"];

async function raceSnapshot(
  shardUrl: string,
  gameId: number,
  fetchShard: typeof fetch,
  models: readonly string[],
  scope: { aspect_members?: boolean } = {},
) {
  const snapshot = await readHerald(shardUrl, "snapshot", { id: gameId, models, ...scope }, whileAwaited(fetchShard));
  if (BigInt(snapshot.game_id) !== BigInt(gameId)) throw new Error("race_snapshot_other_game");
  if (!models.every((name) => snapshot.models.filter((model) => model.model === name).length === 1))
    throw new Error("race_snapshot_incomplete");
  return snapshot;
}

const rowsOf = (snapshot: HeraldGameSnapshot, name: string) =>
  snapshot.models.find((model) => model.model === name)?.rows ?? [];

const ownersIn = (snapshot: HeraldGameSnapshot) =>
  new Map(
    rowsOf(snapshot, "Structure").map(({ value }) => [
      BigInt(String(value.entity_id)),
      accountKey(String(value.owner)),
    ]),
  );

const veilBossWinners = (snapshot: HeraldGameSnapshot) => {
  const ownerOf = ownersIn(snapshot);
  const winners = new Set<string>();
  for (const { value } of rowsOf(snapshot, "VeilBoss")) {
    const owner = ownerOf.get(BigInt(String(value.structure_id)));
    if (value.beaten === true && owner !== undefined) winners.add(owner);
  }
  return winners;
};

const gloryByAccount = (snapshot: HeraldGameSnapshot) => {
  const ownerOf = ownersIn(snapshot);
  const glory = new Map<string, number>();
  for (const { value } of rowsOf(snapshot, "RaceMember")) {
    const owner = ownerOf.get(BigInt(String(value.entity_id)));
    if (owner === undefined) continue;
    glory.set(owner, (glory.get(owner) ?? 0) + Number(BigInt(String(value.glory)) / BigInt(RESOURCE_PRECISION)));
  }
  return glory;
};
