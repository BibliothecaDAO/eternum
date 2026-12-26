import type { PackForSale } from "@bibliothecadao/eternum/game-client";

import { DOLLARS_FLIGHT, holdOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useSealPayment } from "@/hooks/store/use-seal-payment";
import { words } from "@/ui/design-system/kit/words";

import type { SendHold } from "../value/passkey-send";
import { purchaseSummary } from "./fragment-payment";
import { orderOfPaid, type ShopOrder } from "./fragments-route";
import { usePaymentInFlight } from "./payment-in-flight";
import { SEAL_CALL_WORDS } from "./seal-sales";

type ShopGood = "seal" | `pack-${PackForSale}` | `fragments-${number}`;

interface PaymentsWaiting {
  readonly asked: { readonly title: string; readonly line: string } | null;
  readonly sealWord: string | null;
  readonly canAskDollars: (order: ShopOrder) => boolean;
  readonly isKept: (order: ShopOrder) => boolean;
}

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

export const usePaymentsWaiting = (account: string | null, gameId: number | null): PaymentsWaiting => {
  const payment = usePaymentInFlight(account ?? "");
  const kept = payment && orderOfPaid(payment);
  const asked = useInFlight("dollars", DOLLARS_FLIGHT) ?? null;
  const { sending: sealCall } = useSealPayment(gameId);
  return {
    asked: kept === null && asked ? { title: purchaseSummary(asked.order).label, line: asked.line } : null,
    sealWord: sealCall ? SEAL_CALL_WORDS[sealCall].busy : dollarsWordFor("seal", kept ?? asked?.order ?? null),
    canAskDollars: (order) => !(goodOf(order) === "seal" && sealCall) && (kept !== null || asked === null),
    isKept: (order) => kept !== null && goodOf(kept) === goodOf(order),
  };
};

const goodOf = (order: ShopOrder): ShopGood => {
  if (typeof order === "number") return `fragments-${order}`;
  return order.kind === "seal" ? "seal" : `pack-${order.packId}`;
};

const dollarsWordFor = (good: ShopGood, dollars: ShopOrder | null): string | null => {
  if (dollars === null || goodOf(dollars) !== good) return null;
  return typeof dollars !== "number" && dollars.gift ? words.shop.gifting : words.shop.getting;
};
