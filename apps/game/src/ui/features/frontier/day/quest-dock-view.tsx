import "./quest-dock.css";

import { useEffect, useState } from "react";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { HudButton, HudLoading, HudMeter } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import type { QuestFragmentDrip, QuestRewardOverflow } from "@bibliothecadao/eternum";
import type { QuestBonusSource } from "@bibliothecadao/eternum/game-client";
import { type AspectId, formatAmount, type QuestLine, questLine, ResourcesIds } from "@bibliothecadao/types";

import { EmissaryCard, EmissaryOk } from "../tutorial/aspect-emissary-dock";
import type { BaneFace } from "./bane-face";
import { type QuestStanding, standingStyle } from "./quest-standing";

export interface DayQuestFace extends QuestLine {
  icon: IconMeaning;
  name: string;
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
  layout: "desktop" | "phone";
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

export const QuestDockView = ({
  layout,
  speaker,
  quest,
  reading,
  standing,
  bane,
  undrawn = false,
  collecting,
  onCollect,
  onClose,
}: QuestDockProps) => {
  const baneLabel = bane ? (bane.kind === "world" ? bane.name : bane.title) : null;
  const label =
    baneLabel ?? (quest ? questTitle(quest, layout) : undrawn ? words.dayBanner.undrawnTitle : words.dayBanner.quest);
  const title = bane && layout === "phone" ? bane.title : label;
  const baneLifted = bane !== null && bane.broken;
  const meterTone = standing === "running" ? undefined : standing === "bane" ? "bad" : "good";
  const collectable = reading !== null && (reading.state === "done" || reading.state === "again");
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
    <EmissaryCard
      aspectId={bane ? undefined : speaker}
      kicker={bane?.kicker}
      layout={layout}
      label={label}
      title={title}
      tone={bane ? "bane" : undefined}
      picture={bane?.painting}
      className="quest-dock"
      attributes={{
        "data-daily-quest": "",
        "data-quest-layout": layout,
        "data-hud-part": "",
        "data-standing": standing,
      }}
      style={standingStyle(standing)}
      controls={<EmissaryOk onClose={onClose} />}
    >
      {bane && <BaneLine bane={bane} />}
      {quest && reading ? (
        <>
          <QuestLine quest={quest} reading={reading} named={bane !== null} />
          <HudMeter
            share={Math.min(1, reading.progress / reading.target)}
            tone={meterTone}
            label={words.dayBanner.count(reading.progress, reading.target, quest.unit)}
          />
          {overflow && <OverflowWarning overflow={overflow} />}
          <span className="quest-dock__foot">
            <Amount resource={ResourcesIds.Labor} amount={reading.reward.labor} />
            <Amount resource={ResourcesIds.Essence} amount={reading.reward.essence} />
            {reading.reward.fragments && reading.reward.fragments.max > 0 ? (
              <FragmentAmount drip={reading.reward.fragments} />
            ) : null}
            {reading.boost && reading.state !== "collected" && <BoostMark boost={reading.boost} />}
            <End
              state={reading.state}
              bane={bane !== null}
              lifted={baneLifted}
              size={layout === "phone" ? "sm" : "md"}
              collecting={collecting}
              confirming={confirmOpen}
              onCollect={handleCollect}
              onConfirm={confirmCollect}
              onCancel={() => setConfirming(false)}
            />
          </span>
        </>
      ) : undrawn ? (
        <span data-quest-undrawn className="quest-dock__objective">
          {words.dayBanner.undrawnLine}
        </span>
      ) : (
        <HudLoading line={words.dayBanner.reading} />
      )}
    </EmissaryCard>
  );
};

const questTitle = (quest: DayQuestFace, layout: QuestDockProps["layout"]) =>
  layout === "phone" ? quest.name : words.dayBanner.questTitle(quest.name);

const BaneLine = ({ bane }: { bane: BaneStanding }) => (
  <span className="quest-dock__bane" data-bane-row>
    <span
      className="quest-dock__effect"
      data-bane-effect
      data-lifted={bane.broken || undefined}
      data-tip={bane.effect}
      aria-label={bane.effect}
      role="img"
    >
      <Icon name="flame" size={14} />
      <span aria-hidden="true">{bane.mark}</span>
      {bane.chip}
    </span>
    {bane.doubles && (
      <span className="quest-dock__twice" data-bane-twice data-unlocked={bane.broken || undefined}>
        {bane.broken ? words.dayBanner.twiceUnlocked : words.dayBanner.twiceIfBroken}
      </span>
    )}
    <span
      className="quest-dock__break"
      data-bane-break
      data-lifted={bane.broken || undefined}
      role="img"
      aria-label={bane.spoken}
    >
      {bane.broken ? (
        <Icon name="check" size={12} />
      ) : bane.sender === null ? (
        <Icon name="people" size={14} />
      ) : (
        <AspectMark aspect={bane.sender} size={14} decorative />
      )}
      {bane.standing}
    </span>
  </span>
);

