import type { Account } from "starknet";
import { configManager } from "@bibliothecadao/eternum";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { RELIC_WORDS } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { playOnApplied } from "@/audio/sound-cues";

import { HeldItemButton, useHeldItemCommands } from "../shop/held-item";
import { useShopOpener } from "../shop/shop-sheet";
import { useAccountItemCount } from "../value/shop-items";
import { ARMY_RELIC_MODELS, readArmyRelics, relicFillPress } from "./army-relics";

export const ArmyFillRelics = ({ explorerId, ethereal }: { explorerId: number; ethereal?: number }) => {
  const { setup, account } = useGame();
  const now = useCurrentBlockTimestamp();
  useNativeRevision(ARMY_RELIC_MODELS);
  const commands = useHeldItemCommands();
  const openShop = useShopOpener();
  const held = useAccountItemCount("FillRelics");
  const switching = useInFlight("army", explorerId) !== undefined;
  const filling = useInFlight("relics", explorerId) !== undefined;
  const relics = readArmyRelics(setup.store, configManager.getActiveGameId(), explorerId, now);
  const press = relicFillPress(relics, commands, ethereal, held);
  if (press === null) return null;
  const fill = () =>
    sendOnce("relics", explorerId, true, () =>
      setup.systemCalls.use_item({
        signer: account.account as unknown as Account,
        itemKind: "FillRelics",
        explorerId,
      }),
    )
      .then(playOnApplied("relic.chest"))
      .catch((error: unknown) => toast.failed(error, RELIC_WORDS.fillFailed));
  return (
    <HeldItemButton
      item="FillRelics"
      press={press}
      disabled={switching || filling}
      busy={filling ? RELIC_WORDS.filling : undefined}
      onUse={fill}
      onShop={() => openShop?.()}
    />
  );
};
