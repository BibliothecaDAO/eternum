import { CODE_PURCHASES, type AccountCredit, type AccountHistory, type AccountPurchase } from "@realms-world/identity";
import { formatDollars } from "@bibliothecadao/types";
import { SHOP_PACK_IDS, type ShopPackId } from "@bibliothecadao/eternum/game-client";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { DirectoryGame } from "../herald";
import { gameTitle } from "../season-tab/history-row";
import { purchaseSummary } from "../shop/fragment-payment";
import type { DirectPurchaseTarget, ShopOrder } from "../shop/fragments-route";

export interface AccountHistoryRow {
  key: string;
  at: number;
  icon: IconMeaning;
  title: string;
  detail: string;
}

export interface PurchaseRow extends AccountHistoryRow {
  price: string;
  refunded: boolean;
}

export const purchaseRowsOf = ({ purchases }: AccountHistory): PurchaseRow[] => purchases.flatMap(purchaseRow);

export const creditRowsOf = (
  { credits, redeemed }: AccountHistory,
  games: readonly DirectoryGame[],
): AccountHistoryRow[] => [...credits.flatMap((credit) => creditRow(credit, games)), ...redeemed.map(redeemedRow)];

const isShopPackId = (packId: string): packId is ShopPackId => (SHOP_PACK_IDS as readonly string[]).includes(packId);

const orderOf = ({ target }: AccountPurchase): ShopOrder | null => {
  if (target.kind === "fragments") return target.fragments;
  const gift = target.gift ? { gift: true as const } : {};
  if (target.kind === "seal") return { kind: "seal", ...gift };
  return isShopPackId(target.packId) ? { kind: "pack", packId: target.packId, ...gift } : null;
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
      detail: `${words.purchases.day(purchase.paidAt)} · ${words.fragmentsPage.rails[purchase.rail]}`,
      price: formatDollars(purchase.cents),
      refunded: purchase.refunded,
    },
  ];
};

const gameNameOf = (games: readonly DirectoryGame[], credit: AccountCredit) => {
  const game = games.find((entry) => entry.chainId === credit.chainId && entry.game_id === credit.gameId);
  return game ? gameTitle(game) : words.purchases.game(credit.gameId);
};

const creditTarget = (credit: AccountCredit): DirectPurchaseTarget | null => {
  if (credit.kind === "seal") return { kind: "seal" };
  if (credit.kind === "pack")
    return credit.packId && isShopPackId(credit.packId) ? { kind: "pack", packId: credit.packId } : null;
  return credit.codeKind ? CODE_PURCHASES[credit.codeKind] : null;
};

const creditFace = (credit: AccountCredit): Pick<AccountHistoryRow, "icon" | "title"> | null => {
  if (credit.kind === "fragments") return { icon: "fragment", title: words.fragmentsPage.pack(credit.amount ?? 0) };
  const target = creditTarget(credit);
  if (!target) return null;
  const { icon, label } = purchaseSummary(target);
  return { icon, title: credit.kind === "code" ? words.shop.giftCodeOf(label) : label };
};

const creditRow = (credit: AccountCredit, games: readonly DirectoryGame[]): AccountHistoryRow[] => {
  const face = creditFace(credit);
  if (!face) return [];
  const detail = `${credit.label} · ${gameNameOf(games, credit)} · ${words.purchases.day(credit.createdAt)}`;
  return [{ key: credit.id, at: credit.createdAt, ...face, detail }];
};

const redeemedRow = ({ kind, redeemedAt }: AccountHistory["redeemed"][number]): AccountHistoryRow => {
  const { icon, label } = purchaseSummary(CODE_PURCHASES[kind]);
  return {
    key: `redeemed:${kind}`,
    at: redeemedAt,
    icon,
    title: label,
    detail: `${words.purchases.codeRedeemed} · ${words.purchases.day(redeemedAt)}`,
  };
};
