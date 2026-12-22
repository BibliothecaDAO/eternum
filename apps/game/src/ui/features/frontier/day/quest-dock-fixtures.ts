import { questRewardPercent } from "@bibliothecadao/types";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { nativeQuestConstants as quest } from "@bibliothecadao/eternum/game-client";
import { dayQuestFace } from "./day-quest-face";

import type { QuestDockProps } from "./quest-dock-view";

const noop = () => {};
const base = {
  layout: "desktop",
  speaker: 1,
  collecting: false,
  onCollect: noop,
  onClose: noop,
  standing: "running",
} as const;
const hunt = dayQuestFace(quest.HUNT);
const upgrade = dayQuestFace(quest.UPGRADE);
const QUESTS = release.definition.economy.quests.Some;
const paidAt = (bonusPercent: number) => ({
  labor: (Number(QUESTS.labor) * questRewardPercent(0, bonusPercent)) / 100,
  essence: (Number(QUESTS.essence) * questRewardPercent(0, bonusPercent)) / 100,
});
const reward = paidAt(0);
const sealed = paidAt(QUESTS.bonus_percent - 100);

export const QUEST_DOCK_CASES = {
  "Quest running": { ...base, quest: hunt, reading: { progress: 1, target: 2, reward, state: "running" } },
  "Upgrade running, its past days told": {
    ...base,
    quest: upgrade,
    reading: { progress: 0, target: 1, reward, state: "running" },
  },
  "Quest done, Claim waits": {
    ...base,
    standing: "completed",
    quest: hunt,
    reading: { progress: 2, target: 2, reward, state: "done" },
  },
  "Quest done, Seal bonus": {
    ...base,
    standing: "completed",
    quest: hunt,
    reading: {
      progress: 2,
      target: 2,
      reward: sealed,
      state: "done",
      boost: { source: "seal", percent: QUESTS.bonus_percent - 100 },
    },
  },
  "Quest done, storage full": {
    ...base,
    standing: "completed",
    quest: hunt,
    reading: {
      progress: 2,
      target: 2,
      reward: { ...sealed, fragments: { min: 40, max: 40 } },
      overflow: { labor: sealed.labor, essence: 0 },
      state: "done",
    },
  },
  "Quest claimed": {
    ...base,
    standing: "collected",
    quest: hunt,
    reading: { progress: 2, target: 2, reward, state: "collected" },
  },
  "Facts not settled": { ...base, quest: hunt, reading: null },
} as const satisfies Record<string, QuestDockProps>;
