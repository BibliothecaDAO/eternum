import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import { bundleForFragments, formatDollars } from "@bibliothecadao/types";

import { button, read } from "@/three/ui/ui-kit";
import { image, row, type UiChildren } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "../windows/failure-text";
import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import { useItemPurchase } from "./use-item-purchase";
import type { ShopView } from "./use-shop-view";

const PICTURE = 100;

interface ItemWindowProps {
  kind: ShopItemKind;
  view: Pick<ShopView, "buyItem" | "fragments" | "canBuyNow" | "inDollars">;
  onClose: () => void;
}

export const ItemWindow = ({ kind, view, onClose }: ItemWindowProps) => {
  const purchase = useItemPurchase(kind, view.buyItem);
  const isBought = purchase.outcome === "bought";
  const picture = row([image(iconUrl(shopItemMeaning(kind), 256), PICTURE)], { justify: "center" });
  useSmallWindow(
    smallWindow({
      title: isBought ? words.shop.itemBought(kind) : words.shop.items[kind].name,
      close: onClose,
      body: () =>
        isBought
          ? [picture, button(words.shop.done, onClose, { kind: "primary", size: "large" })]
          : [
              picture,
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
        { kind: "primary", size: "large", disabled: payBundle === null },
      ),
    ];
  }
};
