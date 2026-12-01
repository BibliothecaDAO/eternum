import type { FoldRow } from "../types";
import { address, gameRows } from "./values";

export const sealHolders = (seals: FoldRow[], gameId: unknown): ReadonlySet<string> =>
  new Set(gameRows(seals, gameId).map((row) => address(row.account)));
