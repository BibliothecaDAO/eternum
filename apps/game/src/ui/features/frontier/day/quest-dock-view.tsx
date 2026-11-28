import "./quest-dock.css";

import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { HudButton, HudLoading, HudMeter } from "@/ui/design-system/kit/hud-elements";
import { DAY_BANNER_WORDS as WORDS } from "@/ui/design-system/kit/words";
import { type AspectId, formatAmount, type QuestLine, questLine, ResourcesIds } from "@bibliothecadao/types";

import { EmissaryCard, EmissaryOk } from "../tutorial/aspect-emissary-dock";
import type { BaneFace } from "./bane-face";

export interface DayQuestFace extends QuestLine {
  icon: IconMeaning;
  name: string;
}

export interface DayQuestReading {
  progress: number;
  target: number;
  reward: { labor: number; essence: number };
  state: "running" | "done" | "collected" | "again";
}

export interface BaneStanding extends BaneFace {
  standing: string;
  broken: boolean;
  aspect: AspectId;
}

export interface QuestDockProps {
  layout: "desktop" | "phone";
  speaker: AspectId;
  quest: DayQuestFace | null;
  reading: DayQuestReading | null;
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
  bane,
  undrawn = false,
  collecting,
  onCollect,
  onClose,
}: QuestDockProps) => {
  const baneLabel = bane ? (bane.kind === "world" ? bane.name : bane.title) : null;
  const label = baneLabel ?? (quest ? questTitle(quest, layout) : undrawn ? WORDS.undrawnTitle : WORDS.quest);
  const title = bane && layout === "phone" ? bane.title : label;
  const personalDone = reading !== null && reading.state !== "running";
  const baneLifted = bane !== null && bane.broken;
  const meterTone = personalDone ? "good" : bane ? "bad" : undefined;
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
        "data-quest-done": personalDone ? "" : undefined,
        "data-bane-lifted": baneLifted ? "" : undefined,
      }}
      controls={<EmissaryOk onClose={onClose} />}
    >
      {bane && <BaneLine bane={bane} />}
      {quest && reading ? (
        <>
          <QuestLine quest={quest} reading={reading} named={bane !== null} />
          <HudMeter
            share={Math.min(1, reading.progress / reading.target)}
            tone={meterTone}
            label={WORDS.count(reading.progress, reading.target, quest.unit)}
          />
          <span className="quest-dock__foot">
            <Amount resource={ResourcesIds.Labor} amount={reading.reward.labor} />
            <Amount resource={ResourcesIds.Essence} amount={reading.reward.essence} />
            <span className="flex-1" />
            <End
              state={reading.state}
              bane={bane !== null}
              lifted={baneLifted}
              size={layout === "phone" ? "sm" : "md"}
              collecting={collecting}
              onCollect={onCollect}
            />
          </span>
        </>
      ) : undrawn ? (
        <span data-quest-undrawn className="quest-dock__objective">
          {WORDS.undrawnLine}
        </span>
      ) : (
        <HudLoading line={WORDS.reading} />
      )}
    </EmissaryCard>
  );
};

const questTitle = (quest: DayQuestFace, layout: QuestDockProps["layout"]) =>
  layout === "phone" ? quest.name : WORDS.questTitle(quest.name);

const BaneLine = ({ bane }: { bane: BaneStanding }) => (
  <span className="quest-dock__bane" data-bane-row>
    <span
      className="quest-dock__effect"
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
      <span className="quest-dock__twice" data-unlocked={bane.broken || undefined}>
        {bane.broken ? WORDS.twiceUnlocked : WORDS.twiceIfBroken}
      </span>
    )}
    <span className="quest-dock__break" data-lifted={bane.broken || undefined}>
      {bane.broken ? <Icon name="check" size={12} /> : <AspectMark aspect={bane.aspect} size={14} decorative />}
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

const Amount = ({ resource, amount }: { resource: ResourcesIds; amount: number }) => (
  <span
    data-reward={ResourcesIds[resource]}
    role="img"
    aria-label={WORDS.rewardAmount(amount, resource)}
    className="quest-dock__reward"
  >
    <Icon name={resourceMeaning(resource)} size={18} />
    {formatAmount(amount)}
  </span>
);

const LiftedStamp = () => (
  <span className="quest-dock__stamp" data-quest-check="lifted">
    <span className="quest-dock__stamp-dot" aria-hidden="true">
      <Icon name="check" size={10} />
    </span>
    {WORDS.baneLifted}
  </span>
);

const End = ({
  state,
  bane,
  lifted,
  size,
  collecting,
  onCollect,
}: {
  state: DayQuestReading["state"];
  bane: boolean;
  lifted: boolean;
  size: "sm" | "md";
  collecting: boolean;
  onCollect: () => void;
}) => {
  if (state === "running") return lifted ? <LiftedStamp /> : null;
  if (state === "collected")
    return (
      <span className="quest-dock__stamps">
        <span className="quest-dock__stamp" data-quest-check="part" role="img" aria-label={WORDS.collected}>
          <span className="quest-dock__stamp-dot" aria-hidden="true">
            <Icon name="check" size={10} />
          </span>
          {bane ? (lifted ? WORDS.yourPart : WORDS.yourPartDone) : WORDS.collected}
        </span>
        {bane && lifted && <LiftedStamp />}
      </span>
    );
  return (
    <span className="quest-dock__stamps">
      {bane && lifted && <LiftedStamp />}
      <HudButton
        kind="primary"
        size={size}
        icon="reward"
        busy={collecting ? WORDS.collecting : undefined}
        onClick={onCollect}
      >
        {state === "again" ? WORDS.collectAgain : WORDS.collect}
      </HudButton>
    </span>
  );
};
