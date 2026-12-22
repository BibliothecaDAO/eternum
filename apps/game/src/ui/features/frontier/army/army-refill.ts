import type { Account } from "starknet";
import { DEEP_DEPTH } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { toast } from "@/ui/features/event-feed/notify";
import { words } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import { useAccountItemCount } from "../value/shop-items";
import { useHeldItemCommands } from "../shop/held-item";
import { heldItemPress, type HeldItemCommands, type HeldItemPress } from "../shop/held-item-press";
import { useShopOpener } from "../shop/shop-sheet";
import { playOnApplied } from "@/audio/sound-cues";

type RefillableArmy = Pick<DockArmy, "stamina" | "ethereal" | "nextRefill">;

export const staminaRefillPress = (army: RefillableArmy, commands: HeldItemCommands, held: number | undefined) =>
  army.nextRefill !== undefined && army.nextRefill > 0 && army.ethereal !== DEEP_DEPTH
    ? heldItemPress(held, commands)
    : null;

export interface ArmyRefillState {
  press: HeldItemPress;
  busy: string | undefined;
  run: () => void;
}

export const useArmyRefill = (army: (RefillableArmy & Pick<DockArmy, "explorerId">) | null): ArmyRefillState | null => {
  const { setup, account } = useGame();
  const commands = useHeldItemCommands();
  const held = useAccountItemCount("StaminaRefill");
  const sending = useInFlight("refill", army?.explorerId ?? null) !== undefined;
  const openShop = useShopOpener();
  const press = army && staminaRefillPress(army, commands, held);
  if (!press) return null;
  const refill = () =>
    void sendOnce("refill", army.explorerId, true, () =>
      setup.systemCalls.use_item({
        signer: account.account as unknown as Account,
        itemKind: "StaminaRefill",
        explorerId: army.explorerId,
      }),
    )
      .then(playOnApplied("army.refill"))
      .catch((error: unknown) => toast.failed(error, words.refillFailed));
  return {
    press,
    busy: sending ? words.refilling : undefined,
    run: press.action === "use" ? refill : () => openShop?.(),
  };
};
