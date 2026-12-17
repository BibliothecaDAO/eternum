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

export const SEASON_ONE_CARRY = { label: "From Season 1" } as const;

interface SeasonOneHolding extends SeasonThanksPlayer {
  glory: string;
  fragments: number;
  sealed: boolean;
}

const seasonOneCarryId = (credit: "fragments" | "seal", realmsId: string): string =>
  `season-1-carry:${credit}:${realmsId.toLowerCase()}`;

export const seasonOneCarries = ({ glory, fragments, sealed, ...player }: SeasonOneHolding) => {
  const { label } = SEASON_ONE_CARRY;
  const carried = { chainId: player.chainId, realmsId: player.realmsId, glory };
  const fragmentsKept = { ...player, id: seasonOneCarryId("fragments", player.realmsId), amount: fragments, label };
  const sealKept = { ...player, id: seasonOneCarryId("seal", player.realmsId), label };
  return [
    ...(BigInt(glory) > 0n ? [{ kind: "glory", body: carried } as const] : []),
    ...(fragments > 0 ? [{ kind: "fragments", body: fragmentsKept } as const] : []),
    ...(sealed ? [{ kind: "seal", body: sealKept } as const] : []),
  ];
};

export type SeasonOneCarry = ReturnType<typeof seasonOneCarries>[number];
