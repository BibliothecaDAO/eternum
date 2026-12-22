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

type CarriedAccount = Pick<SeasonThanksPlayer, "chainId" | "realmsId">;

const seasonOneCarryId = (realmsId: string): string => `season-1-carry:fragments:${realmsId.toLowerCase()}`;

export const eternalCarries = ({
  glory,
  skins,
  chainId,
  realmsId,
}: CarriedAccount & { glory: string; skins: readonly number[] }) => [
  ...(BigInt(glory) > 0n ? [{ kind: "glory", body: { chainId, realmsId, glory } } as const] : []),
  ...skins.map((skin) => ({ kind: "skin", body: { chainId, realmsId, skin } }) as const),
];

export const fragmentsCarries = ({ fragments, ...player }: SeasonThanksPlayer & { fragments: number }) =>
  fragments > 0
    ? [
        {
          kind: "fragments",
          body: {
            ...player,
            id: seasonOneCarryId(player.realmsId),
            amount: fragments,
            label: SEASON_ONE_CARRY.label,
          },
        } as const,
      ]
    : [];

export type FragmentsCarry = ReturnType<typeof fragmentsCarries>[number];
