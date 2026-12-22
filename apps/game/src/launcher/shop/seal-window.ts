import { nativeFragmentConstants, SEAL_PRICE_CENTS } from "@bibliothecadao/eternum/game-client";
import { bundleForFragments } from "@bibliothecadao/types";

import { button, icon, listRow, notice, tabs } from "@/three/ui/ui-kit";
import { image, row } from "@/three/ui/ui-node";
import { SEAL_ART_URL } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { SealFor } from "@/ui/features/frontier/shop/shop-confirm";
import { purchaseItems } from "@/ui/features/frontier/value/shop-items";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import type { ShopView } from "./use-shop-view";

const { SEAL_FRAGMENTS } = nativeFragmentConstants;
const ART = 116;
const ROW_ICON = 28;

interface SealWindowProps {
  view: ShopView;
  sealFor: SealFor;
  choose: (sealFor: SealFor) => void;
  onClose: () => void;
}

export const SealWindow = ({ view, sealFor, choose, onClose }: SealWindowProps) => {
  const { sales, fragments, questBonusPercent, canBuyNow, sellsInDollars, buy } = view;
  const sale = sales[sealFor];
  const missing = SEAL_FRAGMENTS - fragments;
  const bundle = missing > 0 ? bundleForFragments(missing) : null;
  useSmallWindow(
    smallWindow({
      title: sealFor === "gift" ? words.shop.giftPass : words.shop.pass,
      close: onClose,
      body: () => [
        sales.me &&
          sales.gift &&
          tabs({
            label: words.shop.pass,
            chosen: sealFor,
            choose,
            choices: [
              { key: "me", label: words.shop.forMe },
              { key: "gift", label: words.shop.asGift },
            ],
          }),
        row([image(SEAL_ART_URL, ART)], { justify: "center" }),
        ...purchaseItems({ kind: "seal" }, questBonusPercent).map((item) =>
          listRow({
            key: item.label,
            lead: [icon(iconUrl(item.icon), ROW_ICON)],
            title: item.figure,
            detail: item.label,
          }),
        ),
        sealFor === "gift" && notice({ tint: "muted", line: words.shop.giftNote }),
        sale?.spend &&
          bundle &&
          sellsInDollars &&
          notice({ tint: "muted", line: words.shop.short(fragments, bundle.fragments, bundle.cents) }),
        sale?.spend &&
          button(
            words.shop.payFragments(SEAL_FRAGMENTS),
            () => {
              void sale.spend?.();
              onClose();
            },
            {
              kind: "primary",
              iconUrl: iconUrl("fragment"),
              disabled: missing > 0,
              busy: sale.busy ?? undefined,
            },
          ),
        sale?.dollars &&
          button(
            words.fragmentsPage.pay(SEAL_PRICE_CENTS),
            () => {
              onClose();
              buy(sale.target);
            },
            { kind: sale.spend && missing <= 0 ? "secondary" : "primary", disabled: !canBuyNow },
          ),
      ],
    }),
  );
  return null;
};
