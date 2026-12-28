import { useEffect, useLayoutEffect } from "react";
import { type NavigateFunction, useLocation, useNavigate } from "react-router-dom";

import { useMonotonicLoadingProgress } from "@/game-entry/loading-progress";
import { primeGameEntry } from "@/game-entry-preload";
import { buildPlayHref } from "@/play/navigation/play-route";
import { isGameLive } from "@/runtime/world/directory";
import { useRemovedDevice } from "@/shell/account-state";
import { entryHref } from "@/shell/game-links";
import { type DirectoryGame, gameRefOf } from "@/shell/herald";
import { gameKey, type PlayItem } from "@/shell/play/play-board";
import { type PlayFacts, usePlayFacts } from "@/shell/play/play-facts";
import { directoryDay, endedOn, seasonDayLabel, seasonDaysOf, seasonTitle } from "@/shell/season";
import { isRehearsal } from "@/shell/season-pick";
import { resultsHref } from "@/shell/season-tab/results-link";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { countdownLine } from "@/ui/design-system/kit/clock-line";
import { words } from "@/ui/design-system/kit/words";

import { usePlaceFailure } from "../place-failure";
import { holdAtTheGate, isHeldFor, useGameAtTheGate, useWaitsToEnter } from "../gate/crossing";
import { GAMES_PATH, NEXT_SEASON_PATH } from "../places-route";
import { usePlaceDoors } from "../use-place-doors";
import { usePurse } from "../use-purse";
import { type GameDoor, GAMES_IN_ORDER, type GamesByMode, type GamesFacts, type OpenGame } from "./games-screen";
import { enterTheMatch } from "../standing";
import { useBlitzGames } from "./use-blitz-games";

const NEXT_SEASON = "next-season";
const MEADOW = "meadow";

const dayOf = (game: DirectoryGame, now: number) => seasonDayLabel(directoryDay(game, now).day, seasonDaysOf(game));

const stateOf = ({ game, verb }: PlayItem, now: number): string => {
  if (verb === "results") return endedOn(game) ?? words.play.ended;
  if (!isGameLive(game)) return countdownLine("starts", game.clock.start_main_at, now);
  return [words.blitzQueue.openNow, dayOf(game, now)].filter(Boolean).join(" · ");
};

const nameOf = (game: DirectoryGame): string =>
  [seasonTitle(game), words.gameSpeed(game.clock_scale)].filter(Boolean).join(" · ");

const signOf = ({ game, verb }: PlayItem, now: number): string =>
  verb !== "results" && isGameLive(game)
    ? [seasonTitle(game), dayOf(game, now)].filter(Boolean).join(" · ")
    : stateOf({ key: "", game, verb }, now);

const realmHref = (game: DirectoryGame): string =>
  buildPlayHref({
    ...gameRefOf(game),
    scene: "hex",
    bootMode: "direct",
    col: null,
    row: null,
    resumeScene: null,
    spectate: false,
  });

const useGameDoor = ({ signedIn, opening }: PlayFacts) => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const isAtTheGate = useGameAtTheGate() !== null;
  const removed = useRemovedDevice();
  const toGate = { word: words.app.enter, press: () => navigate(NEXT_SEASON_PATH) };
  const doorOf = ({ key, game, verb }: PlayItem): GameDoor | null => {
    if (verb === "results") return { word: words.app.results, press: () => navigate(resultsHref(gameRefOf(game))) };
    if (!isGameLive(game)) return opening && !isRehearsal(game) ? toGate : null;
    if (removed)
      return {
        word: removed.label,
        note: removed.error ?? removed.line,
        press: removed.pending ? null : removed.signInAgain,
      };
    const href = verb === "resume" ? realmHref(game) : entryHref(game);
    if (isAtTheGate) return { word: words.app.enter, href, press: enterTheMatch };
    return {
      word: signedIn && verb === "play" ? words.homeStep.found : words.app.enter,
      href: signedIn ? href : undefined,
      press: () => {
        if (isHeldFor(key)) return enterTheMatch();
        primeGameEntry();
        if (signedIn) navigate(href);
        else requestSignIn(href);
      },
    };
  };
  return { toGate, doorOf };
};

