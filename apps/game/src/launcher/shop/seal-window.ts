import { nativeFragmentConstants, SEAL_PRICE_CENTS } from "@bibliothecadao/eternum/game-client";
import { bundleForFragments } from "@bibliothecadao/types";

import { useEffect, useRef } from "react";

import { button, notice, read, tabs } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { column, image, row } from "@/three/ui/ui-node";
import { SEAL_ART_URL } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { SealFor } from "@/shell/shop/seal-sales";
import { purchaseItems } from "@/ui/features/frontier/value/shop-items";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import { rewardRows } from "./reward-rows";
import type { ShopView } from "./use-shop-view";

const { SEAL_FRAGMENTS } = nativeFragmentConstants;
const ART = 116;

const giftNote = () => notice({ tint: "muted", line: words.shop.giftNote });

interface SealWindowProps {
  view: ShopView;
  sealFor: SealFor;
  choose: (sealFor: SealFor) => void;
  onClose: () => void;
}

export const SealWindow = ({ view, sealFor, choose, onClose }: SealWindowProps) => {
  const { sales, fragments, questBonusPercent, canBuyNow, sellsInDollars, buy } = view;
  const sale = sales[sealFor];
  const gone = sale === null;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  const missing = SEAL_FRAGMENTS - fragments;
  const bundle = missing > 0 ? bundleForFragments(missing) : null;
  const shown = useRef<SealFor | null>(sealFor);
  useEffect(() => {
    shown.current = sealFor;
    return () => {
      shown.current = null;
    };
  }, [sealFor]);
  const spendFragments = async () => {
    await sale?.spend?.();
    if (shown.current === sealFor) onClose();
  };
  useSmallWindow(
    smallWindow({
      title: sealFor === "gift" ? words.shop.giftPass : words.shop.pass,
      close: onClose,
      body: (width, _height, phone) => [
        sales.me &&
          sales.gift &&
          tabs({
            label: words.shop.pass,
            face: "under",
            phone,
            chosen: sealFor,
            choose,
            choices: [
              { key: "me", label: words.shop.forMe },
              { key: "gift", label: words.shop.asGift },
            ],
          }),
        row([image(SEAL_ART_URL, ART)], { justify: "center" }),
        ...rewardRows(purchaseItems({ kind: "seal" }, questBonusPercent)),
        sales.gift && (sealFor === "gift" ? giftNote() : column([], { height: heightWithin(giftNote(), width) })),
        sale?.spend &&
          (bundle && sellsInDollars
            ? notice({ tint: "muted", line: words.shop.short(fragments, bundle.fragments, bundle.cents) })
            : read(words.shop.youHave(fragments), { align: "center" })),
        sale?.spend &&
          button(words.shop.payFragments(SEAL_FRAGMENTS), () => void spendFragments(), {
            kind: "primary",
            iconUrl: iconUrl("fragment"),
            disabled: missing > 0,
            busy: sale.busy ?? undefined,
          }),
        sale?.dollars &&
          button(
            words.fragmentsPage.pay(SEAL_PRICE_CENTS),
            () => {
              onClose();
              buy(sale.target);
            },
            { kind: sale.spend && missing <= 0 ? "secondary" : "primary", disabled: !canBuyNow || sale.busy !== null },
          ),
      ],
    }),
  );
  return null;
};
