import { useIdentitySession } from "@/hooks/context/identity-session";

import { useDirectory, useRealmsPlayer, useRecentResults, useSettledGames } from "../herald";
import { endedSeasons, seasonOpening } from "../season";
import { useSeasonCalendar } from "../season-calendar";
import { useWallClockSeconds } from "../use-now";
import { playBoard } from "./play-board";
import { readSeenResults } from "./seen-results";

/** How many of the player's latest finished games Play looks through for results they have not opened. */
const RECENT_FINISHED = 8;

/**
 * A read the board stands on that has not answered in full: still on its way, or failed with its retry. A source that
 * is missing here answered; one that is listed here is never drawn as "nothing there".
 */
export type SourceGap = { service: "season" | "results" } & (
  | { kind: "pending" }
  | { kind: "failed"; error: unknown; retry: () => void }
);

type Read = {
  isSuccess: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
};

const gapOf = (service: SourceGap["service"], read: Read, partial: unknown = null): SourceGap | null => {
  const retry = () => void read.refetch();
  if (read.isError) return { service, kind: "failed", error: read.error, retry };
  if (!read.isSuccess) return { service, kind: "pending" };
  return partial ? { service, kind: "failed", error: partial, retry } : null;
};

/**
 * The player's results: their account address must be known before their history can be read, and a history some of
 * whose shards did not answer is a failure too, though the games it did return are still shown.
 */
const resultsGap = (player: Read, history: Read & { data?: { failures: readonly unknown[] } }): SourceGap | null =>
  player.isError
    ? gapOf("results", player)
    : gapOf("results", history, history.data?.failures.length ? history.data.failures : null);

export const usePlayFacts = () => {
  const { status, error: identityError, retry: retryIdentity } = useIdentitySession();
  const directory = useDirectory();
  const calendar = useSeasonCalendar();
  const now = useWallClockSeconds();
  const player = useRealmsPlayer();
  const signedIn = status === "signed-in";
  const history = useRecentResults(RECENT_FINISHED, player.data, signedIn && player.data !== null, "frontier");
  const games = directory.data?.games ?? [];
  const finished = signedIn ? (history.data?.games ?? []) : [];
  const settled = useSettledGames();
  const opening = calendar.data ? seasonOpening(calendar.data.phases, now) : null;
  const betweenSeasons = calendar.isSuccess && opening === null;
  const lastSeason = betweenSeasons && settled.data ? (endedSeasons(games, settled.data)[0] ?? null) : null;
  const known = directory.isSuccess;
  const board = known
    ? playBoard({ signedIn, games, finished, lastSeason, seenResults: readSeenResults() })
    : undefined;
  const ownResults = signedIn ? resultsGap(player, history) : null;
  const lastResults = betweenSeasons && board?.lead === null ? gapOf("results", settled) : null;
  const gaps = [gapOf("season", calendar), ownResults ?? lastResults].filter((gap): gap is SourceGap => gap !== null);
  const identityFailure =
    status === "loading" && identityError !== null ? { error: identityError, retry: retryIdentity } : null;
  return { identityFailure, directory, now, games, finished, signedIn, sessionStatus: status, board, gaps, opening };
};

export type PlayFacts = ReturnType<typeof usePlayFacts>;
