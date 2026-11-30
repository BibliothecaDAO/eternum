import { DAY_BANNER_WORDS as WORDS } from "@/ui/design-system/kit/words";
import { aspectName } from "@bibliothecadao/types";
import { nativeQuestConstants as quest } from "@bibliothecadao/eternum/game-client";
import { dayQuestFace } from "./day-quest-face";

import type { BaneStanding, QuestDockProps } from "./quest-dock-view";

const noop = () => {};
const base = { layout: "desktop", speaker: 1, collecting: false, onCollect: noop, onClose: noop, bane: null } as const;
const camps = dayQuestFace(quest.CAMPS);
const cull = dayQuestFace(quest.CULL);
const reward = { labor: 2_000, essence: 3_000 };
const ashFall: BaneStanding = {
  kind: "world",
  kicker: WORDS.worldBaneKicker,
  name: "Ash Fall",
  title: WORDS.worldBaneTitle("Ash Fall"),
  chip: WORDS.productionChip(50),
  effect: WORDS.productionBane(50),
  doubles: true,
  figure: "production",
  percent: 50,
  mark: "▾",
  icon: "bane-world",
  painting: "bane-ash-fall",
  aspect: 2,
  broken: false,
  standing: WORDS.baneAspectProgress(aspectName(2), 4, 12, "5h"),
};

const ashFallLifted: BaneStanding = {
  ...ashFall,
  aspect: 3,
  broken: true,
  standing: WORDS.baneLifted,
};

export const QUEST_DOCK_CASES = {
  "Quest running": { ...base, quest: camps, reading: { progress: 1, target: 2, reward, state: "running" } },
  "Quest done, Collect waits": { ...base, quest: camps, reading: { progress: 2, target: 2, reward, state: "done" } },
  "Quest done, Seal bonus": {
    ...base,
    quest: camps,
    reading: { progress: 2, target: 2, reward, state: "done", boost: { source: "seal", percent: 50 } },
  },
  "Quest done, storage full": {
    ...base,
    quest: camps,
    reading: {
      progress: 2,
      target: 2,
      reward: { labor: 1_500, essence: 1_500, fragments: { min: 40, max: 40 } },
      overflow: { labor: 1_500, essence: 0 },
      state: "done",
    },
  },
  "Quest collected": { ...base, quest: camps, reading: { progress: 2, target: 2, reward, state: "collected" } },
  "Second reward waits": { ...base, quest: camps, reading: { progress: 2, target: 2, reward, state: "again" } },
  "Facts not settled": { ...base, quest: camps, reading: null },
  "World bane": {
    ...base,
    speaker: 2,
    quest: cull,
    reading: { progress: 3_000, target: 6_000, reward, state: "running" },
    bane: ashFall,
  },
  "World bane, part done": {
    ...base,
    speaker: 3,
    quest: cull,
    reading: { progress: 6_000, target: 6_000, reward, state: "collected" },
    bane: { ...ashFall, aspect: 3, standing: WORDS.baneAspectProgress(aspectName(3), 1, 2, "11h") },
  },
  "World bane lifted": {
    ...base,
    speaker: 3,
    quest: cull,
    reading: { progress: 6_000, target: 6_000, reward: { labor: 4_000, essence: 6_000 }, state: "collected" },
    bane: ashFallLifted,
  },
  "World bane on a phone": {
    ...base,
    layout: "phone",
    speaker: 2,
    quest: cull,
    reading: { progress: 3_000, target: 6_000, reward, state: "running" },
    bane: ashFall,
  },
} as const satisfies Record<string, QuestDockProps>;
