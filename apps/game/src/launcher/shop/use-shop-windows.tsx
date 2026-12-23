import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import { useCallback, useState } from "react";

import { firstSealFor, type SealFor } from "@/shell/shop/seal-sales";

import { ItemWindow } from "./item-window";
import { SealWindow } from "./seal-window";
import type { ShopView } from "./use-shop-view";

export const useShopWindows = (view: ShopView) => {
  const [item, askItem] = useState<ShopItemKind | null>(null);
  const [sealFor, setSealFor] = useState<SealFor | null>(null);
  const closeSeal = useCallback(() => setSealFor(null), []);
  return {
    askSeal: () => setSealFor(firstSealFor(view.sales)),
    askItem,
    windows: (
      <>
        {sealFor && <SealWindow view={view} sealFor={sealFor} choose={setSealFor} onClose={closeSeal} />}
        {item && <ItemWindow kind={item} view={view} onClose={() => askItem(null)} />}
      </>
    ),
  };
};
