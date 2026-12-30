import { courtMark } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";
import { nativeQuestConstants as quest } from "@bibliothecadao/eternum/game-client";
import { dailyQuests, type QuestId } from "@bibliothecadao/types";
import type { DayQuestFace } from "./quest-dock-view";

const QUEST_ICONS = {
  [quest.DEPLOY]: courtMark("M4 1h3v30H4zM9 3q6-5 12 0l10 1-5 7 5 7-10-1q-6-5-12 0zM1 28h10v3H1z"),
  [quest.MAP]: courtMark(
    "M1 6l9-4v24l-9 4zM12 2l8 4v24l-8-4zM22 6l9-4v24l-9 4zM4 17l3-3v4l-3 2zM14 13l4 2v3l-4-2zM23 10l2-2 2 2 2-3 1 2-2 3 2 2-2 2-2-2-2 3-1-2 2-3z",
  ),
  [quest.HUNT]: courtMark(
    "M2 1l9 8h10l9-8-2 13-4 4 2 8-7 5h-6l-7-5 2-8-4-4zM6 13l8 3-2 3-4-1zm20 0-8 3 2 3 4-1zM12 23h8l-4 4z",
  ),
  [quest.UPGRADE]: courtMark("M16 0l9 10h-6v8h-6v-8H7zM2 12h5v5h3v4h12v-4h3v-5h5v18H19v-5h-6v5H2z"),
} satisfies Record<QuestId, string>;

const questDetail = (id: QuestId): string | undefined =>
  id === quest.UPGRADE ? words.dayBanner.upgradeDetail(quest.UPGRADE_DAYS_BEFORE + 1) : undefined;

export function dayQuestFace(id: QuestId): DayQuestFace {
  const quest = dailyQuests.find((quest) => quest.id === id);
  if (!quest) throw new Error(`Missing quest ${id}`);
  return { iconUrl: QUEST_ICONS[id], name: quest.name, verb: quest.verb, unit: quest.unit, detail: questDetail(id) };
}
