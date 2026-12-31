import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import { bundleForFragments, formatDollars } from "@bibliothecadao/types";

import { windowKit } from "@/three/game-ui/window-kit";
import type { UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "../windows/failure-text";
import { shopWindow } from "./shop-window";
import { useItemPurchase } from "./use-item-purchase";
import type { ShopView } from "./use-shop-view";

interface ItemWindowProps {
  kind: ShopItemKind;
  view: Pick<ShopView, "buyItem" | "fragments" | "canBuyNow" | "inDollars">;
  onClose: () => void;
}

export const ItemWindow = ({ kind, view, onClose }: ItemWindowProps) => {
  const purchase = useItemPurchase(kind, view.buyItem);
  const isBought = purchase.outcome === "bought";
  const title = isBought ? words.shop.itemBought(kind) : words.shop.items[kind].name;
  return shopWindow({
    title,
    over: (phone) => phone && [windowKit().read(title, { align: "center" })],
    close: onClose,
    body: () =>
      isBought
        ? [windowKit().button(words.shop.done, onClose, { kind: "send", size: "large" })]
        : [
            windowKit().read(words.shop.items[kind].detail, { align: "center" }),
            failureText(purchase.outcome === "failed" ? words.shop.itemFailed : null),
            ...payNodes(),
          ],
  });

  function payNodes(): UiChildren {
    const missing = purchase.price - view.fragments;
    const held = windowKit().read(words.shop.youHave(view.fragments), { align: "center" });
    if (missing <= 0)
      return [
        held,
        windowKit().button(words.shop.payFragments(purchase.price), purchase.buy, {
          kind: "primary",
          size: "large",
          iconUrl: courtIcon("fragment"),
          busy: purchase.isSending ? words.shop.getting : undefined,
        }),
      ];
    const bundle = view.canBuyNow ? bundleForFragments(missing) : null;
    if (!bundle)
      return [
        held,
        windowKit().button(words.shop.payFragments(purchase.price), null, { size: "large", disabled: true }),
      ];
    const payBundle = view.inDollars(bundle.fragments);
    return [
      failureText(words.shop.short(view.fragments, bundle.fragments, bundle.cents)),
      windowKit().button(
        words.shop.getFragments(bundle.fragments, formatDollars(bundle.cents)),
        () => {
          onClose();
          payBundle?.();
        },
        { kind: "send", size: "large", disabled: payBundle === null },
      ),
    ];
  }
};
