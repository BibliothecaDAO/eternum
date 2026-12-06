export const SEASON_THANKS = { fragments: 100, packId: "Expedition", label: "Season 1 thanks" } as const;

export type SeasonThanksCredit = "fragments" | "pack";

interface SeasonThanksPlayer {
  chainId: string;
  gameId: number;
  realmsId: string;
}

export const seasonThanksCreditId = (credit: SeasonThanksCredit, realmsId: string): string =>
  `season-1-thanks:${credit}:${realmsId.toLowerCase()}`;

export const seasonThanksCredits = (player: SeasonThanksPlayer) =>
  [
    {
      kind: "fragments",
      body: { ...player, id: seasonThanksCreditId("fragments", player.realmsId), amount: SEASON_THANKS.fragments },
    },
    {
      kind: "pack",
      body: { ...player, id: seasonThanksCreditId("pack", player.realmsId), packId: SEASON_THANKS.packId },
    },
  ] as const;

export type SeasonThanksCreditOf = ReturnType<typeof seasonThanksCredits>[number];
