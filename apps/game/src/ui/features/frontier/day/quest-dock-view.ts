import { useState } from "react";
import { useFramePart } from "@/hooks/use-frame-part";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { QuestFragmentDrip, QuestRewardOverflow } from "@bibliothecadao/eternum";
import type { QuestBonusSource } from "@bibliothecadao/eternum/game-client";
import { type AspectId, formatFullAmount, formatShort, type QuestLine, ResourcesIds } from "@bibliothecadao/types";

import type { BaneFace } from "./bane-face";
import { type QuestCard, type QuestReward, questDockScreen } from "./quest-dock-screen";
import type { QuestStanding } from "./quest-standing";

export interface DayQuestFace extends QuestLine {
  icon: IconMeaning;
  name: string;
  detail?: string;
}

export interface DayQuestReading {
  progress: number;
  target: number;
  reward: { labor: number; essence: number; fragments?: QuestFragmentDrip };
  overflow?: QuestRewardOverflow;
  state: "running" | "done" | "collected" | "again";
  boost?: QuestBoost | null;
}

type QuestBoost = { source: QuestBonusSource; percent: number };

const QUEST_BOOST_ICON = {
  seal: "final-seal",
  boost: "pack-welcome",
  realm: "realm",
  wonder: "realm",
} as const satisfies Record<QuestBoost["source"], IconMeaning>;

export interface BaneStanding extends BaneFace {
  standing: string;
  spoken: string;
  broken: boolean;
  sender: AspectId | null;
}

export interface QuestDockProps {
  speaker: AspectId;
  quest: DayQuestFace | null;
  reading: DayQuestReading | null;
  standing: QuestStanding;
  bane: BaneStanding | null;
  undrawn?: boolean;
  collecting: boolean;
  onCollect: () => void;
  onClose: () => void;
}

export const QuestDockView = (props: QuestDockProps) => {
  const card = useQuestCard(props);
  useFramePart("quest", { build: ({ look, width }) => questDockScreen(card, look, width) });
  return null;
};

export const useQuestCard = ({
  speaker,
  quest,
  reading,
  standing,
  bane,
  undrawn = false,
  collecting,
  onCollect,
  onClose,
}: QuestDockProps): QuestCard => {
  const collectable = reading !== null && (reading.state === "done" || reading.state === "again");
  const overflow = collectable && reading.overflow && hasStorageOverflow(reading.overflow) ? reading.overflow : null;
  const overflowLine = overflow && words.dayBanner.storageOverflow(overflow);
  const [askedOver, setAskedOver] = useState<string | null>(null);
  if (askedOver !== null && (askedOver !== overflowLine || collecting)) setAskedOver(null);
  return {
    speaker,
    quest,
    reading,
    rewards: reading ? questRewards(reading) : [],
    overflowLine,
    standing,
    bane,
    undrawn,
    collecting,
    confirming: askedOver !== null,
    collect: overflow === null ? onCollect : () => setAskedOver(overflowLine),
    confirm: () => {
      setAskedOver(null);
      onCollect();
    },
    cancel: () => setAskedOver(null),
    close: onClose,
  };
};

const hasStorageOverflow = (overflow: QuestRewardOverflow) => overflow.labor > 0 || overflow.essence > 0;

const questRewards = (reading: DayQuestReading): QuestReward[] => [
  resourceReward(ResourcesIds.Labor, reading.reward.labor),
  resourceReward(ResourcesIds.Essence, reading.reward.essence),
  ...(reading.reward.fragments && reading.reward.fragments.max > 0 ? [fragmentReward(reading.reward.fragments)] : []),
  ...(reading.boost ? [boostReward(reading.boost, reading.state === "collected")] : []),
];

const resourceReward = (resource: ResourcesIds, amount: number): QuestReward => ({
  icon: resourceMeaning(resource),
  full: formatFullAmount(amount),
  short: formatShort(amount),
  label: words.dayBanner.rewardAmount(amount, resource),
  attributes: { "data-reward": ResourcesIds[resource] },
});

const fragmentReward = (drip: QuestFragmentDrip): QuestReward => {
  const figure = words.dayBanner.fragmentRewardShort(drip);
  return {
    icon: "fragment",
    full: figure,
    short: figure,
    label: words.dayBanner.fragmentReward(drip),
    gold: true,
    attributes: { "data-reward": "Fragments" },
  };
};

const boostReward = (boost: QuestBoost, spent: boolean): QuestReward => {
  const figure = words.dayBanner.questBoost(boost.percent);
  return {
    icon: QUEST_BOOST_ICON[boost.source],
    full: figure,
    short: figure,
    label: words.dayBanner.questBoostFrom(boost.percent, boost.source),
    gold: true,
    spent,
    attributes: { "data-quest-boost": boost.source },
  };
};
