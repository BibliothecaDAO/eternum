import { starknetWalletCredit } from "@bibliothecadao/eternum/starknet-wallet-grant";
import { isPackForSale, type NativeFactStore, type PackForSale } from "@bibliothecadao/eternum/game-client";
import { creditKeyOf, giftLine, SEAL_CREDIT, sealGiftLine, type SentGift } from "@realms-world/identity";

import { words } from "@/ui/design-system/kit/words";

export const GIFT_MODELS = ["FragmentCredit", "PackCredit", "Seal"] as const;

type GiftOf<Kind extends string, Fields = object> = { kind: Kind; line: string; reason: string | null } & Fields;

export type AccountGift =
  | GiftOf<"fragments", { amount: number }>
  | GiftOf<"pack", { packId: PackForSale }>
  | GiftOf<"seal">
  | GiftOf<"bunker", { amount: number }>;

export interface GiftAccount {
  readonly chainId: string;
  readonly gameId: number;
  readonly account: bigint;
}

interface AccountGifts {
  readonly fresh: AccountGift[];
  readonly unlisted: string[];
}

export const readAccountGifts = (
  store: Pick<NativeFactStore, "get" | "rows">,
  at: GiftAccount,
  sent: readonly SentGift[],
): AccountGifts => {
  const here = sent.filter((gift) => isSentHere(gift, at));
  const gifts: AccountGifts = { fresh: [], unlisted: [] };
  const take = (credit: string, line: string, gift: (reason: string | null) => AccountGift) => {
    const records = here.filter((record) => record.credit === credit);
    const fresh = records.find((record) => !record.past);
    if (records.length === 0) gifts.unlisted.push(line);
    else if (fresh) gifts.fresh.push(gift(reasonOf(fresh)));
  };
  const bunker = starknetWalletCredit(at.account).id;
  for (const row of ownRows(store.rows("FragmentCredit"), at)) {
    const line = giftLine(at.gameId, BigInt(row.id));
    const amount = Number(row.amount);
    if (BigInt(row.id) === bunker)
      gifts.fresh.push({ kind: "bunker", line, amount, reason: words.gifts.starknetWallet });
    else take(creditKeyOf(BigInt(row.id)), line, (reason) => ({ kind: "fragments", line, amount, reason }));
  }
  for (const row of ownRows(store.rows("PackCredit"), at)) {
    const packId = row.pack_id;
    if (!isPackForSale(packId)) continue;
    const line = giftLine(at.gameId, BigInt(row.id));
    take(creditKeyOf(BigInt(row.id)), line, (reason) => ({ kind: "pack", line, packId, reason }));
  }
  if (store.get("Seal", { game_id: at.gameId, account: at.account })) {
    const line = sealGiftLine(at.gameId);
    take(SEAL_CREDIT, line, (reason) => ({ kind: "seal", line, reason }));
  }
  return gifts;
};

const ownRows = <Row extends { game_id: number; account: bigint }>(rows: Iterable<Row>, at: GiftAccount) =>
  [...rows].filter((row) => row.game_id === at.gameId && BigInt(row.account) === at.account);

const isSentHere = (gift: SentGift, at: GiftAccount) =>
  (gift.gameId === null || gift.gameId === at.gameId) &&
  (gift.chainId === null || BigInt(gift.chainId) === BigInt(at.chainId));

const reasonOf = ({ reason }: SentGift): string | null => {
  switch (reason?.kind) {
    case undefined:
      return null;
    case "label":
      return reason.label;
    case "friend":
      return words.gifts.friendReached(reason.friend);
    case "inviter":
      return words.gifts.sharedWithInviter(reason.inviter);
  }
};
