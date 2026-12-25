import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useAsBeforeTheBlow } from "@/hooks/use-as-before-the-blow";
import type { HudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { DAILY_QUEST_MODELS, readDailyQuest } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { questLine, sharedWords } from "@bibliothecadao/types";
import { useCallback } from "react";

import { dayQuestFace } from "../day/day-quest-face";
import { toggleQuestDock, useQuestDockOpen } from "../day/quest-dock";
import { QUEST_STANDINGS, questStanding, type QuestStanding, standingColor } from "../day/quest-standing";
import type { QuestView } from "./top-bar";

const badgeOf = (badge: (typeof QUEST_STANDINGS)[QuestStanding]["badge"], count: string | null): QuestView["badge"] => {
  if (badge === "claim") return { value: words.dayBanner.claim };
  if (badge === "count") return count === null ? null : { value: count };
  return { icon: badge };
};

export const useQuestView = (realm: NativeRows["Structure"] | null, look: HudLook): QuestView | null => {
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
  const partDone = target > 0 ? Math.min(1, progress / target) : 0;
  const share = standing === "running" ? partDone : 1;
  return {
    icon: face?.icon ?? "hourglass",
    label: face ? `${face.name} ${count}` : words.dayBanner.today,
    open,
    standing,
    color: standingColor(look, standing),
    running: standing === "running",
    waits,
    ringShare: share,
    barShare: reading && share,
    badge: badgeOf(badge, reading ? count : null),
    count:
      face && standing === "running"
        ? { shown: count, spoken: words.dayBanner.count(progress, target, face.unit) }
        : undefined,
    name: face?.name,
    objective: face ? questLine(face, target) : undefined,
    press: toggleQuestDock,
  };
};
