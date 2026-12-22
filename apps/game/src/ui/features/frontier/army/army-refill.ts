import { DEEP_DEPTH } from "@bibliothecadao/eternum";

import type { DockArmy } from "../hud/dock-armies";
import { useHeldItemCommands } from "../shop/held-item";
import { heldItemPress, type HeldItemCommands } from "../shop/held-item-press";
import { type HeldItemView, useHeldItemOnArmy } from "../shop/use-held-item";
import { useAccountItemCount } from "../value/shop-items";

type RefillableArmy = Pick<DockArmy, "stamina" | "ethereal" | "nextRefill">;

export const staminaRefillPress = (army: RefillableArmy, commands: HeldItemCommands, held: number | undefined) =>
  army.nextRefill !== undefined && army.nextRefill > 0 && army.ethereal !== DEEP_DEPTH
    ? heldItemPress(held, commands)
    : null;

export const useArmyRefill = (
  army: (RefillableArmy & Pick<DockArmy, "explorerId">) | null,
): HeldItemView | undefined => {
  const commands = useHeldItemCommands();
  const held = useAccountItemCount("StaminaRefill");
  return useHeldItemOnArmy("StaminaRefill", army?.explorerId ?? null, army && staminaRefillPress(army, commands, held));
};
