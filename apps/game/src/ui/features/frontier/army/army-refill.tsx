import type { Account } from "starknet";
import { DEEP_DEPTH } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { toast } from "@/ui/features/event-feed/notify";
import { REFILLING, REFILL_FAILED, SHOP_WORDS } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import { useAccountItemCount } from "../value/shop-items";
import { HeldItemButton, useHeldItemCommands } from "../shop/held-item";
import { heldItemPress, type HeldItemCommands } from "../shop/held-item-press";
import { useShopOpener } from "../shop/shop-sheet";
import { playOnApplied } from "@/audio/sound-cues";

export const staminaRefillPress = (
  army: Pick<DockArmy, "stamina" | "ethereal">,
  commands: HeldItemCommands,
  held: number | undefined,
) =>
  army.stamina !== undefined && army.ethereal !== DEEP_DEPTH && army.stamina.current < army.stamina.max
    ? heldItemPress(held, commands)
    : null;

export const useArmyShowsRefill = (army: Pick<DockArmy, "stamina" | "ethereal">): boolean =>
  staminaRefillPress(army, useHeldItemCommands(), useAccountItemCount("StaminaRefill")) !== null;

export const ArmyRefill = ({ army }: { army: DockArmy }) => {
  const { setup, account } = useGame();
  const commands = useHeldItemCommands();
  const held = useAccountItemCount("StaminaRefill");
  const sending = useInFlight("refill", army.explorerId) !== undefined;
  const openShop = useShopOpener();
  const press = staminaRefillPress(army, commands, held);
  if (press === null) return null;
  const useRefill = () =>
    sendOnce("refill", army.explorerId, true, () =>
      setup.systemCalls.use_item({
        signer: account.account as unknown as Account,
        itemKind: "StaminaRefill",
        explorerId: army.explorerId,
      }),
    )
      .then(playOnApplied("army.refill"))
      .catch((error: unknown) => toast.failed(error, REFILL_FAILED));
  return (
    <HeldItemButton
      item="StaminaRefill"
      press={press}
      busy={sending ? REFILLING : undefined}
      onUse={useRefill}
      onShop={() => openShop?.()}
    >
      <span className="tabular-nums">{SHOP_WORDS.refillItemShort(press.held)}</span>
    </HeldItemButton>
  );
};
