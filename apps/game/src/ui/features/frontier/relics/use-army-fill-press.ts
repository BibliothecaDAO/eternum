import { configManager } from "@bibliothecadao/eternum";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";

import { useHeldItemCommands } from "../shop/held-item";
import { useAccountItemCount } from "../value/shop-items";
import { ARMY_RELIC_MODELS, readArmyRelics, relicFillPress } from "./army-relics";

export const useArmyFillPress = (explorerId: number, ethereal: number | undefined) => {
  const { setup } = useGame();
  const now = useCurrentBlockTimestamp();
  useNativeRevision(ARMY_RELIC_MODELS);
  const commands = useHeldItemCommands();
  const held = useAccountItemCount("FillRelics");
  const relics = readArmyRelics(setup.store, configManager.getActiveGameId(), explorerId, now);
  return relicFillPress(relics, commands, ethereal, held);
};
