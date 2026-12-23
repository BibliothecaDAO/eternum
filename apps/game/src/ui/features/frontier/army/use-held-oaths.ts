import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { orderMeaning } from "@/ui/design-system/icon-meaning";
import { configManager, heldOaths, oathSlotsAt, readResearchRow } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";

import { usePickEffectBase } from "../pick-effect-text";
import { oathEffectDescription, oathName, oathStatBadge } from "./oath-details";

export const useHeldOaths = (explorerId: number) => {
  const { store } = useNativeFacts(["ArmyProgress", "ResearchRules", "SliceRules"]);
  const baseFor = usePickEffectBase(explorerId);
  const gameId = configManager.getActiveGameId();
  const progress = store.get("ArmyProgress", { game_id: gameId, explorer_id: explorerId });
  if (!progress) return undefined;
  const lastLevel = readResearchRow(store, gameId, research.OATH_SLOTS_RESEARCH)?.lastLevel;
  const oaths = heldOaths(progress.oaths).map((oath) => ({
    icon: orderMeaning(oath),
    name: oathName(oath),
    effect: oathEffectDescription(oath, baseFor(oath)),
    badge: oathStatBadge(oath, baseFor(oath)),
  }));
  const most = lastLevel === undefined ? progress.oath_slots : oathSlotsAt(lastLevel);
  return { oaths, slots: progress.oath_slots, most };
};
