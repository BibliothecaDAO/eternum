import { SHOP_ITEM_PRICE, type ShopItemKind } from "@bibliothecadao/eternum/game-client";
import { useState } from "react";

import { playSound } from "@/audio/sound-cues";
import { holdOnce, SHOP_ITEM_FLIGHT, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { sendGameOrder } from "@/shell/game-order";
import { useAwaitDirectoryBlock, useDirectory } from "@/shell/herald";
import type { ShopGameRef } from "@/shell/shop/fragment-payment";

export type ItemPurchase = ReturnType<typeof useItemPurchase>;

export const useItemPurchase = (kind: ShopItemKind, seller: { game: ShopGameRef; owner: string } | null) => {
  const [outcome, setOutcome] = useState<"bought" | "failed" | null>(null);
  const directory = useDirectory();
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const isSending = useInFlight("shopItem", SHOP_ITEM_FLIGHT) !== undefined;

  const buy = async () => {
    if (!seller || isSending) return;
    setOutcome(null);
    try {
      const sent = await holdOnce("shopItem", SHOP_ITEM_FLIGHT, kind, async () => ({
        block: await sendGameOrder(seller.game, seller.owner, outcome === "failed", (client, signer) =>
          client.setup.systemCalls.buy_item({ signer, itemKind: kind, quantity: 1 }),
        ),
      }));
      if (sent === null) return;
      if (sent.block === null) void directory.refetch();
      else awaitDirectoryBlock(sent.block);
      playSound("shop.buy");
      setOutcome("bought");
    } catch (error) {
      console.error("shop_item_failed", { kind, error });
      setOutcome("failed");
    }
  };
  return { price: SHOP_ITEM_PRICE[kind], outcome, isSending, buy: () => void buy() };
};
