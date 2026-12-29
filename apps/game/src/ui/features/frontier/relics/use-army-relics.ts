import { configManager } from "@bibliothecadao/eternum";

import { useTickSelection } from "@/hooks/helpers/use-native-facts";

import { useHeldItemCommands } from "../shop/held-item";
import { useAccountItemCount } from "../value/shop-items";
import { ARMY_RELIC_MODELS, type ArmyRelics, readArmyRelics, relicFillPress } from "./army-relics";

export const useArmyRelics = (explorerId: number) => {
  const gameId = configManager.getActiveGameId();
  return useTickSelection(ARMY_RELIC_MODELS, (store, { blockTimestamp }) =>
    readArmyRelics(store, gameId, explorerId, blockTimestamp),
  );
};

export const useArmyFillPress = (relics: ArmyRelics | null, ethereal: number | undefined) => {
  const commands = useHeldItemCommands();
  const held = useAccountItemCount("FillRelics");
  return relicFillPress(relics, commands, ethereal, held);
};
