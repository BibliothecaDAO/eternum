import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useAsBeforeTheBlow } from "@/hooks/use-as-before-the-blow";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import { DAILY_QUEST_MODELS, readDailyQuest } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { questLine, sharedWords } from "@bibliothecadao/types";
import { useCallback } from "react";

import { dayQuestFace } from "../day/day-quest-face";
import { toggleQuestDock, useQuestDockOpen } from "../day/quest-dock";
import { QUEST_STANDINGS, questStanding, type QuestStanding } from "../day/quest-standing";
import type { QuestView } from "./top-bar";

const badgeOf = (badge: (typeof QUEST_STANDINGS)[QuestStanding]["badge"], count: string | null): QuestView["badge"] => {
  if (badge === "claim") return { value: words.dayBanner.claim };
  if (badge === "count") return count === null ? null : { value: count };
  return { icon: badge };
};

export const useQuestView = (realm: NativeRows["Structure"] | null): QuestView | null => {
  const open = useQuestDockOpen();
  const select = useCallback(
    (store: NativeFactStore, { blockTimestamp }: ChainTick) =>
      realm ? (readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), blockTimestamp) ?? null) : null,
    [realm],
  );
  const today = useAsBeforeTheBlow(useTickSelection(DAILY_QUEST_MODELS, select));
  if (!today) return null;
  const reading = today.reading.known;
  const face = reading ? dayQuestFace(reading.quest.id) : null;
  const progress = reading ? safeInteger(reading.progress) : 0;
  const target = reading ? safeInteger(reading.target) : 0;
  const standing = reading ? questStanding(reading) : "running";
  const { badge, waits } = QUEST_STANDINGS[standing];
  const count = reading ? words.dayBanner.fraction(progress, target) : sharedWords.unknown;
  return {
    iconUrl: face?.iconUrl ?? courtIcon("hourglass"),
    label: face ? `${face.name} ${count}` : words.dayBanner.today,
    open,
    standing,
    waits,
    badge: badgeOf(badge, reading ? count : null),
    objective: face ? questLine(face, target) : undefined,
    press: toggleQuestDock,
  };
};
