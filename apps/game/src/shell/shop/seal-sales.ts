import type { SealCall } from "@/hooks/store/use-actions-in-flight";
import { words } from "@/ui/design-system/kit/words";

import type { DirectPurchaseTarget } from "./fragments-route";

export const SEAL_CALL_WORDS = {
  buy_seal: {
    get busy() {
      return words.shop.getting;
    },
    get failed() {
      return words.shop.passFailed;
    },
  },
  buy_gift_seal: {
    get busy() {
      return words.shop.gifting;
    },
    get failed() {
      return words.shop.giftFailed;
    },
  },
} satisfies Record<SealCall, { busy: string; failed: string }>;

export type SealFor = "me" | "gift";

interface SealSale {
  readonly target: DirectPurchaseTarget;
  readonly spend: (() => unknown) | null;
  readonly dollars: boolean;
  readonly busy: string | null;
}

type SealSales = Record<SealFor, SealSale | null>;

export const sealSales = ({
  held,
  me,
  gift,
  dollars,
}: {
  held: boolean;
  me: Pick<SealSale, "spend" | "busy">;
  gift: Pick<SealSale, "spend" | "busy">;
  dollars: boolean;
}): SealSales => ({
  me: held ? null : soldSeal({ ...me, target: { kind: "seal" }, dollars }),
  gift: soldSeal({ ...gift, target: { kind: "seal", gift: true }, dollars }),
});

const soldSeal = (sale: SealSale): SealSale | null => (sale.spend || sale.dollars ? sale : null);

export const firstSealFor = (sales: SealSales): SealFor => (sales.me ? "me" : "gift");
