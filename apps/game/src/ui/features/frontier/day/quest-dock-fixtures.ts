import { words } from "@/ui/design-system/kit/words";
import { aspectName, questRewardPercent, sharedWords } from "@bibliothecadao/types";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { nativeBaneConstants, nativeQuestConstants as quest } from "@bibliothecadao/eternum/game-client";
import { dayQuestFace } from "./day-quest-face";

import type { BaneStanding, QuestDockProps } from "./quest-dock-view";

const noop = () => {};
const base = {
  layout: "desktop",
  speaker: 1,
  collecting: false,
  onCollect: noop,
  onClose: noop,
  bane: null,
  standing: "running",
} as const;
const hunt = dayQuestFace(quest.HUNT);
const upgrade = dayQuestFace(quest.UPGRADE);
const cull = dayQuestFace(quest.CULL);
const QUESTS = release.definition.economy.quests.Some;
const paidAt = (bonusPercent: number) => ({
  labor: (Number(QUESTS.labor) * questRewardPercent(0, bonusPercent)) / 100,
  essence: (Number(QUESTS.essence) * questRewardPercent(0, bonusPercent)) / 100,
});
const reward = paidAt(0);
const sealed = paidAt(QUESTS.bonus_percent - 100);
const ASH_FALL = sharedWords.baneNames[nativeBaneConstants.ASH_FALL];
const ashFall: BaneStanding = {
  kind: "world",
  kicker: words.dayBanner.worldBaneKicker,
  name: ASH_FALL,
  title: words.dayBanner.worldBaneTitle(ASH_FALL),
  chip: words.dayBanner.productionChip(50),
  effect: words.dayBanner.productionBane(50),
  doubles: true,
  figure: "production",
  percent: 50,
  mark: "▾",
  icon: "bane-world",
  painting: "bane-ash-fall",
  sender: null,
  broken: false,
  standing: words.dayBanner.baneProgress(4, 12),
  spoken: words.dayBanner.baneProgressSpoken(4, 12),
};

const ashFallLifted: BaneStanding = {
  ...ashFall,
  broken: true,
  standing: words.dayBanner.baneLifted,
  spoken: words.dayBanner.baneLifted,
};

const altarCurse: BaneStanding = {
  kind: "team",
  kicker: words.dayBanner.teamBaneKicker,
  name: aspectName(3),
  title: words.dayBanner.teamBaneTitle(aspectName(3)),
  chip: words.dayBanner.heightChip,
  effect: words.dayBanner.heightBane,
  doubles: false,
  figure: "height",
  percent: undefined,
  mark: "▾",
  icon: aspectMeaning(3),
  painting: "bane-altar-curse",
  sender: 3,
  broken: false,
  standing: words.dayBanner.baneProgress(4, 12),
  spoken: words.dayBanner.baneProgressSpoken(4, 12),
};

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
  "Second reward waits": {
    ...base,
    standing: "completed",
    quest: hunt,
    reading: { progress: 2, target: 2, reward, state: "again" },
  },
  "Facts not settled": { ...base, quest: hunt, reading: null },
  "World bane": {
    ...base,
    standing: "bane",
    speaker: 2,
    quest: cull,
    reading: { progress: 3_000, target: 6_000, reward, state: "running" },
    bane: ashFall,
  },
  "World bane, part done": {
    ...base,
    standing: "bane-held",
    speaker: 3,
    quest: cull,
    reading: { progress: 6_000, target: 6_000, reward, state: "collected" },
    bane: {
      ...ashFall,
      standing: words.dayBanner.baneProgress(1, 2),
      spoken: words.dayBanner.baneProgressSpoken(1, 2),
    },
  },
  "World bane broken, reward waits": {
    ...base,
    standing: "bane-broken",
    speaker: 3,
    quest: cull,
    reading: { progress: 6_000, target: 6_000, reward, state: "again" },
    bane: ashFallLifted,
  },
  "World bane lifted": {
    ...base,
    standing: "bane-collected",
    speaker: 3,
    quest: cull,
    reading: {
      progress: 6_000,
      target: 6_000,
      reward: { labor: 2 * reward.labor, essence: 2 * reward.essence },
      state: "collected",
    },
    bane: ashFallLifted,
  },
  "World bane on a phone": {
    ...base,
    standing: "bane",
    layout: "phone",
    speaker: 2,
    quest: cull,
    reading: { progress: 3_000, target: 6_000, reward, state: "running" },
    bane: ashFall,
  },
  "Team bane": {
    ...base,
    standing: "bane",
    speaker: 2,
    quest: cull,
    reading: { progress: 3_000, target: 6_000, reward, state: "running" },
    bane: altarCurse,
  },
} as const satisfies Record<string, QuestDockProps>;
