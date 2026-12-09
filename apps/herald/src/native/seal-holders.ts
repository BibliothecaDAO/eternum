import { starknetWalletCreditId } from "@bibliothecadao/eternum/starknet-wallet-grant";
import type { FoldRow } from "../types";
import { address, gameRows, integer } from "./values";

export const sealHolders = (seals: FoldRow[], gameId: unknown): ReadonlySet<string> =>
  new Set(gameRows(seals, gameId).map((row) => address(row.account)));

export const starknetSkinHolders = (credits: FoldRow[], gameId: unknown): ReadonlySet<string> =>
  new Set(
    gameRows(credits, gameId)
      .filter((row) => integer(row.id) === starknetWalletCreditId(integer(row.account)))
      .map((row) => address(row.account)),
  );
