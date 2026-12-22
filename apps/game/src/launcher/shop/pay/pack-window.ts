import { purchaseShowcase, purchaseSummary } from "@/shell/shop/fragment-payment";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { button, notice } from "@/three/ui/ui-kit";
import { image, row } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../../windows/small-window";
import { useSmallWindow } from "../../windows/window-slot";
import { rewardRows } from "../reward-rows";

export const PRODUCT_ART = 124;

interface PackWindowProps {
  order: Exclude<ShopOrder, number>;
  questBonusPercent: number | null;
  pay: () => void;
  onClose: () => void;
}

export const PackWindow = ({ order, questBonusPercent, pay, onClose }: PackWindowProps) => {
  const { art, title, rewards } = purchaseShowcase(order, questBonusPercent);
  useSmallWindow(
    smallWindow({
      title,
      close: onClose,
      body: () => [
        row([image(art, PRODUCT_ART)], { justify: "center" }),
        ...rewardRows(rewards),
        order.gift && notice({ tint: "muted", line: words.shop.giftNote }),
        button(words.fragmentsPage.pay(purchaseSummary(order).cents), pay, { kind: "primary", size: "large" }),
      ],
    }),
  );
  return null;
};
