import { configManager } from "@bibliothecadao/eternum";
import {
  type NativeFactStore,
  type QuestBonusPercents,
  questBonusPercent,
  questBonusPercents,
} from "@bibliothecadao/eternum/game-client";

import { useNativeSelection } from "@/hooks/helpers/use-native-facts";

const QUEST_MODELS = ["QuestRules"] as const;

const readQuestRules = (store: NativeFactStore) =>
  store.get("QuestRules", { game_id: configManager.getActiveGameId() });

export const useQuestBonusPercents = (): QuestBonusPercents | null => {
  const quest = useNativeSelection(QUEST_MODELS, readQuestRules);
  return quest ? questBonusPercents(questBonusPercent(quest)) : null;
};
