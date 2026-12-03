import type { Account } from "starknet";
import { DEEP_DEPTH } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { toast } from "@/ui/features/event-feed/notify";
import { REFILL_FAILED } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import { useFragmentCommandEnabled } from "../value/fragments";
import { useAccountItemCount } from "../value/shop-items";
import { useShopOpener } from "../shop/shop-sheet";
import { RefillButton } from "./refill";
import { playOnApplied } from "@/audio/sound-cues";

interface RefillCommands {
  useItem: boolean;
  shop: boolean;
}

export const showsStaminaRefill = (
  army: Pick<DockArmy, "stamina" | "ethereal">,
  commands: RefillCommands,
  held: number | undefined,
): boolean =>
  commands.useItem &&
  held !== undefined &&
  (held > 0 || commands.shop) &&
  army.stamina !== undefined &&
  army.ethereal !== DEEP_DEPTH &&
  army.stamina.current < army.stamina.max;

const useRefillCommands = (): RefillCommands => {
  const useItem = useFragmentCommandEnabled("UseItem");
  const buyItem = useFragmentCommandEnabled("BuyItem");
  const openShop = useShopOpener();
  return { useItem, shop: buyItem && openShop !== null };
};

export const useArmyShowsRefill = (army: Pick<DockArmy, "stamina" | "ethereal">): boolean =>
  showsStaminaRefill(army, useRefillCommands(), useAccountItemCount("StaminaRefill"));

export const ArmyRefill = ({ army }: { army: DockArmy }) => {
  const { setup, account } = useGame();
  const commands = useRefillCommands();
  const held = useAccountItemCount("StaminaRefill");
  const sending = useInFlight("refill", army.explorerId) !== undefined;
  const openShop = useShopOpener();
  if (!showsStaminaRefill(army, commands, held)) return null;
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
  return <RefillButton held={held} refilling={sending} onRefill={useRefill} onShop={() => openShop?.()} />;
};
