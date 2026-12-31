import { nativeFragmentConstants, SEAL_PRICE_CENTS } from "@bibliothecadao/eternum/game-client";

import { useEffect, useRef } from "react";

import { windowKit } from "@/three/game-ui/window-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { column } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import type { SealFor } from "@/shell/shop/seal-sales";
import { purchaseItems } from "@/ui/features/frontier/value/shop-items";

import { shopWindow } from "./shop-window";
import { rewardRows } from "./reward-rows";
import type { ShopView } from "./use-shop-view";

const { SEAL_FRAGMENTS } = nativeFragmentConstants;

const giftNote = () => windowKit().notice({ tint: "muted", line: words.shop.giftNote });

interface SealWindowProps {
  view: ShopView;
  sealFor: SealFor;
  choose: (sealFor: SealFor) => void;
  onClose: () => void;
}

export const SealWindow = ({ view, sealFor, choose, onClose }: SealWindowProps) => {
  const { sales, fragments, questBonusPercent, inDollars } = view;
  const sale = sales[sealFor];
  const gone = sale === null;
  const payDollars = sale && inDollars(sale.target);
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  const isShort = fragments < SEAL_FRAGMENTS;
  const paysInFragments = sale !== null && sale.spend !== null && (!isShort || sale.busy !== null || !sale.dollars);
  const paymentKind = paysInFragments && sale.dollars ? "send" : "primary";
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
  const title = sealFor === "gift" ? words.shop.giftPass : words.shop.pass;
  return shopWindow({
    title,
    over: (phone) => phone && [windowKit().read(title, { align: "center" })],
    close: onClose,
    body: (width, _height, phone) => [
      sales.me &&
        sales.gift &&
        windowKit().tabs({
          label: words.shop.pass,
          phone,
          chosen: sealFor,
          choose,
          choices: [
            { key: "me", label: words.shop.forMe },
            { key: "gift", label: words.shop.asGift },
          ],
        }),
      windowKit().read(words.shop.passOptional, { align: "center" }),
      ...rewardRows(purchaseItems({ kind: "seal" }, questBonusPercent)),
      sales.gift && (sealFor === "gift" ? giftNote() : column([], { height: heightWithin(giftNote(), width) })),
      paysInFragments && windowKit().read(words.shop.youHave(fragments), { align: "center" }),
      paysInFragments &&
        windowKit().button(words.shop.payFragments(SEAL_FRAGMENTS), () => void spendFragments(), {
          kind: paymentKind,
          iconUrl: courtIcon("fragment"),
          disabled: isShort,
          busy: sale.busy ?? undefined,
        }),
      sale?.dollars &&
        windowKit().button(
          words.fragmentsPage.pay(SEAL_PRICE_CENTS),
          () => {
            onClose();
            payDollars?.();
          },
          { kind: paymentKind, disabled: payDollars === null },
        ),
    ],
  });
};
