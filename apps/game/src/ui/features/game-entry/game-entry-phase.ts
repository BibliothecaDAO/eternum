import type { HeraldGameDirectoryEntry } from "@bibliothecadao/eternum/game-sync";
import { isGameOver } from "@/runtime/world/directory";

type GameEntryBootstrapStatus = "idle" | "pending-world" | "loading" | "ready" | "error";

export type GameEntryModalPhase =
  | "loading"
  | "waiting"
  | "account"
  | "settlement"
  | "no-seat"
  | "ready"
  | "ended"
  | "error";

type EntryTime = "before" | "open" | "over";

export const entryOpensAt = (
  mode: HeraldGameDirectoryEntry["mode"],
  clock: Pick<HeraldGameDirectoryEntry["clock"], "start_settling_at" | "start_main_at">,
): number => (mode === "blitz" ? clock.start_main_at : clock.start_settling_at);

export const entryTime = (
  game: Pick<HeraldGameDirectoryEntry, "mode" | "status" | "clock" | "dev_mode_on" | "player_state">,
  nowSeconds: number,
): EntryTime => {
  if (game.dev_mode_on) return "open";
  if (isGameOver(game) || (game.clock.end_at > 0 && nowSeconds > game.clock.end_at)) return "over";
  if (isSeatedInBlitzMatch(game)) return "open";
  return nowSeconds < entryOpensAt(game.mode, game.clock) ? "before" : "open";
};

export const hasSeat = (game: Pick<HeraldGameDirectoryEntry, "player_state">): boolean =>
  game.player_state !== null && (game.player_state.registered || game.player_state.structures.length > 0);

const isSeatedInBlitzMatch = (game: Pick<HeraldGameDirectoryEntry, "mode" | "player_state">): boolean =>
  game.mode === "blitz" && hasSeat(game);

interface ResolveGameEntryBlockingErrorInput {
  worldAvailabilityErrorMessage: string | null;
  isCheckingWorldAvailability: boolean;
  isWorldAvailable: boolean | null;
  hasWorldMeta: boolean;
  worldMode: string;
}

interface ResolveGameEntryModalPhaseInput {
  bootstrapStatus: GameEntryBootstrapStatus;
  hasPhaseError: boolean;
  isSpectateMode: boolean;
  worldMode: string;
  isCheckingWorldAvailability: boolean;
  hasWorldMeta: boolean;
  /** The player's gameplay account has joined this game's shard; only a spectator enters without one. */
  hasAccount: boolean;
  isSeasonMode: boolean;
  isEternumDevMode?: boolean;
  isSettlingAdditionalRealm?: boolean;
  checksComplete: boolean;
  canPlay: boolean;
  time: EntryTime;
}

interface GameEntryPreflightInput {
  isSpectateMode: boolean;
  hasAccount: boolean;
  settlementCheckComplete: boolean;
}

/** A spectator needs no checks, and a player without an account is held by the account phase, not the loader. */
export const isGameEntryPreflightComplete = ({
  isSpectateMode,
  hasAccount,
  settlementCheckComplete,
}: GameEntryPreflightInput): boolean => isSpectateMode || !hasAccount || settlementCheckComplete;

export const resolveGameEntryBlockingError = ({
  worldAvailabilityErrorMessage,
  isCheckingWorldAvailability,
  isWorldAvailable,
  hasWorldMeta,
  worldMode,
}: ResolveGameEntryBlockingErrorInput): Error | null => {
  if (isCheckingWorldAvailability) {
    return null;
  }

  if (worldAvailabilityErrorMessage) {
    return new Error(worldAvailabilityErrorMessage);
  }

  if (isWorldAvailable === false) {
    return new Error("This game is not on its shard.");
  }

  if (!hasWorldMeta || worldMode === "unknown") {
    return new Error("The game's settings could not be loaded.");
  }

  return null;
};

export const resolveGameEntryModalPhase = ({
  bootstrapStatus,
  hasPhaseError,
  isSpectateMode,
  worldMode,
  isCheckingWorldAvailability,
  hasWorldMeta,
  hasAccount,
  isSeasonMode,
  isEternumDevMode = false,
  isSettlingAdditionalRealm = false,
  checksComplete,
  canPlay,
  time,
}: ResolveGameEntryModalPhaseInput): GameEntryModalPhase => {
  const readFailed = hasPhaseError || bootstrapStatus === "error";

  if (!isSpectateMode && time === "before") {
    return "waiting";
  }

  if (!isSpectateMode && time === "over" && (readFailed || !canPlay)) {
    return "ended";
  }

  if (readFailed) {
    return "error";
  }

  if (bootstrapStatus !== "ready") {
    return "loading";
  }

  if (isSpectateMode) {
    return "ready";
  }

  if (worldMode === "unknown" || isCheckingWorldAvailability || !hasWorldMeta) {
    return "loading";
  }

  // Every way to play acts as the account, so none is offered before it exists: a signed-out player, a join in flight
  // and a removed device all wait here instead of reaching a button that cannot sign.
  if (!hasAccount) {
    return "account";
  }

  if (!checksComplete) {
    return "loading";
  }

  if (canPlay && !(isEternumDevMode && isSettlingAdditionalRealm)) {
    return "ready";
  }

  return isSeasonMode ? "settlement" : "no-seat";
};
