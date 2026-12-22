import { useEffect, useState } from "react";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { HudButton, HudLoading } from "@/ui/design-system/kit/hud-elements";
import {
  HudQuestClaim,
  HudQuestDetail,
  HudQuestLine,
  HudQuestClose,
  HudQuestPanel,
  HudQuestRewards,
  HudQuestDone,
  HudQuestTrack,
  HudQuestWarning,
  type QuestReward,
} from "@/ui/design-system/kit/quest-panel";
import { words } from "@/ui/design-system/kit/words";
import type { QuestFragmentDrip, QuestRewardOverflow } from "@bibliothecadao/eternum";
import type { QuestBonusSource } from "@bibliothecadao/eternum/game-client";
import {
  type AspectId,
  formatFullAmount,
  formatShort,
  type QuestLine,
  questLine,
  ResourcesIds,
} from "@bibliothecadao/types";

import { resolveAspectEmissary } from "../tutorial/aspect-emissaries";
import { QUEST_STANDINGS, type QuestStanding } from "./quest-standing";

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
  layout: "desktop" | "phone";
  speaker: AspectId;
  quest: DayQuestFace | null;
  reading: DayQuestReading | null;
  standing: QuestStanding;
  collecting: boolean;
  onCollect: () => void;
  onClose: () => void;
}

export const QuestDockView = ({
  layout,
  speaker,
  quest,
  reading,
  standing,
  collecting,
  onCollect,
  onClose,
}: QuestDockProps) => {
  const name = quest ? quest.name : words.dayBanner.quest;
  const emissary = resolveAspectEmissary(speaker);
  const collectable = reading !== null && reading.state === "done";
  const overflow = collectable && reading.overflow && hasStorageOverflow(reading.overflow) ? reading.overflow : null;
  const [confirming, setConfirming] = useState(false);
  const confirmOpen = confirming && overflow !== null && !collecting;
  useEffect(() => {
    if (overflow === null || collecting) setConfirming(false);
  }, [overflow, collecting]);
  const handleCollect = () => {
    if (overflow !== null) {
      setConfirming(true);
      return;
    }
    onCollect();
  };
  const confirmCollect = () => {
    setConfirming(false);
    onCollect();
  };
  return (
    <HudQuestPanel
      layout={layout}
      tone={QUEST_STANDINGS[standing].tone}
      picture={{ icon: emissary.portrait, alt: emissary.name }}
      badge={{ aspect: speaker }}
      kicker={words.dayBanner.quest}
      title={name}
      label={name}
      attributes={{
        "data-daily-quest": "",
        "data-quest-layout": layout,
        "data-hud-part": "",
        "data-standing": standing,
      }}
      controls={<HudQuestClose onClose={onClose} />}
    >
      {quest && reading ? (
        <>
          <HudQuestLine>{questLine(quest, reading.target)}</HudQuestLine>
          {quest.detail && <HudQuestDetail>{quest.detail}</HudQuestDetail>}
          <HudQuestTrack
            share={reading.progress / reading.target}
            label={words.dayBanner.count(reading.progress, reading.target, quest.unit)}
            count={words.dayBanner.fractionFull(reading.progress, reading.target)}
            warning={overflow ? <HudQuestWarning line={words.dayBanner.storageOverflow(overflow)} /> : undefined}
          />
          <HudQuestRewards
            rewards={questRewards(reading)}
            end={
              <End
                state={reading.state}
                collecting={collecting}
                confirming={confirmOpen}
                onCollect={handleCollect}
                onConfirm={confirmCollect}
                onCancel={() => setConfirming(false)}
              />
            }
          />
        </>
      ) : (
        <HudLoading line={words.dayBanner.reading} />
      )}
    </HudQuestPanel>
  );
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

const End = ({
  state,
  collecting,
  confirming,
  onCollect,
  onConfirm,
  onCancel,
}: {
  state: DayQuestReading["state"];
  collecting: boolean;
  confirming: boolean;
  onCollect: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) => {
  if (state === "running") return null;
  if (state === "collected") return <HudQuestDone />;
  if (confirming)
    return (
      <>
        <HudButton kind="secondary" size="sm" onClick={onCancel}>
          {words.cancel}
        </HudButton>
        <HudQuestClaim claiming={collecting} onClaim={onConfirm} />
      </>
    );
  return <HudQuestClaim claiming={collecting} onClaim={onCollect} />;
};
