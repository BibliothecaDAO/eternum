import { type AspectId, aspectName, questLine as questWordsOf, sharedWords } from "@bibliothecadao/types";

import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { ASPECT_EMISSARY_PORTRAITS } from "../tutorial/aspect-emissaries";
import type { DayQuestFace, DayQuestReading } from "./quest-dock-view";
import { questBodyWidth, questDone, questLine, questPanel } from "./quest-panel-screen";
import { type QuestStanding, standingColor } from "./quest-standing";

export interface QuestReward {
  icon: IconMeaning;
  full: string;
  short: string;
  label: string;
  gold?: boolean;
  spent?: boolean;
  attributes: Readonly<Record<string, string>>;
}

export interface QuestCard {
  speaker: AspectId;
  quest: DayQuestFace | null;
  reading: DayQuestReading | null;
  rewards: readonly QuestReward[];
  overflowLine: string | null;
  standing: QuestStanding;
  collecting: boolean;
  confirming: boolean;
  collect: () => void;
  confirm: () => void;
  cancel: () => void;
  close: () => void;
}

const REWARD_ICON_SIZE = 18;
const REWARD_GAP = 8;
const END_WIDTH = 150;

export const questDockScreen = (card: QuestCard, look: HudLook, width: number): UiBox => {
  const { quest, speaker } = card;
  const tone = standingColor(look, card.standing);
  const kicker = words.dayBanner.quest;
  const name = quest?.name ?? kicker;
  return questPanel(
    {
      tint: tone,
      pictureUrl: iconUrl(ASPECT_EMISSARY_PORTRAITS[speaker], 256),
      mark: { url: iconUrl(aspectMeaning(speaker)), label: sharedWords.aspectOf(aspectName(speaker)) },
      kicker: words.dayBanner.questFrom(speaker),
      title: name,
      label: `${kicker}: ${name}`,
      controls: [],
      close: card.close,
      attributes: questAttributes(card, look),
      body: questBody(card, tone, look, width),
    },
    look,
    width,
  );
};

const questAttributes = (card: QuestCard, look: HudLook) => ({
  "data-daily-quest": "",
  "data-quest-layout": look.phone ? "phone" : "desktop",
  "data-standing": card.standing,
});

export const questInToday = (card: QuestCard, look: HudLook, width: number): UiBox =>
  column(questBody(card, standingColor(look, card.standing), look, width), {
    gap: 4,
    element: { tag: "div", label: words.dayBanner.quest, attributes: questAttributes(card, look) },
  });

const questBody = (card: QuestCard, tone: UiColor, look: HudLook, width: number): UiNode[] => {
  const { quest, reading } = card;
  const said = (line: string) => text(line, look.type.body, look.tone.ink, { shrink: true });
  if (!quest || !reading) return [questLine([said(words.dayBanner.reading)])];
  const { type, tone: colours } = look;
  return [
    questLine(
      [said(questWordsOf(quest, reading.target))],
      card.overflowLine
        ? undefined
        : text(words.dayBanner.fractionFull(reading.progress, reading.target), type.labelStrong, colours.ink),
    ),
    ...(quest.detail
      ? [
          text(quest.detail, type.label, colours.muted, {
            element: { tag: "span", attributes: { "data-quest-detail": "" } },
          }),
        ]
      : []),
    card.overflowLine ? overflowWarning(card.overflowLine, look) : questMeter(reading, quest, tone, look),
    rewardsRow(card, tone, look, width),
  ];
};

const questMeter = ({ progress, target }: DayQuestReading, quest: DayQuestFace, tone: UiColor, look: HudLook): UiNode =>
  kitOf(look).bar({
    label: words.dayBanner.count(progress, target, quest.unit),
    value: progress,
    max: target,
    tint: tone,
  });

const overflowWarning = (line: string, look: HudLook): UiNode =>
  row(
    [
      {
        ...kitOf(look).notice({ face: "plain", tint: "warn", iconUrl: iconUrl("warning"), line, urgent: true }),
        grow: 1,
      },
    ],
    {
      element: { tag: "div", attributes: { "data-quest-cap-warning": "" } },
    },
  );

const rewardsRow = (card: QuestCard, tone: UiColor, look: HudLook, width: number): UiBox => {
  const { rewards, reading } = card;
  const style = look.type.labelStrong;
  const fullWidth = rewards.reduce(
    (total, reward) => total + REWARD_ICON_SIZE + 2 + REWARD_GAP + textWidth(reward.full, style),
    0,
  );
  const isRunning = reading?.state === "running";
  const short = fullWidth > questBodyWidth(look, width) - (isRunning ? 0 : END_WIDTH);
  return row(
    [
      row(
        rewards.filter((reward) => !reward.spent).map((reward) => rewardMark(reward, short, look)),
        {
          gap: REWARD_GAP,
          align: "center",
          grow: 1,
          element: { tag: "div", attributes: { "data-quest-rewards": "" } },
        },
      ),
      ...claimEnd(card, tone, look),
    ],
    { gap: 8, align: "center" },
  );
};

const rewardMark = (reward: QuestReward, short: boolean, { type, tone }: HudLook): UiNode =>
  row(
    [
      image(iconUrl(reward.icon), REWARD_ICON_SIZE),
      text(short ? reward.short : reward.full, type.labelStrong, reward.gold ? tone.gold : tone.ink),
    ],
    { gap: 2, align: "center", element: { tag: "span", label: reward.label, attributes: reward.attributes } },
  );

const claimEnd = (card: QuestCard, tone: UiColor, look: HudLook): UiNode[] => {
  const state = card.reading?.state;
  if (state === "running" || state === undefined) return [];
  if (state === "collected") {
    const label = words.dayBanner.claimed;
    return [text(label, look.type.labelStrong, tone), questDone(label, look, tone)];
  }
  const { button } = kitOf(look);
  const claim = (label: string, press: () => void) =>
    button(label, press, {
      kind: "primary",
      size: "small",
      busy: card.collecting ? words.dayBanner.claiming : undefined,
    });
  if (card.confirming)
    return [button(words.cancel, card.cancel, { size: "small" }), claim(words.dayBanner.claim, card.confirm)];
  return [claim(words.dayBanner.claim, card.collect)];
};
