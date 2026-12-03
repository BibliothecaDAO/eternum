import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import type { ReactNode } from "react";

import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { HudButton } from "@/ui/design-system/kit/hud-elements";

import { useFragmentCommandEnabled } from "../value/fragments";
import type { HeldItemCommands, HeldItemPress } from "./held-item-press";
import { useShopOpener } from "./shop-sheet";

export const useHeldItemCommands = (): HeldItemCommands => {
  const useItem = useFragmentCommandEnabled("UseItem");
  const buyItem = useFragmentCommandEnabled("BuyItem");
  const openShop = useShopOpener();
  return { useItem, shop: buyItem && openShop !== null };
};

export const HeldItemButton = ({
  item,
  press,
  kind = "secondary",
  busy,
  disabled = false,
  onUse,
  onShop,
  children,
}: {
  item: ShopItemKind;
  press: HeldItemPress;
  kind?: "primary" | "secondary";
  busy?: string;
  disabled?: boolean;
  onUse: () => void;
  onShop: () => void;
  children: ReactNode;
}) => (
  <HudButton
    kind={kind}
    size="sm"
    icon={shopItemMeaning(item)}
    busy={busy}
    disabled={press.action === "use" && disabled}
    data-held-item={item}
    data-held-item-press={press.action}
    onClick={press.action === "use" ? onUse : onShop}
  >
    {children}
  </HudButton>
);
