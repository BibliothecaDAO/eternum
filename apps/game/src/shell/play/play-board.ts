import { isGameOver } from "@/runtime/world/directory";

import type { DirectoryGame } from "../herald";
import { isAccelerated } from "../season";
import { chooseSeason, hasSeasonRealm, isOpenFrontier, isRehearsal } from "../season-pick";

type PlayVerb = "resume" | "play" | "results";

export type PlayItem = {
  key: string;
  verb: PlayVerb | null;
  game: DirectoryGame;
};

type PlayBoard = {
  lead: PlayItem | null;
  others: PlayItem[];
};

export type PlayBoardFacts = {
  signedIn: boolean;
  games: readonly DirectoryGame[];
  finished: readonly DirectoryGame[];
  lastSeason: DirectoryGame | null;
  seenResults: ReadonlySet<string>;
};

export const gameKey = (game: Pick<DirectoryGame, "chainId" | "game_id">) => `${game.chainId}:${game.game_id}`;

const LEAD_ORDER: readonly ((item: PlayItem) => boolean)[] = [
  (item) => item.verb === "resume",
  (item) => item.verb === "play",
  (item) => item.verb === "results",
];

export const playBoard = (facts: PlayBoardFacts): PlayBoard => {
  const items = [...frontierItems(facts), ...resultItems(facts)];
  const lead =
    LEAD_ORDER.map((matches) => items.find(matches)).find((item) => item !== undefined) ?? lastSeasonItem(facts);
  return { lead, others: otherItems(facts, lead) };
};

const gameItem = (game: DirectoryGame, verb: PlayVerb | null): PlayItem => ({
  key: gameKey(game),
  verb,
  game,
});

const frontierItems = ({ games, signedIn }: PlayBoardFacts): PlayItem[] => {
  const season = chooseSeason(games, signedIn);
  if (!season) return [];
  const live = season.status === "Live";
  if (signedIn && live && hasSeasonRealm(season)) return [gameItem(season, "resume")];
  return [gameItem(season, "play")];
};

const lastSeasonItem = ({ lastSeason }: PlayBoardFacts): PlayItem | null =>
  lastSeason && gameItem(lastSeason, "results");

const otherItems = ({ games, signedIn }: PlayBoardFacts, lead: PlayItem | null): PlayItem[] =>
  games
    .filter((game) => isOpenFrontier(game) && gameKey(game) !== lead?.key)
    .toSorted(
      (a, b) =>
        Number(b.status === "Live") - Number(a.status === "Live") ||
        Number(isRehearsal(a)) - Number(isRehearsal(b)) ||
        Number(isAccelerated(a)) - Number(isAccelerated(b)) ||
        b.clock.start_main_at - a.clock.start_main_at ||
        a.game_id - b.game_id,
    )
    .map((game) => {
      const live = game.status === "Live";
      const mine = signedIn && hasSeasonRealm(game);
      return gameItem(game, live && mine ? "resume" : "play");
    });

const resultItems = ({ signedIn, games, finished, seenResults }: PlayBoardFacts): PlayItem[] => {
  if (!signedIn) return [];
  const endedSeasons = games.filter(
    (game) => game.mode === "frontier" && !isRehearsal(game) && isGameOver(game) && hasSeasonRealm(game),
  );
  const unseen = [...endedSeasons, ...finished].filter(
    (game) => game.mode === "frontier" && !isRehearsal(game) && !seenResults.has(gameKey(game)),
  );
  const newest = unseen[0];
  return newest ? [gameItem(newest, "results")] : [];
};
