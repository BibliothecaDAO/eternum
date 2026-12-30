import { type AchievementCounts, achievementCountsOf, gloryAmount } from "@bibliothecadao/eternum/game-client";
import { type HeraldPlayerStructure, readGameRows } from "@bibliothecadao/eternum/game-sync";
import { type AspectId, aspects } from "@bibliothecadao/types";
import { useQuery } from "@tanstack/react-query";

import { isGameOver } from "@/runtime/world/directory";
import { requireOpenShard } from "@/runtime/world/shards";
import { seasonOnePlayersQuery } from "@/services/identity/season-one-players";
import { seasonZeroPlayerQuery } from "@/services/identity/season-zero-player";

import { type DirectoryGame, fetchGamesOf, fetchWholeAspectRoster, gameRefOf } from "../herald";
import { seasonRealm } from "../season-pick";
import { seasonNumber } from "../season";
import { seasonZeroStanding } from "./archive/archive";
import { seasonOneStanding } from "./archive/season-one";
import { numberOf, rowsOf } from "./race-home";

const RECORD_MODELS = ["Achievement", "RaceMember"] as const;

export interface SeasonRecord {
  season: number;
  counts: AchievementCounts;
  glory: number;
  rank: number | null;
}

interface PlayedSeason {
  game: DirectoryGame;
  season: number;
  realm: HeraldPlayerStructure;
}

const playedSeasonOf = (game: DirectoryGame): PlayedSeason[] => {
  const realm = seasonRealm(game);
  const season = seasonNumber(game);
  return game.mode === "frontier" && realm && season !== null ? [{ game, season, realm }] : [];
};

const isAspect = (aspect: number | null): aspect is AspectId => aspects.some(({ id }) => id === aspect);

const finalRankOf = async ({ game, realm: { aspect, entity_id } }: PlayedSeason): Promise<number | null> => {
  if (!isGameOver(game) || !isAspect(aspect)) return null;
  const { members } = await fetchWholeAspectRoster(gameRefOf(game), aspect);
  const member = members.find((each) => Number(each.entity_id) === entity_id);
  return member && BigInt(member.glory) > 0n ? member.rank : null;
};

const readSeason = async (player: string, played: PlayedSeason): Promise<SeasonRecord> => {
  const { game, season, realm } = played;
  const { url } = await requireOpenShard(game.chainId);
  const [snapshot, rank] = await Promise.all([
    readGameRows(url, { id: game.game_id, models: RECORD_MODELS, owner: player }),
    finalRankOf(played),
  ]);
  const ownRows = (model: (typeof RECORD_MODELS)[number]) =>
    rowsOf(snapshot, model).filter(({ entity_id }) => numberOf(entity_id) === realm.entity_id);
  const member = ownRows("RaceMember")[0];
  const counted = ownRows("Achievement").map(({ achievement, count }) => ({
    achievement: numberOf(achievement),
    count: BigInt(String(count)),
  }));
  return {
    season,
    rank,
    glory: member ? gloryAmount(String(member.glory)) : 0,
    counts: achievementCountsOf(counted, member ? BigInt(String(member.contribution)) : 0n),
  };
};

const readPlayerRecord = async (player: string): Promise<SeasonRecord[]> => {
  const games = await fetchGamesOf(player);
  return Promise.all(games.flatMap(playedSeasonOf).map((played) => readSeason(player, played)));
};

export const usePlayerRecord = (player: string) =>
  useQuery({
    queryKey: ["shell", "player-record", player],
    queryFn: () => readPlayerRecord(player),
    staleTime: 30_000,
  });

const NOTHING_COUNTED: AchievementCounts = new Map();

const archivedRecords = (rows: { zero: number | null; one: number | null }): SeasonRecord[] => [
  ...(rows.zero === null
    ? []
    : [{ season: 0, counts: NOTHING_COUNTED, glory: 0, rank: seasonZeroStanding(rows.zero).rank }]),
  ...(rows.one === null ? [] : [{ season: 1, counts: NOTHING_COUNTED, ...seasonOneStanding(rows.one) }]),
];

export const useArchivedRecords = (realmsId: string) => {
  const zero = useQuery(seasonZeroPlayerQuery(realmsId));
  const one = useQuery(seasonOnePlayersQuery(realmsId));
  return {
    error: zero.error ?? one.error,
    refetch: () => Promise.all([zero, one].filter(({ isError }) => isError).map(({ refetch }) => refetch())),
    data: zero.data && one.data && archivedRecords({ zero: zero.data.own, one: one.data.own }),
  };
};
