import type { RedeemCodeKind } from "@realms-world/identity";

import { words } from "@/ui/design-system/kit/words";

export type PreregistrationPrize =
  | { kind: RedeemCodeKind; count: number }
  | { kind: "realms-nft"; count: number }
  | { kind: "fragments"; count: number; amount: number };

interface PrizeLevel {
  players: number;
  prizes: readonly PreregistrationPrize[];
}

export const PREREGISTRATION: { season: number; levels: readonly PrizeLevel[] } = {
  season: 2,
  levels: [
    { players: 100, prizes: [{ kind: "welcome-pack", count: 20 }] },
    { players: 250, prizes: [{ kind: "seal", count: 15 }] },
    { players: 500, prizes: [{ kind: "fragments", count: 20, amount: 500 }] },
    {
      players: 750,
      prizes: [
        { kind: "seal", count: 15 },
        { kind: "fragments", count: 5, amount: 2_000 },
      ],
    },
    {
      players: 1_000,
      prizes: [
        { kind: "realms-nft", count: 1 },
        { kind: "fragments", count: 8, amount: 2_500 },
      ],
    },
  ],
};

export const prizeText = (prize: PreregistrationPrize) =>
  prize.kind === "fragments"
    ? words.preseason.prize.fragments(prize.count, prize.amount)
    : words.preseason.prize[prize.kind](prize.count);
