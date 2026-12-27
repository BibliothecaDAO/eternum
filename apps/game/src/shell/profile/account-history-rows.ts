import { CODE_PURCHASES, type AccountCredit, type AccountHistory, type AccountPurchase } from "@realms-world/identity";
import { formatDate, formatDollars, sharedWords } from "@bibliothecadao/types";
import { isPackForSale } from "@bibliothecadao/eternum/game-client";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { DirectoryGame } from "../herald";
import { ARCHIVED_SEASONS } from "../season-tab/archive/archive";
import { gameTitle } from "../season-tab/game-title";
import { purchaseSummary } from "../shop/fragment-payment";
import type { DirectPurchaseTarget, ShopOrder } from "../shop/fragments-route";

interface AccountHistoryRow {
  key: string;
  at: number;
  icon: IconMeaning;
  title: string;
  detail: string;
}

export interface CreditRow extends AccountHistoryRow {
  fragments: number | null;
}

export interface PurchaseRow extends AccountHistoryRow {
  price: string;
  refunded: boolean;
}

export const purchaseRowsOf = ({ purchases }: AccountHistory): PurchaseRow[] => purchases.flatMap(purchaseRow);

export const creditRowsOf = ({ credits, redeemed }: AccountHistory, games: readonly DirectoryGame[]): CreditRow[] => [
  ...credits.flatMap((credit) => creditRow(credit, games)),
  ...redeemed.map(redeemedRow),
];

const orderOf = ({ target }: AccountPurchase): ShopOrder | null => {
  if (target.kind === "fragments") return target.fragments;
  const gift = target.gift ? { gift: true as const } : {};
  if (target.kind === "seal") return { kind: "seal", ...gift };
  return isPackForSale(target.packId) ? { kind: "pack", packId: target.packId, ...gift } : null;
};

const purchaseRow = (purchase: AccountPurchase): PurchaseRow[] => {
  const order = orderOf(purchase);
  if (order === null) return [];
  const { icon, label } = purchaseSummary(order);
  return [
    {
      key: purchase.id,
      at: purchase.paidAt,
      icon,
      title: typeof order !== "number" && order.gift ? words.shop.giftOf(label) : label,
      detail: `${formatDate(purchase.paidAt)} · ${words.fragmentsPage.rails[purchase.rail]}`,
      price: formatDollars(purchase.cents),
      refunded: purchase.refunded,
    },
  ];
};

const gameNameOf = (games: readonly DirectoryGame[], credit: AccountCredit) => {
  const game = [...games, ...ARCHIVED_SEASONS].find(
    (entry) => entry.chainId === credit.chainId && entry.game_id === credit.gameId,
  );
  return game && gameTitle(game);
};

const creditTarget = (credit: AccountCredit): DirectPurchaseTarget | null => {
  if (credit.kind === "seal") return { kind: "seal" };
  if (credit.kind === "pack")
    return credit.packId && isPackForSale(credit.packId) ? { kind: "pack", packId: credit.packId } : null;
  return credit.codeKind ? CODE_PURCHASES[credit.codeKind] : null;
};

export const fragmentsFace = (fragments: number): Pick<CreditRow, "icon" | "title" | "fragments"> => ({
  icon: "fragment",
  title: words.fragmentsPage.pack(fragments),
  fragments,
});

const givenFace = (target: DirectPurchaseTarget): Pick<CreditRow, "icon" | "title"> => {
  const { icon, label } = purchaseSummary(target);
  return { icon, title: target.kind === "seal" ? sharedWords.ancientSeal.one : label };
};

const creditFace = (credit: AccountCredit): Pick<CreditRow, "icon" | "title" | "fragments"> | null => {
  if (credit.kind === "fragments") return fragmentsFace(credit.amount ?? 0);
  const target = creditTarget(credit);
  if (!target) return null;
  const { icon, title } = givenFace(target);
  return { icon, title: credit.kind === "code" ? words.shop.giftCodeOf(title) : title, fragments: null };
};

const creditRow = (credit: AccountCredit, games: readonly DirectoryGame[]): CreditRow[] => {
  const face = creditFace(credit);
  if (!face) return [];
  const detail = [credit.label, gameNameOf(games, credit)].filter(Boolean).join(" · ");
  return [{ key: credit.id, at: credit.createdAt, ...face, detail }];
};

const redeemedRow = ({ kind, redeemedAt }: AccountHistory["redeemed"][number]): CreditRow => {
  return {
    key: `code:${kind}:${redeemedAt}`,
    at: redeemedAt,
    ...givenFace(CODE_PURCHASES[kind]),
    detail: words.purchases.codeRedeemed,
    fragments: null,
  };
};
