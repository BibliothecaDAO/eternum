export const FRONTIER_SEASONS = [
  { season: 1, gamesFrom: "2026-11-01T00:00:00Z" },
  { season: 2, gamesFrom: "2026-12-14T00:00:00Z" },
] as const;

export const frontierSeasonAt = (startsAt: number): number =>
  (FRONTIER_SEASONS.findLast(({ gamesFrom }) => Date.parse(gamesFrom) <= startsAt) ?? FRONTIER_SEASONS[0]).season;

export const FRONTIER_SEASON = FRONTIER_SEASONS[FRONTIER_SEASONS.length - 1]!.season;
