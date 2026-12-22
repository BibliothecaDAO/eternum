import { readHerald } from "@bibliothecadao/eternum/game-sync";
import { officialChain, type ShardDirectory } from "@realms-world/value-ledger";

export interface LaunchedSeason {
  chainId: string;
  name: string;
}

export type IsSeasonOver = (season: LaunchedSeason, now: number) => Promise<boolean>;

export const seasonOverOn =
  (directory: ShardDirectory): IsSeasonOver =>
  async ({ chainId, name }, now) => {
    const shard = await officialChain(directory);
    if (!shard || BigInt(shard.chainId) !== BigInt(chainId)) return true;
    const { chain, games } = await readHerald(shard.url, "directory", {}, { timeoutMs: 5_000 });
    if (BigInt(chain) !== BigInt(chainId)) throw new Error("directory_manifest_chain_differs");
    const game = games.find((listed) => listed.name === name);
    return game !== undefined && game.clock.end_at * 1_000 <= now;
  };
