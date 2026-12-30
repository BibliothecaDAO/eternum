import { useFragmentCommandEnabled } from "../value/fragments";
import type { HeldItemCommands } from "./held-item-press";
import { useShopOpener } from "./shop-opener";

export const useHeldItemCommands = (): HeldItemCommands => {
  const useItem = useFragmentCommandEnabled("UseItem");
  const buyItem = useFragmentCommandEnabled("BuyItem");
  const openShop = useShopOpener();
  return { useItem, shop: buyItem && openShop !== null };
};
