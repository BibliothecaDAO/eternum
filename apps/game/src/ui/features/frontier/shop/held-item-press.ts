import { DEEP_DEPTH } from "@bibliothecadao/eternum";

import type { DockArmy } from "../hud/dock-armies";

export interface HeldItemPress {
  action: "use" | "shop";
  held: number;
}

export interface HeldItemCommands {
  useItem: boolean;
  shop: boolean;
}

export const heldItemPress = (held: number | undefined, commands: HeldItemCommands): HeldItemPress | null => {
  if (held === undefined || !commands.useItem) return null;
  if (held > 0) return { action: "use", held };
  return commands.shop ? { action: "shop", held } : null;
};

export type RefillableArmy = Pick<DockArmy, "stamina" | "ethereal" | "nextRefill">;

export const cannotExplore = ({ stamina }: Pick<RefillableArmy, "stamina">): boolean =>
  stamina !== undefined && stamina.current < stamina.perExplore;

export const staminaRefillPress = (army: RefillableArmy, commands: HeldItemCommands, held: number | undefined) =>
  army.nextRefill !== undefined && army.nextRefill > 0 && army.ethereal !== DEEP_DEPTH
    ? heldItemPress(held, { ...commands, shop: commands.shop && cannotExplore(army) })
    : null;
