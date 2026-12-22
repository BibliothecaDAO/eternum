import type { ReactNode } from "react";
import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";

import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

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
  busy,
  disabled = false,
  gives,
  onUse,
  onShop,
}: {
  item: ShopItemKind;
  press: HeldItemPress;
  busy?: string;
  disabled?: boolean;
  gives?: ReactNode;
  onUse: () => void;
  onShop: () => void;
}) => {
  const uses = press.action === "use";
  return (
    <HudButton
      kind={uses ? "primary" : "secondary"}
      tone={uses ? undefined : "muted"}
      size="sm"
      icon={shopItemMeaning(item)}
      busy={busy}
      disabled={uses && disabled}
      data-held-item={item}
      data-held-item-press={press.action}
      onClick={uses ? onUse : onShop}
    >
      <span className="tabular-nums">{words.shop.itemShort(item, press.held)}</span>
      {uses && gives}
      {!uses && <Icon name="shop" size={14} alt={words.shop.title} />}
    </HudButton>
  );
};
