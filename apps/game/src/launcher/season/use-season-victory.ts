import { useLocation, useNavigate } from "react-router-dom";

import { openedFrom } from "@/shell/frame/opened-from";
import { type DirectoryGame, gameRefOf, isAspectSeason } from "@/shell/herald";
import { aspectRaceStandings, seasonTitle } from "@/shell/season";
import { resultsHref } from "@/shell/season-tab/results-link";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { ISLANDS_PATH } from "../places-route";
import type { VictoryFacts } from "../victory/victory-screen";
import type { ResultState, RosterState } from "./season-screen";
import { outcomeOf, useBoardOnlySeason, useRaceResult } from "./use-season-result";

const useSeasonEnd = (season: DirectoryGame) => {
  const raced = isAspectSeason(season) ? season : null;
  const race = useRaceResult(raced);
  const board = useBoardOnlySeason(raced ? null : season);
  if (!raced) return { outcome: board?.outcome ?? null, result: board?.result ?? null, retry: retryOf(board?.roster) };
  const { winner } = aspectRaceStandings(raced.aspect_race, raced.aspect_members ?? null);
  return { outcome: outcomeOf(winner), result: race, retry: retryOf(race) };
};

const retryOf = (read: RosterState | ResultState | null | undefined) => (read?.state === "failed" ? read.retry : null);

export const useSeasonVictory = (season: DirectoryGame): VictoryFacts => {
  const navigate = useNavigate();
  const here = useLocation();
  const { outcome, result, retry } = useSeasonEnd(season);
  const own = result?.state === "read" ? result : null;
  const isWon = own !== null && own.aspect !== null && own.aspect === outcome?.aspect;
  return {
    title: isWon ? words.fightResult.victory : seasonTitle(season),
    line: outcome?.line ?? null,
    figures: own?.figures.map(({ value, label }) => ({ value, caption: label })) ?? [],
    failure: retry && { line: failureLine("results"), retry },
    playAgain: () => navigate(ISLANDS_PATH),
    home: () => navigate("/"),
    results: () => navigate(resultsHref(gameRefOf(season)), { state: openedFrom(here) }),
    share: own?.share ?? null,
  };
};
