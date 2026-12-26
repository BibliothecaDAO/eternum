export const PAST_SEASONS = [0, 1] as const;
export type PastSeason = (typeof PAST_SEASONS)[number];
