import { starknetWalletCredit } from "@bibliothecadao/eternum/starknet-wallet-grant";
import type { FoldRow } from "../types";
import { address, gameRows, integer } from "./values";

export const sealHolders = (seals: FoldRow[], gameId: unknown): ReadonlySet<string> =>
  new Set(gameRows(seals, gameId).map((row) => address(row.account)));

export const holdsSeal = (seals: FoldRow[], gameId: unknown, account: string): boolean =>
  gameRows(seals, gameId).some((row) => address(row.account) === account);

export const holdsStarknetSkin = (credits: FoldRow[], gameId: unknown, account: string): boolean => {
  const { id } = starknetWalletCredit(integer(account));
  return gameRows(credits, gameId).some((row) => integer(row.id) === id && address(row.account) === account);
};

export const starknetSkinHolders = (credits: FoldRow[], gameId: unknown): ReadonlySet<string> =>
  new Set(
    gameRows(credits, gameId)
      .filter((row) => integer(row.id) === starknetWalletCredit(integer(row.account)).id)
      .map((row) => address(row.account)),
  );
