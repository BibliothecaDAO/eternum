import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import {
  DAILY_QUEST_MODELS,
  readDailyQuest,
  readDailyQuestFragmentDrip,
  type QuestFragmentDrip,
  type readExpeditionRules,
} from "@bibliothecadao/eternum";
import { words } from "@/ui/design-system/kit/words";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useCallback } from "react";

import { dayBounds, dayClock, seasonDay } from "../hud/day-clock";

import { useDayShare } from "../rollover/day-share-sheet";
import { hudLook } from "@/three/ui/hud-look";
import { useBoonsToday } from "../day/boon-face";
import { useQuestView } from "../frame/use-quest-view";
import { usePartShown } from "../opening/opening-context";
import { questStanding, type QuestStanding } from "../day/quest-standing";
import { useFrameSheet } from "../use-frame-sheet";
import { readQuestWeek, type WeekDay } from "./quest-week";
import { useGloryHeld } from "./day-gains";
import { usePlayerDay } from "./player-day";
import { todaySheet, type TodayView } from "./today-screen";

type ExpeditionRules = NonNullable<ReturnType<typeof readExpeditionRules>>;

interface QuestFacts {
  week: WeekDay[] | undefined;
  questFragments: QuestFragmentDrip | undefined;
}

const PHONE_LOOK = hudLook("frontier", true);
const NO_QUESTS: QuestFacts = { week: undefined, questFragments: undefined };

const todayStanding = (store: NativeFactStore, realm: NativeRows["Structure"], now: number): QuestStanding => {
  const reading = readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), now)?.reading.known;
  return reading ? questStanding(reading) : "running";
};

const useQuestFacts = (realm: NativeRows["Structure"] | null, today: number | undefined, now: number): QuestFacts => {
  const weekShown = usePartShown("today");
  const select = useCallback(
    (store: NativeFactStore): QuestFacts =>
      realm
        ? {
            week:
              today !== undefined && weekShown
                ? readQuestWeek(store, realm.game_id, realm.entity_id, today - 1, todayStanding(store, realm, now))
                : undefined,
            questFragments: readDailyQuestFragmentDrip(store, realm.game_id, BigInt(realm.owner), now).known,
          }
        : NO_QUESTS,
    [realm, today, weekShown, now],
  );
  return useNativeSelection(DAILY_QUEST_MODELS, select);
};

export const FrontierToday = ({
  rules,
  realm,
  own,
  onClose,
}: {
  rules: ExpeditionRules;
  realm: NativeRows["Structure"] | null;
  own?: boolean;
  onClose: () => void;
}) => {
  const now = useNowSeconds();
  const player = realm ? `0x${BigInt(realm.owner).toString(16)}` : null;
  const clock = dayClock(rules, now);
  const season = seasonDay(rules, now);
  const today = clock.day;
  const yesterday = today !== undefined && today > 1 ? today - 1 : undefined;
  const mine = own ? realm : null;
  const played = usePlayerDay(player, today === undefined ? null : dayBounds(rules, now, today), mine);
  const playedYesterday = usePlayerDay(player, yesterday === undefined ? null : dayBounds(rules, now, yesterday), mine);
  const recap = useDayShare(realm, yesterday, playedYesterday);
  const glory = useGloryHeld(realm);
  const { week, questFragments } = useQuestFacts(mine, today, now);
  const quest = useQuestView(mine, PHONE_LOOK);
  const boons = useBoonsToday(mine);
  const openQuest = () => {
    onClose();
    quest?.press();
  };
  const view: TodayView = {
    quest: quest && { ...quest, press: openQuest },
    boons,
    day: today,
    lastDay: season?.lastDay,
    clock,
    week,
    questFragments,
    gains: { essence: played.totals.essence, labor: played.totals.labor, glory },
    openRecap: recap.onShare,
    close: onClose,
  };
  useFrameSheet({
    label: words.todayWord,
    place: "underBar",
    close: onClose,
    build: (space) => todaySheet(view, space),
  });
  return recap.sheet;
};
