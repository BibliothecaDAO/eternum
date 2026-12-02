import type { Account } from "starknet";
import { DEEP_DEPTH } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { toast } from "@/ui/features/event-feed/notify";
import { REFILL_FAILED } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import { useFragmentCommandEnabled } from "../value/fragments";
import { useAccountItemCount } from "../value/shop-items";
import { RefillButton } from "./refill";
import { playOnApplied } from "@/audio/sound-cues";

export const canUseStaminaRefill = (
  army: Pick<DockArmy, "stamina" | "ethereal">,
  canUseItem: boolean,
  held: number | undefined,
): boolean =>
  canUseItem &&
  held !== undefined &&
  held > 0 &&
  army.stamina !== undefined &&
  army.ethereal !== DEEP_DEPTH &&
  army.stamina.current < army.stamina.max;

export const useArmyRefillAvailable = (army: Pick<DockArmy, "stamina" | "ethereal">): boolean => {
  const canUseItem = useFragmentCommandEnabled("UseItem");
  const held = useAccountItemCount("StaminaRefill");
  return canUseStaminaRefill(army, canUseItem, held);
};

export const ArmyRefill = ({ army }: { army: DockArmy }) => {
  const { setup, account } = useGame();
  const canUseItem = useFragmentCommandEnabled("UseItem");
  const held = useAccountItemCount("StaminaRefill");
  const sending = useInFlight("refill", army.explorerId) !== undefined;
  if (!canUseStaminaRefill(army, canUseItem, held)) return null;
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
  return <RefillButton held={held} refilling={sending} onRefill={useRefill} />;
};