const upcomingSeason = ({ opening, board, now }: PlayFacts) =>
  opening && board && (!board.lead || board.lead.verb === "results")
    ? {
        name: words.seasonNamed(opening.season),
        state: countdownLine("starts", opening.startsAt, now),
        sign: countdownLine("starts", opening.startsAt, now),
      }
    : null;

const itemsOf = ({ board }: PlayFacts): PlayItem[] =>
  board ? [board.lead, ...board.others].filter((each) => each !== null) : [];

const useFrontierGames = (facts: PlayFacts): readonly OpenGame[] => {
  const { now } = facts;
  const { toGate, doorOf } = useGameDoor(facts);
  const upcoming = upcomingSeason(facts);
  return [
    ...(upcoming ? [{ key: NEXT_SEASON, ...upcoming, isOpen: false, entry: toGate }] : []),
    ...itemsOf(facts).map((item) => ({
      key: item.key,
      name: nameOf(item.game),
      state: stateOf(item, now),
      sign: signOf(item, now),
      isOpen: item.verb !== "results" && isGameLive(item.game),
      entry: doorOf(item),
    })),
  ];
};

const realmOf = (facts: PlayFacts, key: string): DirectoryGame | undefined =>
  itemsOf(facts).find((item) => item.key === key && item.verb === "resume")?.game;

const goToRealm = (navigate: NavigateFunction, game: DirectoryGame): void => {
  navigate(realmHref(game), { replace: true });
  holdAtTheGate(gameKey(game));
};

const isStillRead = ({ board, gaps }: PlayFacts): boolean =>
  board === undefined || gaps.some(({ service, kind }) => service === "season" && kind === "pending");

const pickedFrom = (games: GamesByMode, key: string | null): OpenGame | null => {
  const all = GAMES_IN_ORDER.flatMap((mode) => games[mode]);
  return all.find((game) => game.key === key) ?? all.find(({ entry }) => entry !== null) ?? all[0] ?? null;
};

export const useGamesFacts = () => {
  const facts = usePlayFacts();
  const frontier = useFrontierGames(facts);
  const blitz = useBlitzGames(facts.signedIn);
  const navigate = useNavigate();
  const purse = usePurse();
  const ways = usePlaceDoors();
  const { pathname, state: address } = useLocation();
  const atTheGate = useGameAtTheGate();
  const waitsToEnter = useWaitsToEnter();
  const percent = useMonotonicLoadingProgress();
  const { picked: pickedBefore = null, isBeneath = false } = (address ?? {}) as {
    picked?: string;
    isBeneath?: boolean;
  };
  const pickedKey = atTheGate ?? pickedBefore;
  const games = isStillRead(facts) ? null : { frontier, blitz: blitz.games, eternum: [] };
  const picked = games && pickedFrom(games, pickedKey);
  const resumed = picked ? realmOf(facts, picked.key) : undefined;
  const waitsBehind = pathname === GAMES_PATH && !isBeneath && resumed !== undefined;
  const isEnteredNext = resumed !== undefined;
  useEffect(() => {
    if (isEnteredNext) primeGameEntry();
  }, [isEnteredNext]);
  useLayoutEffect(() => {
    if (!waitsBehind) return;
    goToRealm(navigate, resumed);
  }, [waitsBehind, resumed, navigate]);
  const pick = (key: string) => {
    const realm = realmOf(facts, key);
    if (realm) goToRealm(navigate, realm);
    else navigate(GAMES_PATH, { replace: true, state: { picked: key } });
  };
  const foundsBehind =
    atTheGate === null && !isEnteredNext && picked?.isOpen === true && games!.frontier.includes(picked);
  const behind = resumed && picked ? picked.key : foundsBehind ? MEADOW : null;
  const screen: GamesFacts = {
    games,
    picked,
    pick,
    percentEntered: atTheGate !== null && waitsToEnter ? percent : null,
    failure: usePlaceFailure(facts),
    purse,
    ways,
  };
  return { screen, behind, foundsBehind, queue: blitz.queue, leaveQueue: blitz.leave };
};
