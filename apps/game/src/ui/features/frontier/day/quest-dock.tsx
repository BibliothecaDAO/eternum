import { useGame } from "@/hooks/context/game-context";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import {
  type ExpeditionRules,
  QUEST_DOCK_MODELS,
  questRewardOverflow,
  readDailyQuest,
  realmAspect,
  UNROLLED_WORLD_DAY,
  baneBroken,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { type AspectId, catalogAspectId, RESOURCE_PRECISION } from "@bibliothecadao/types";
import type { Account } from "starknet";
import { create } from "zustand";

import { dayClock } from "../hud/day-clock";
import { teacherAspectOf } from "../opening/opening";
import { type BaneFace, baneFace } from "./bane-face";
import { dayQuestFace } from "./day-quest-face";
import { type BaneStanding, QuestDockView } from "./quest-dock-view";
import { questStanding } from "./quest-standing";
import { playOnApplied } from "@/audio/sound-cues";

const useQuestDockState = create<{ open: boolean }>(() => ({ open: false }));

export const useQuestDockOpen = () => useQuestDockState((state) => state.open);
export const toggleQuestDock = () => useQuestDockState.setState((state) => ({ open: !state.open }));
export const closeQuestDock = () => useQuestDockState.setState({ open: false });

type QuestReading = NonNullable<NonNullable<ReturnType<typeof readDailyQuest>>["reading"]["known"]>;

const questSpeaker = (reading: QuestReading | undefined, ownAspect?: AspectId | null): AspectId => {
  if (ownAspect != null) return ownAspect;
  const moment = reading?.bane ? "bane" : "quest";
  const speaker = teacherAspectOf(moment, undefined);
  if (speaker === null) throw new Error(`The ${moment} lesson names no Aspect of its own`);
  return speaker;
};

export const QuestDock = ({
  realm,
  rules,
  layout,
}: {
  realm: NativeRows["Structure"];
  rules: ExpeditionRules;
  layout: "desktop" | "phone";
}) => {
  const { setup, account } = useGame();
  const now = useNowSeconds();
  useNativeRevision(QUEST_DOCK_MODELS);
  const home = safeInteger(realm.entity_id);
  const today = readDailyQuest(setup.store, realm.game_id, home, now);
  const key = today ? `${realm.game_id}:${realm.entity_id}:${today.day}` : null;
  const collecting = useInFlight("quest", key) !== undefined;
  if (!today) return null;
  const reading = today.reading.known;
  const ownAspect = realmAspect(setup.store, realm);
  const overflow =
    reading && (reading.state === "done" || reading.state === "again")
      ? questRewardOverflow(setup.store, realm.game_id, home, reading.reward, now)
      : undefined;
  const collect = () => {
    if (!reading || (reading.state !== "done" && reading.state !== "again") || key === null) return;
    return sendOnce("quest", key, true, () =>
      setup.systemCalls.claim_daily_quest({
        signer: account.account as unknown as Account,
        home,
        day: today.day,
      }),
    )
      .then(playOnApplied("quest.collect"))
      .catch((error: unknown) => toast.failed(error, "The quest reward could not be collected."));
  };
  return (
    <QuestDockView
      layout={layout}
      speaker={questSpeaker(reading, ownAspect)}
      quest={reading ? dayQuestFace(reading.quest.id) : null}
      reading={reading ? questReading(reading, overflow) : null}
      standing={reading ? questStanding(reading, now) : "running"}
      undrawn={today.reading.unknown === UNROLLED_WORLD_DAY}
      bane={
        reading?.bane
          ? baneStanding(baneFace(reading.bane, setup.store, realm.game_id), reading.bane, rules, now)
          : null
      }
      collecting={collecting}
      onCollect={collect}
      onClose={closeQuestDock}
    />
  );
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

const baneStanding = (
  face: BaneFace,
  bane: NonNullable<QuestReading["bane"]>,
  rules: ExpeditionRules,
  now: number,
): BaneStanding => {
  const broken = baneBroken(bane, now);
  const left = words.dayLeftCompact(dayClock(rules, now).secondsLeft);
  return {
    ...face,
    sender: bane.type === "team" ? catalogAspectId(bane.source) : null,
    broken,
    standing: broken ? words.dayBanner.baneLifted : words.dayBanner.baneProgress(bane.completed, bane.required, left),
    spoken: broken
      ? words.dayBanner.baneLifted
      : words.dayBanner.baneProgressSpoken(bane.completed, bane.required, left),
  };
};