const QuestLine = ({ quest, reading, named }: { quest: DayQuestFace; reading: DayQuestReading; named: boolean }) => {
  const objective = questLine(quest, reading.target);
  return (
    <span data-quest-objective className="quest-dock__objective">
      {named ? (
        <>
          <Icon name={quest.icon} size={20} className="quest-dock__quest-icon" />
          <span>
            <strong>{quest.name}</strong> · {objective}
          </span>
        </>
      ) : (
        <span>{objective}</span>
      )}
    </span>
  );
};

const hasStorageOverflow = (overflow: QuestRewardOverflow) => overflow.labor > 0 || overflow.essence > 0;

const OverflowWarning = ({ overflow }: { overflow: QuestRewardOverflow }) => (
  <span role="alert" data-quest-cap-warning="" className="quest-dock__warning">
    <Icon name="warning" size={16} />
    <span>{words.dayBanner.storageOverflow(overflow)}</span>
  </span>
);

const Amount = ({ resource, amount }: { resource: ResourcesIds; amount: number }) => (
  <span
    data-reward={ResourcesIds[resource]}
    role="img"
    aria-label={words.dayBanner.rewardAmount(amount, resource)}
    className="quest-dock__reward"
  >
    <Icon name={resourceMeaning(resource)} size={18} />
    {formatAmount(amount)}
  </span>
);

const FragmentAmount = ({ drip }: { drip: QuestFragmentDrip }) => (
  <span
    data-reward="Fragments"
    role="img"
    aria-label={words.dayBanner.fragmentReward(drip)}
    className="quest-dock__reward quest-dock__reward--fragments"
  >
    <Icon name="fragment" size={18} />
    {words.dayBanner.fragmentRewardShort(drip)}
  </span>
);

const BoostMark = ({ boost }: { boost: QuestBoost }) => (
  <span
    data-quest-boost={boost.source}
    role="img"
    aria-label={words.dayBanner.questBoostFrom(boost.percent, boost.source)}
    className="quest-dock__reward quest-dock__reward--boost"
  >
    <Icon name={QUEST_BOOST_ICON[boost.source]} size={18} />
    {words.dayBanner.questBoost(boost.percent)}
  </span>
);

const LiftedStamp = () => (
  <span className="quest-dock__stamp" data-quest-check="lifted">
    <span className="quest-dock__stamp-dot" aria-hidden="true">
      <Icon name="check" size={10} />
    </span>
    {words.dayBanner.baneLifted}
  </span>
);

const End = ({
  state,
  bane,
  lifted,
  size,
  collecting,
  confirming,
  onCollect,
  onConfirm,
  onCancel,
}: {
  state: DayQuestReading["state"];
  bane: boolean;
  lifted: boolean;
  size: "sm" | "md";
  collecting: boolean;
  confirming: boolean;
  onCollect: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) => {
  if (state === "running") return lifted ? <LiftedStamp /> : null;
  if (state === "collected")
    return (
      <span className="quest-dock__stamps">
        <span className="quest-dock__stamp" data-quest-check="part" role="img" aria-label={words.dayBanner.collected}>
          <span className="quest-dock__stamp-dot" aria-hidden="true">
            <Icon name="check" size={10} />
          </span>
          {bane ? (lifted ? words.dayBanner.yourPart : words.dayBanner.yourPartDone) : words.dayBanner.collected}
        </span>
        {bane && lifted && <LiftedStamp />}
      </span>
    );
  if (confirming)
    return (
      <span className="quest-dock__stamps">
        <HudButton kind="secondary" size={size} onClick={onCancel}>
          {words.cancel}
        </HudButton>
        <HudButton
          kind="primary"
          size={size}
          icon="reward"
          busy={collecting ? words.dayBanner.collecting : undefined}
          onClick={onConfirm}
        >
          {words.dayBanner.collectAnyway}
        </HudButton>
      </span>
    );
  return (
    <span className="quest-dock__stamps">
      {bane && lifted && <LiftedStamp />}
      <HudButton
        kind="primary"
        size={size}
        icon="reward"
        busy={collecting ? words.dayBanner.collecting : undefined}
        onClick={onCollect}
      >
        {state === "again" ? words.dayBanner.collectAgain : words.dayBanner.collect}
      </HudButton>
    </span>
  );
};
