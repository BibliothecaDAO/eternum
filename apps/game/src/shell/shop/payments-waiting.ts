import type { PackForSale, ShopItemKind } from "@bibliothecadao/eternum/game-client";

import { DOLLARS_FLIGHT, holdOnce, SHOP_ITEM_FLIGHT, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { words } from "@/ui/design-system/kit/words";

import type { SendHold } from "../value/passkey-send";
import { purchaseSummary } from "./fragment-payment";
import { orderOfPaid, type ShopOrder } from "./fragments-route";
import { type PaymentInFlight, usePaymentInFlight } from "./payment-in-flight";
import { SEAL_CALL_WORDS } from "./seal-sales";

type ShopGood = "seal" | `pack-${PackForSale}` | `fragments-${number}` | `item-${ShopItemKind}`;

interface DollarsWaiting {
  readonly order: ShopOrder;
  readonly title: string;
  readonly line: string;
  readonly isKept: boolean;
}

export interface PaymentsWaiting {
  readonly wordFor: (good: ShopGood) => string | null;
  readonly dollars: DollarsWaiting | null;
  readonly isSpending: boolean;
}

export const goodOf = (order: ShopOrder): ShopGood => {
  if (typeof order === "number") return `fragments-${order}`;
  return order.kind === "seal" ? "seal" : `pack-${order.packId}`;
};

export const useDollarsHold = (order: ShopOrder, line: string = words.wallet.checkWallet): SendHold => ({
  isTaken: useInFlight("dollars", DOLLARS_FLIGHT) !== undefined,
  during: async (pay) => {
    let sending: ReturnType<typeof pay> | null = null;
    await holdOnce("dollars", DOLLARS_FLIGHT, { order, line }, () => {
      const kept = new Promise<void>((keep) => {
        sending = pay(keep);
      });
      return Promise.race([sending, kept]);
    });
    return sending;
  },
});

export const isWalletAsked = ({ hash, nonce }: PaymentInFlight): boolean => hash === null && nonce !== null;

export const deliveryLine = (order: ShopOrder): string =>
  typeof order === "number" ? words.fragmentsPage.delivering : words.fragmentsPage.deliveringItem;

export const usePaymentsWaiting = (account: string | null, gameId: number | null): PaymentsWaiting => {
  const kept = usePaymentInFlight(account ?? "");
  const asked = useInFlight("dollars", DOLLARS_FLIGHT);
  const seal = useInFlight("seal", gameId);
  const item = useInFlight("shopItem", SHOP_ITEM_FLIGHT);
  const dollars = dollarsWaiting(kept, asked);
  return {
    dollars,
    isSpending: seal !== undefined || item !== undefined,
    wordFor: (good) => {
      if (good === "seal" && seal) return SEAL_CALL_WORDS[seal].busy;
      if (dollars && goodOf(dollars.order) === good) return waitingWord(dollars.order);
      return item && good === `item-${item}` ? words.shop.getting : null;
    },
  };
};

const dollarsWaiting = (
  kept: PaymentInFlight | null,
  asked: { order: ShopOrder; line: string } | undefined,
): DollarsWaiting | null => {
  if (kept) {
    const order = orderOfPaid(kept);
    const line = isWalletAsked(kept) ? words.wallet.checkWallet : deliveryLine(order);
    return { order, title: purchaseSummary(order).label, line, isKept: true };
  }
  return asked ? { ...asked, title: purchaseSummary(asked.order).label, isKept: false } : null;
};

const waitingWord = (order: ShopOrder): string =>
  typeof order !== "number" && order.gift ? words.shop.gifting : words.shop.getting;
