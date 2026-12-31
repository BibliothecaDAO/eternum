import { purchaseShowcase, purchaseSummary } from "@/shell/shop/fragment-payment";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { windowKit } from "@/three/game-ui/window-kit";
import { words } from "@/ui/design-system/kit/words";

import { shopWindow } from "../shop-window";
import { rewardRows } from "../reward-rows";

interface PackWindowProps {
  order: Exclude<ShopOrder, number>;
  questBonusPercent: number | null;
  pay: () => void;
  onClose: () => void;
}

export const PackWindow = ({ order, questBonusPercent, pay, onClose }: PackWindowProps) => {
  const { title, rewards } = purchaseShowcase(order, questBonusPercent);
  return shopWindow({
    title,
    close: onClose,
    body: () => [
      ...rewardRows(rewards),
      order.gift && windowKit().notice({ tint: "muted", line: words.shop.giftNote }),
    ],
    actions: [
      windowKit().button(words.fragmentsPage.pay(purchaseSummary(order).cents), pay, {
        kind: "primary",
        size: "large",
      }),
    ],
  });
};
