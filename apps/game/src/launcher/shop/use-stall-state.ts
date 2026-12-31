import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import { bundleForFragments, formatDollars } from "@bibliothecadao/types";
import { useRef, useState } from "react";

import type { SealFor } from "@/shell/shop/seal-sales";
import { button, read } from "@/three/ui/ui-kit";
import { row, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "../windows/failure-text";
import type { StallState } from "./stall-shelf";
import { useItemPurchase } from "./use-item-purchase";
import type { ShopTab, ShopView } from "./use-shop-view";

const itemIn = (open: string | null): ShopItemKind | null =>
  open?.startsWith("item-") ? (open.slice("item-".length) as ShopItemKind) : null;

export const useStallState = (view: ShopView, signIn: StallState["signIn"] = null): StallState => {
  const [open, setOpen] = useState<string | null>(null);
  const [sealFor, chooseSealFor] = useState<SealFor>("me");
  const shelf = useRef<{ tab: ShopTab; at: number } | null>(null);
  const kind = itemIn(open) ?? "StaminaRefill";
  const purchase = useItemPurchase(kind, view.buyItem);
  return {
    open,
    toggle: (key) => setOpen((now) => (now === key ? null : key)),
    show: setOpen,
    sealFor,
    chooseSealFor,
    signIn,
    shelfAt: (tab) => {
      if (shelf.current?.tab !== tab) shelf.current = { tab, at: 0 };
      return {
        at: shelf.current.at,
        moved: (at) => {
          shelf.current = { tab, at };
        },
      };
    },
    payForItem: (shop): UiChildren => {
      const missing = purchase.price - shop.fragments;
      if (missing <= 0)
        return [
          row(
            [
              button(words.shop.payFragments(purchase.price), purchase.buy, {
                kind: "send",
                size: "small",
                iconUrl: courtIcon("fragment"),
                busy: purchase.isSending ? words.shop.getting : undefined,
              }),
              purchase.outcome === "bought" && read(words.shop.itemBought(kind), { shrink: true }),
            ],
            { gap: 12, align: "center" },
          ),
          failureText(purchase.outcome === "failed" ? words.shop.itemFailed : null),
        ];
      const bundle = shop.canBuyNow ? bundleForFragments(missing) : null;
      if (!bundle)
        return [
          row(
            [
              button(words.shop.payFragments(purchase.price), null, {
                kind: "send",
                size: "small",
                iconUrl: courtIcon("fragment"),
                disabled: true,
              }),
              read(words.shop.youHave(shop.fragments), { shrink: true }),
            ],
            { gap: 12, align: "center" },
          ),
        ];
      const payBundle = shop.inDollars(bundle.fragments);
      return [
        read(words.shop.short(shop.fragments, bundle.fragments, bundle.cents)),
        button(words.shop.getFragments(bundle.fragments, formatDollars(bundle.cents)), payBundle, {
          kind: "send",
          size: "small",
          disabled: payBundle === null,
          busy: shop.waitingFor(`fragments-${bundle.fragments}`) ?? undefined,
        }),
      ];
    },
  };
};
