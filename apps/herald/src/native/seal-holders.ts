import { starknetWalletCredit } from "@bibliothecadao/eternum/starknet-wallet-grant";
import type { FoldRow } from "../types";
import { address, gameRows, integer, type Row } from "./values";

export const sealHolders = (seals: FoldRow[], gameId: unknown): ReadonlySet<string> =>
  new Set(gameRows(seals, gameId).map((row) => address(row.account)));

export const holdsStarknetSkin = (credit: Row | undefined, account: string): boolean =>
  credit !== undefined && address(credit.account) === account;

export const starknetSkinHolders = (credits: FoldRow[], gameId: unknown): ReadonlySet<string> =>
  new Set(
    gameRows(credits, gameId)
      .filter((row) => integer(row.id) === starknetWalletCredit(integer(row.account)).id)
      .map((row) => address(row.account)),
  );
