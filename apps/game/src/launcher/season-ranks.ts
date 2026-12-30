import { useMemo } from "react";

import { normalizeLeaderboardAddress } from "@/services/leaderboard/landing-leaderboard-service";
import { gloryRankOf } from "@/shell/glory-rank";
import { gameRefOf, isAspectSeason, useAllAspectRosters, useDirectory } from "@/shell/herald";
import { chooseSeason } from "@/shell/season-pick";
import type { Rank } from "@/three/ui/parts/ranked-face";

type Roster = NonNullable<ReturnType<typeof useAllAspectRosters>[number]["data"]>;

type ReadRank = (account: string | null) => Rank | undefined;

const ranksOfRoster = new WeakMap<Roster, ReadonlyMap<string, Rank | undefined>>();

const ranksIn = (roster: Roster): ReadonlyMap<string, Rank | undefined> => {
  const read = ranksOfRoster.get(roster);
  if (read) return read;
  const ranks = new Map(
    roster.members.flatMap(({ owner, eternal_glory }) => {
      const player = normalizeLeaderboardAddress(owner);
      return player === null ? [] : [[player, gloryRankOf(eternal_glory)] as const];
    }),
  );
  ranksOfRoster.set(roster, ranks);
  return ranks;
};

export const useSeasonRanks = (): ReadRank => {
  const games = useDirectory().data?.games;
  const season = useMemo(() => games && chooseSeason(games, true), [games]);
  const rosters = useAllAspectRosters(season && isAspectSeason(season) ? gameRefOf(season) : null);
  return (account) => {
    const player = normalizeLeaderboardAddress(account);
    if (player === null) return undefined;
    return rosters.flatMap(({ data }) => (data ? [ranksIn(data).get(player)] : [])).find((rank) => rank !== undefined);
  };
};
