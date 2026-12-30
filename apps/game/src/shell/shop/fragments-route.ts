import type { PackForSale } from "@bibliothecadao/eternum/game-client";
import type { GameRef } from "@bibliothecadao/eternum/shard";

import { gameRefOf, type DirectoryGame } from "../herald";
import { chooseSeason, isOpenSeason } from "../season-pick";

export type DirectPurchaseTarget =
  | { readonly kind: "pack"; readonly packId: PackForSale; readonly gift?: true }
  | { readonly kind: "seal"; readonly gift?: true };

export type ShopOrder = number | DirectPurchaseTarget;

export const orderFields = (order: ShopOrder) => (typeof order === "number" ? { fragments: order } : { target: order });

type PaidOrder = { readonly fragments: number; readonly target?: DirectPurchaseTarget };

export const paidOrderOf = (order: ShopOrder): PaidOrder =>
  typeof order === "number" ? { fragments: order } : { fragments: 0, target: order };

export const orderOfPaid = (paid: PaidOrder): ShopOrder => paid.target ?? paid.fragments;

export const FRAGMENTS_PATH = "/shop";
export const FRAGMENTS_SHELF_PATH = `${FRAGMENTS_PATH}#fragments`;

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
