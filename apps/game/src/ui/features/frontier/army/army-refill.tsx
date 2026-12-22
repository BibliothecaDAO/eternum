import "./army-refill.css";

import type { Account } from "starknet";
import { DEEP_DEPTH } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { toast } from "@/ui/features/event-feed/notify";
import { Icon } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import { useAccountItemCount } from "../value/shop-items";
import { HeldItemButton, useHeldItemCommands } from "../shop/held-item";
import { heldItemPress, type HeldItemCommands } from "../shop/held-item-press";
import { useShopOpener } from "../shop/shop-sheet";
import { playOnApplied } from "@/audio/sound-cues";

type RefillableArmy = Pick<DockArmy, "stamina" | "ethereal" | "nextRefill">;

export const staminaRefillPress = (army: RefillableArmy, commands: HeldItemCommands, held: number | undefined) =>
  army.nextRefill !== undefined && army.nextRefill > 0 && army.ethereal !== DEEP_DEPTH
    ? heldItemPress(held, commands)
    : null;

export const useArmyShowsRefill = (army: RefillableArmy): boolean =>
  staminaRefillPress(army, useHeldItemCommands(), useAccountItemCount("StaminaRefill")) !== null;

export const RefillGain = ({ gain }: { gain: number }) => (
  <span className="army-refill__gain tabular-nums" data-refill-gain={gain}>
    <Icon name="stamina" size={14} alt={words.stamina} />
    {words.shop.refillGives(gain)}
  </span>
);

export const NextRefillLine = ({ army }: { army: RefillableArmy }) =>
  army.stamina && army.nextRefill ? (
    <p className="army-refill__next" data-next-refill={army.nextRefill}>
      {words.shop.nextRefill(army.nextRefill, army.stamina.max)}
    </p>
  ) : null;

export const ArmyRefill = ({ army, spelled = false }: { army: DockArmy; spelled?: boolean }) => {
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
      .catch((error: unknown) => toast.failed(error, words.refillFailed));
  return (
    <HeldItemButton
      item="StaminaRefill"
      press={press}
      busy={sending ? words.refilling : undefined}
      gives={!spelled && army.nextRefill && <RefillGain gain={army.nextRefill} />}
      onUse={useRefill}
      onShop={() => openShop?.()}
    />
  );
};
