import type { HeraldGameDirectoryEntry, HeraldGameStatus } from "@bibliothecadao/eternum/game-sync";
import { CHECK_GAME_PREFIX } from "@bibliothecadao/types";
import type { FoldRow } from "./types";
import type { NativeModelName } from "../../../contracts/l3/world-native/schema/client.gen";
export interface GameDirectorySource {
  modelRows: (model: string) => FoldRow[];
  structurePosition: (gameId: string, entityId: string) => Record<string, unknown> | undefined;
  keyedRow: (
    model: NativeModelName,
    keys: readonly (string | number | bigint)[],
  ) => Record<string, unknown> | undefined;
  directoryRevision: () => number;
}

export interface DirectoryInput {
  chain: string;
  confirmedBlock: number;
  fold: GameDirectorySource;
  playerAddress?: string;
  timestamp: number;
}

/** Directory phases advance with the chain clock; settlement still requires a recorded transaction. */
export function resolveDirectoryStatus(
  recorded: HeraldGameStatus,
  clock: Pick<HeraldGameDirectoryEntry["clock"], "start_main_at" | "end_at">,
  devMode: boolean,
  timestamp: number,
): HeraldGameStatus {
  if (recorded === "Settled" || recorded === "Ended") return recorded;
  if (clock.end_at > 0 && timestamp >= clock.end_at) return "Ended";
  if (devMode || timestamp >= clock.start_main_at) return "Live";
  return recorded;
}

/** Deployment owns the reserved short-string prefix; hidden games never enter public aggregates. */
export function isCheckGame(game: Record<string, unknown>): boolean {
  return BigInt(game.name as string | bigint | number)
    .toString(16)
    .startsWith(Buffer.from(CHECK_GAME_PREFIX).toString("hex"));
}
