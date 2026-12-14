import { isGameType } from "../../../config/source/common/native-preset-modes";
import type { HeraldGameDirectory } from "@bibliothecadao/eternum/game-sync";
import { ShardReader, sameFelt, uint, type ShardConnection } from "./shard-rpc";
import { readConfirmedHerald } from "./shard-snapshot";

type DirectoryGame = HeraldGameDirectory["games"][number];

export async function readFrontierGames(connection: ShardConnection, heraldUrl: string, network = fetch) {
  const { confirmedBlock, games } = await readGames(connection, heraldUrl, network);
  const frontier = games.filter((game) => game.mode === "frontier");
  frontier.forEach(assertGameClock);
  return { confirmedBlock, games: frontier };
}

export function assertGameClock(game: DirectoryGame) {
  if (
    !Number.isSafeInteger(game.clock?.end_at) ||
    game.clock.end_at < 0 ||
    !["Registration", "Live", "Ended", "Settled"].includes(game.status)
  )
    throw new Error("game_clock_missing");
}

export async function readGames(connection: ShardConnection, heraldUrl: string, network = fetch) {
  const reader = new ShardReader(connection);
  await reader.head();
  const directory = await readConfirmedHerald(heraldUrl, "directory", {}, network);
  if (
    !sameFelt(directory.chain, connection.chainId) ||
    !sameFelt(directory.world_address ?? "0x0", connection.gamesAddress) ||
    !Array.isArray(directory.games)
  )
    throw new Error("frontier_directory_differs");
  await reader.header(directory.confirmed_block);
  const ids = new Set<number>();
  for (const game of directory.games) {
    const id = Number(uint(String(game.game_id), 32));
    if (!id || ids.has(id) || !isGameType(game.mode)) throw new Error("invalid_frontier_game");
    ids.add(id);
  }
  return {
    confirmedBlock: directory.confirmed_block,
    games: directory.games.sort((a, b) => a.game_id - b.game_id),
  };
}
