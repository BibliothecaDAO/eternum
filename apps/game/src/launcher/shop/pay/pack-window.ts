import { purchaseShowcase, purchaseSummary } from "@/shell/shop/fragment-payment";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { button, notice } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../../windows/small-window";
import { useSmallWindow } from "../../windows/window-slot";
import { shopBanner } from "../shop-banner";
import { rewardRows } from "../reward-rows";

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
      banner: shopBanner(art),
      close: onClose,
      body: () => [...rewardRows(rewards), order.gift && notice({ tint: "muted", line: words.shop.giftNote })],
      actions: [button(words.fragmentsPage.pay(purchaseSummary(order).cents), pay, { kind: "primary", size: "large" })],
    }),
  );
  return null;
};
