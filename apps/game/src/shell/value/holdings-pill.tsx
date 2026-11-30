import type { GameRef } from "@bibliothecadao/eternum/shard";

import { type DirectoryGame } from "../herald";
import { chooseRehearsal, chooseSeason } from "../season-pick";

type Holdings = { fragments: number | null; ancientSeal: boolean };

export const playedSeasonGame = (games: readonly DirectoryGame[]): DirectoryGame | undefined => {
  const season = chooseSeason(games, true);
  const testnet = chooseRehearsal(games, true);
  return [season, testnet].find((game) => game?.status === "Live") ?? season ?? testnet;
};

export const holdingsOf = (games: readonly DirectoryGame[], shopping: GameRef | null): Holdings | null => {
  const shown = shopping ? games.find((game) => isGame(game, shopping)) : playedSeasonGame(games);
  const state = shown?.player_state;
  if (!state || (state.fragments === null && !state.ancient_seal)) return null;
  return { fragments: state.fragments, ancientSeal: state.ancient_seal };
};

const isGame = (game: DirectoryGame, ref: GameRef) => game.chainId === ref.chainId && game.game_id === ref.gameId;
