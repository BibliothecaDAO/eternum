import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import { bundleForFragments, formatDollars } from "@bibliothecadao/types";

import { button, read } from "@/three/ui/ui-kit";
import type { UiChildren } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "../windows/failure-text";
import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import { shopBanner } from "./shop-banner";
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
  useSmallWindow(
    smallWindow({
      title: isBought ? words.shop.itemBought(kind) : words.shop.items[kind].name,
      banner: shopBanner(iconUrl(shopItemMeaning(kind), 256)),
      close: onClose,
      body: () =>
        isBought
          ? [button(words.shop.done, onClose, { kind: "send", size: "large" })]
          : [
              read(words.shop.items[kind].detail, { align: "center" }),
              failureText(purchase.outcome === "failed" ? words.shop.itemFailed : null),
              ...payNodes(),
            ],
    }),
  );
  return null;

  function payNodes(): UiChildren {
    const missing = purchase.price - view.fragments;
    const held = read(words.shop.youHave(view.fragments), { align: "center" });
    if (missing <= 0)
      return [
        held,
        button(words.shop.payFragments(purchase.price), purchase.buy, {
          kind: "primary",
          size: "large",
          iconUrl: iconUrl("fragment"),
          busy: purchase.isSending ? words.shop.getting : undefined,
        }),
      ];
    const bundle = view.canBuyNow ? bundleForFragments(missing) : null;
    if (!bundle)
      return [held, button(words.shop.payFragments(purchase.price), null, { size: "large", disabled: true })];
    const payBundle = view.inDollars(bundle.fragments);
    return [
      failureText(words.shop.short(view.fragments, bundle.fragments, bundle.cents)),
      button(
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
