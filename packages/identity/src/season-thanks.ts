export type SeasonThanksCredit = "fragments" | "pack";

export const seasonThanksCreditId = (credit: SeasonThanksCredit, realmsId: string): string =>
  `season-1-thanks:${credit}:${realmsId.toLowerCase()}`;
