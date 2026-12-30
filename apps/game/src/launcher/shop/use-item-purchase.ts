import { SHOP_ITEM_PRICE, type ShopItemKind } from "@bibliothecadao/eternum/game-client";
import { useState } from "react";

import { playSound } from "@/audio/sound-cues";
import { holdOnce, SHOP_ITEM_FLIGHT, useInFlight } from "@/hooks/store/use-actions-in-flight";
import type { SendShopOrder } from "@/shell/shop/shop-orders";
import { actionFailure } from "@/ui/features/event-feed/notify";

export const useItemPurchase = (kind: ShopItemKind, send: SendShopOrder | null) => {
  const [last, setLast] = useState<{ kind: ShopItemKind; outcome: "bought" | "failed" } | null>(null);
  const outcome = last?.kind === kind ? last.outcome : null;
  const isSending = useInFlight("shopItem", SHOP_ITEM_FLIGHT) !== undefined;

  const buy = async () => {
    if (!send || isSending) return;
    setLast(null);
    try {
      const sent = await holdOnce("shopItem", SHOP_ITEM_FLIGHT, kind, async () => {
        await send(
          (systemCalls, signer) => systemCalls.buy_item({ signer, itemKind: kind, quantity: 1 }),
          outcome === "failed",
        );
        return kind;
      });
      if (sent === null) return;
      playSound("shop.buy");
      setLast({ kind, outcome: "bought" });
    } catch (error) {
      actionFailure(error, "shop_item_failed");
      setLast({ kind, outcome: "failed" });
    }
  };
  return { price: SHOP_ITEM_PRICE[kind], outcome, isSending, buy: () => void buy() };
};
