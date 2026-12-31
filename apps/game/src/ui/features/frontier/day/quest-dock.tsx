import { useGame } from "@/hooks/context/game-context";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { toast } from "@/ui/features/event-feed/notify";
import { useRealmLevelUp } from "@/ui/modules/entity-details/hooks/use-realm-level-up";
import {
  QUEST_DOCK_MODELS,
  questFitsAfterUpgrade,
  questRewardOverflow,
  readDailyQuest,
  realmAspect,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { message, type AspectId, RESOURCE_PRECISION } from "@bibliothecadao/types";
import type { Account } from "starknet";
import { create } from "zustand";
import { useEffect } from "react";

import { teacherAspectOf } from "../opening/opening";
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

const questSpeaker = (ownAspect?: AspectId | null): AspectId => {
  const speaker = ownAspect ?? teacherAspectOf("quest", undefined);
  if (speaker === null) throw new Error("The quest lesson names no Aspect of its own");
  return speaker;
};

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
  useNativeRevision(QUEST_DOCK_MODELS);
  const home = safeInteger(realm.entity_id);
  const levelUp = useRealmLevelUp(home);
  const today = useAsBeforeTheBlow(readDailyQuest(setup.store, realm.game_id, home, now));
  const key = today ? `${realm.game_id}:${realm.entity_id}:${today.day}` : null;
  const collecting = useInFlight("quest", key) !== undefined;
  if (!today) return null;
  const reading = today.reading.known;
  const ownAspect = realmAspect(setup.store, realm);
  const overflow =
    reading?.state === "done" ? questRewardOverflow(setup.store, realm.game_id, home, reading.reward, now) : undefined;
  const upgradeSavesReward =
    levelUp?.ready === true && questFitsAfterUpgrade(setup.store, realm.game_id, home, levelUp.requirements, now);
  const upgradeFirst = upgradeSavesReward ? (levelUp.nextLevelName ?? undefined) : undefined;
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
    speaker: questSpeaker(ownAspect),
    quest: reading ? dayQuestFace(reading.quest.id) : null,
    reading: reading ? { ...questReading(reading, overflow), upgradeFirst } : null,
    standing: reading ? questStanding(reading) : "running",
    collecting,
    onCollect: collect,
    onClose,
  };
};

const questReading = (reading: QuestReading, overflow: ReturnType<typeof questRewardOverflow> | undefined) => ({
  progress: safeInteger(reading.progress),
  target: safeInteger(reading.target),
  reward: {
    labor: Number(reading.reward.labor) / RESOURCE_PRECISION,
    essence: Number(reading.reward.essence) / RESOURCE_PRECISION,
    fragments: reading.reward.fragments,
  },
  overflow,
  state: reading.state,
  boost: reading.boost,
});
