import { useState } from "react";
import { useFramePart } from "@/hooks/use-frame-part";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { QuestFragmentDrip, QuestRewardOverflow } from "@bibliothecadao/eternum";
import type { QuestBonusSource } from "@bibliothecadao/eternum/game-client";
import { type AspectId, formatFullAmount, formatShort, type QuestLine, ResourcesIds } from "@bibliothecadao/types";

import { type QuestCard, type QuestReward, questDockScreen } from "./quest-dock-screen";
import type { QuestStanding } from "./quest-standing";

export interface DayQuestFace extends QuestLine {
  iconUrl: string;
  name: string;
  detail?: string;
}

export interface DayQuestReading {
  progress: number;
  target: number;
  reward: { labor: number; essence: number; fragments?: QuestFragmentDrip };
  overflow?: QuestRewardOverflow;
  upgradeFirst?: string;
  state: "running" | "done" | "collected";
  boost?: QuestBoost | null;
}

type QuestBoost = { source: QuestBonusSource; percent: number };

const QUEST_BOOST_ICON = {
  seal: "final-seal",
  boost: "pack-welcome",
  realm: "realm",
  wonder: "realm",
} as const satisfies Record<QuestBoost["source"], IconMeaning>;

export interface QuestDockProps {
  speaker: AspectId;
  quest: DayQuestFace | null;
  reading: DayQuestReading | null;
  standing: QuestStanding;
  collecting: boolean;
  onCollect: () => void;
  onClose?: () => void;
}

export const QuestDockView = (props: QuestDockProps) => {
  const card = useQuestCard(props);
  useFramePart("quest", { build: ({ look, width }) => questDockScreen(card, look, width) });
  return null;
};

export function useQuestCard(props: QuestDockProps): QuestCard;
export function useQuestCard(props: QuestDockProps | null): QuestCard | null;
export function useQuestCard(props: QuestDockProps | null): QuestCard | null {
  const [askedOver, setAskedOver] = useState<string | null>(null);
  if (!props) {
    if (askedOver !== null) setAskedOver(null);
    return null;
  }
  const { speaker, quest, reading, standing, collecting, onCollect, onClose } = props;
  const collectable = reading?.state === "done";
  const overflow = collectable && reading.overflow && hasStorageOverflow(reading.overflow) ? reading.overflow : null;
  const overflowLine = overflow && lossLine(overflow, reading?.upgradeFirst);
  if (askedOver !== null && (askedOver !== overflowLine || collecting)) setAskedOver(null);
  return {
    speaker,
    quest,
    reading,
    rewards: reading ? questRewards(reading) : [],
    overflowLine,
    standing,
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
}

const lossLine = (overflow: QuestRewardOverflow, upgradeFirst: string | undefined): string =>
  upgradeFirst === undefined
    ? words.dayBanner.storageOverflow(overflow)
    : words.dayBanner.upgradeBeforeClaim(upgradeFirst, overflow);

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
