import { useGame } from "@/hooks/context/game-context";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { toast } from "@/ui/features/event-feed/notify";
import { DAILY_QUEST_MODELS, readDailyQuest } from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { message, RESOURCE_PRECISION } from "@bibliothecadao/types";
import type { Account } from "starknet";
import { create } from "zustand";
import { useEffect } from "react";

import { dayQuestFace } from "./day-quest-face";
import { type QuestDockProps, QuestDockView } from "./quest-dock-view";
import { useAsBeforeTheBlow } from "@/hooks/use-as-before-the-blow";
import { questStanding } from "./quest-standing";
import { playOnApplied } from "@/audio/sound-cues";

const useQuestDockState = create<{ open: boolean }>(() => ({ open: false }));

export const useQuestDockOpen = () => useQuestDockState((state) => state.open);
export const toggleQuestDock = () => useQuestDockState.setState((state) => ({ open: !state.open }));
export const closeQuestDock = () => useQuestDockState.setState({ open: false });

type QuestReading = NonNullable<NonNullable<ReturnType<typeof readDailyQuest>>["reading"]["known"]>;

export const QuestDock = ({ realm }: { realm: NativeRows["Structure"] }) => {
  const props = useDailyQuest(realm, closeQuestDock);
  const collected = props?.standing === "collected";
  useEffect(() => {
    if (collected) closeQuestDock();
  }, [collected]);
  return props && <QuestDockView {...props} />;
};

export const useDailyQuest = (realm: NativeRows["Structure"], onClose?: () => void): QuestDockProps | null => {
  const { setup, account } = useGame();
  const now = useNowSeconds();
  useNativeRevision(DAILY_QUEST_MODELS);
  const home = safeInteger(realm.entity_id);

  const today = useAsBeforeTheBlow(readDailyQuest(setup.store, realm.game_id, home, now));
  const key = today ? `${realm.game_id}:${realm.entity_id}:${today.day}` : null;
  const collecting = useInFlight("quest", key) !== undefined;
  if (!today) return null;
  const reading = today.reading.known;
  const collect = () => {
    if (reading?.state !== "done" || key === null) return;
    return sendOnce("quest", key, true, () =>
      setup.systemCalls.claim_daily_quest({
        signer: account.account as unknown as Account,
        home,
        day: today.day,
      }),
    )
      .then(playOnApplied("quest.collect"))
      .catch((error: unknown) => toast.failed(error, message("notice.claimFailed")));
  };
  return {
    quest: reading ? dayQuestFace(reading.quest.id) : null,
    reading: reading ? questReading(reading) : null,
    standing: reading ? questStanding(reading) : "running",
    collecting,
    onCollect: collect,
    onClose,
  };
};

const questReading = (reading: QuestReading) => ({
  progress: safeInteger(reading.progress),
  target: safeInteger(reading.target),
  reward: {
    labor: Number(reading.reward.labor) / RESOURCE_PRECISION,
    essence: Number(reading.reward.essence) / RESOURCE_PRECISION,
    fragments: reading.reward.fragments,
  },
  state: reading.state,
  boost: reading.boost,
});
