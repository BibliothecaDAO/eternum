import type { ShopPackId } from "@bibliothecadao/eternum/game-client";
import type { GameRef } from "@bibliothecadao/eternum/shard";

import { gameRefOf, type DirectoryGame } from "../herald";
import { chooseSeason, isOpenSeason } from "../season-pick";

export type DirectPurchaseTarget =
  | { readonly kind: "pack"; readonly packId: ShopPackId; readonly gift?: true }
  | { readonly kind: "seal"; readonly gift?: true };

export const FRAGMENTS_PATH = "/shop";

export const shopGameOf = (search: string, games: readonly DirectoryGame[]): GameRef | null => {
  const season = chooseSeason(games, true);
  return namedShopGameOf(search) ?? (season ? gameRefOf(season) : null);
};

export const sellsNothingIn = (game: GameRef, games: readonly DirectoryGame[]): boolean => {
  const listed = games.find((entry) => entry.chainId === game.chainId && entry.game_id === game.gameId);
  return listed !== undefined && !isOpenSeason(listed);
};

export const namedShopGameOf = (search: string): GameRef | null => {
  const params = new URLSearchParams(search);
  const chainId = params.get("chain");
  const gameId = Number(params.get("game"));
  return chainId && Number.isSafeInteger(gameId) && gameId > 0 ? { chainId, gameId } : null;
};
