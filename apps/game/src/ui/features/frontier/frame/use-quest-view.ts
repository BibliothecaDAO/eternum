import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiColor } from "@/three/ui/ui-node";
import type { QuestTone } from "@/ui/design-system/kit/quest-panel";
import { words } from "@/ui/design-system/kit/words";
import { DAILY_QUEST_MODELS, readDailyQuest, UNROLLED_WORLD_DAY } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { questLine, sharedWords } from "@bibliothecadao/types";
import { useCallback } from "react";

import { useBaneToday } from "../day/bane-face";
import { dayQuestFace } from "../day/day-quest-face";
import { toggleQuestDock, useQuestDockOpen } from "../day/quest-dock";
import { QUEST_STANDINGS, questStanding } from "../day/quest-standing";
import type { QuestView } from "./top-bar";

type StandingTone = Exclude<QuestTone, "aspect">;

const standingColor = ({ tone }: HudLook, standing: StandingTone): UiColor =>
  ({
    quest: tone.rim,
    done: tone.good,
    claimed: tone.gold,
    bane: tone.bane,
    "bane-held": tone.baneHeld,
    "bane-broken": tone.good,
  })[standing];

const shareOf = (part: number, whole: number, none: number): number => (whole > 0 ? Math.min(1, part / whole) : none);

export const useQuestView = (realm: NativeRows["Structure"] | null, look: HudLook): QuestView | null => {
  const now = useNowSeconds();
  const open = useQuestDockOpen();
  const bane = useBaneToday(realm);
  const select = useCallback(
    (store: NativeFactStore) =>
      realm ? (readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), now) ?? null) : null,
    [realm, now],
  );
  const today = useNativeSelection(DAILY_QUEST_MODELS, select);
  if (!today) return null;
  const reading = today.reading.known;
  const undrawn = today.reading.unknown === UNROLLED_WORLD_DAY;
  const face = reading ? dayQuestFace(reading.quest.id) : null;
  const progress = reading ? safeInteger(reading.progress) : 0;
  const target = reading ? safeInteger(reading.target) : 0;
  const standing = reading ? questStanding(reading, now) : "running";
  const { tone, badge, waits } = QUEST_STANDINGS[standing];
  const count = reading ? words.dayBanner.fraction(progress, target) : sharedWords.unknown;
  const ownShare = reading !== undefined && reading.state !== "running" ? 1 : shareOf(progress, target, 0);
  const badgeOf = (): QuestView["badge"] => {
    if (badge === "count") {
      if (undrawn) return { value: words.dayBanner.undrawnTag };
      return reading ? { value: count } : null;
    }
    if (badge === "quorum")
      return {
        icon: "people",
        value: reading?.bane ? words.dayBanner.fraction(reading.bane.completed, reading.bane.required) : undefined,
      };
    return { icon: badge };
  };
  return {
    icon: bane?.icon ?? face?.icon ?? "hourglass",
    label: face
      ? `${face.name} ${count}`
      : undrawn
        ? `${words.dayBanner.undrawnTitle}: ${words.dayBanner.undrawnPill}`
        : words.dayBanner.today,
    tip: bane?.line,
    open,
    standing,
    color: standingColor(look, tone),
    running: standing === "running",
    waits,
    undrawn,
    ringShare: bane && reading?.bane ? shareOf(reading.bane.completed, reading.bane.required, 1) : ownShare,
    barShare: reading && ownShare,
    badge: badgeOf(),
    name: face?.name,
    objective: face ? questLine(face, target) : undefined,
    press: toggleQuestDock,
  };
};
