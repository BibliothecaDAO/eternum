import type { DockArmy } from "../hud/dock-armies";
import { useHeldItemCommands } from "../shop/held-item";
import { type RefillableArmy, staminaRefillPress } from "../shop/held-item-press";
import { type HeldItemView, useHeldItemOnArmy } from "../shop/use-held-item";
import { useAccountItemCount } from "../value/shop-items";

export const useArmyRefill = (
  army: (RefillableArmy & Pick<DockArmy, "explorerId">) | null,
): HeldItemView | undefined => {
  const commands = useHeldItemCommands();
  const held = useAccountItemCount("StaminaRefill");
  return useHeldItemOnArmy("StaminaRefill", army?.explorerId ?? null, army && staminaRefillPress(army, commands, held));
};
