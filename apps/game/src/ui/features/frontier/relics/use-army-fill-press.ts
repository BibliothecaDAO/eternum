import { configManager } from "@bibliothecadao/eternum";

import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";

import { useHeldItemCommands } from "../shop/held-item";
import { useAccountItemCount } from "../value/shop-items";
import { ARMY_RELIC_MODELS, readArmyRelics, relicFillPress } from "./army-relics";

export const useArmyFillPress = (explorerId: number, ethereal: number | undefined) => {
  const now = useCurrentBlockTimestamp();
  const commands = useHeldItemCommands();
  const held = useAccountItemCount("FillRelics");
  const relics = useNativeSelection(ARMY_RELIC_MODELS, (store) =>
    readArmyRelics(store, configManager.getActiveGameId(), explorerId, now),
  );
  return relicFillPress(relics, commands, ethereal, held);
};
