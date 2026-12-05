import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";

import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { SHOP_WORDS } from "@/ui/design-system/kit/words";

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
  label,
  spent = false,
  onUse,
  onShop,
}: {
  item: ShopItemKind;
  press: HeldItemPress;
  busy?: string;
  disabled?: boolean;
  label?: string;
  spent?: boolean;
  onUse: () => void;
  onShop: () => void;
}) => {
  const uses = press.action === "use";
  const ready = uses && !spent;
  return (
    <HudButton
      kind={ready ? "primary" : "secondary"}
      tone={ready ? undefined : "muted"}
      size="sm"
      icon={shopItemMeaning(item)}
      busy={busy}
      disabled={spent || (uses && disabled)}
      data-held-item={item}
      data-held-item-press={spent ? "spent" : press.action}
      onClick={uses ? onUse : onShop}
    >
      <span className="tabular-nums">{label ?? SHOP_WORDS.itemShort(item, press.held)}</span>
      {!uses && !spent && <Icon name="shop" size={14} alt={SHOP_WORDS.title} />}
    </HudButton>
  );
};
