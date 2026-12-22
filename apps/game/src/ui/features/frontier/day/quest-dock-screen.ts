import { type AspectId, aspectName, questLine as questWordsOf } from "@bibliothecadao/types";

import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { image, row, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { ASPECT_EMISSARY_PORTRAITS } from "../tutorial/aspect-emissaries";
import type { BaneStanding, DayQuestFace, DayQuestReading } from "./quest-dock-view";
import { questBodyWidth, questClose, questDone, questLine, questPanel } from "./quest-panel-screen";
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
  bane: BaneStanding | null;
  undrawn: boolean;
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
  const { bane, quest, speaker, undrawn } = card;
  const tone = standingColor(look, card.standing);
  const name = bane?.name ?? quest?.name ?? (undrawn ? words.dayBanner.undrawnTitle : words.dayBanner.quest);
  const kicker = bane?.kicker ?? words.dayBanner.quest;
  return questPanel(
    {
      tint: tone,
      pictureUrl: iconUrl(bane?.painting ?? ASPECT_EMISSARY_PORTRAITS[speaker], 256),
      mark: markOf(card),
      kicker,
      title: bane && look.phone ? bane.title : name,
      label: `${kicker}: ${name}`,
      controls: [questClose(card.close, look)],
      attributes: {
        "data-daily-quest": "",
        "data-quest-layout": look.phone ? "phone" : "desktop",
        "data-hud-part": "",
        "data-standing": card.standing,
      },
      body: [bane && baneRibbon(bane, card.reading?.state, tone, look), ...questBody(card, tone, look, width)],
    },
    look,
    width,
  );
};

const markOf = ({ bane, quest, speaker }: QuestCard): { url: string; label: string } | undefined => {
  if (!bane) return { url: iconUrl(aspectMeaning(speaker)), label: aspectName(speaker) };
  return quest ? { url: iconUrl(quest.icon), label: quest.name } : undefined;
};

const questBody = (card: QuestCard, tone: UiColor, look: HudLook, width: number): UiNode[] => {
  const { quest, reading } = card;
  const said = (line: string) => text(line, look.type.body, look.tone.ink, { shrink: true });
  if (!quest || !reading)
    return [questLine([said(card.undrawn ? words.dayBanner.undrawnLine : words.dayBanner.reading)])];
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
  row([{ ...kitOf(look).notice({ tint: "warn", iconUrl: iconUrl("warning"), line, urgent: true }), grow: 1 }], {
    element: { tag: "div", attributes: { "data-quest-cap-warning": "" } },
  });

const rewardsRow = (card: QuestCard, tone: UiColor, look: HudLook, width: number): UiBox => {
  const { rewards, bane, reading } = card;
  const style = look.type.labelStrong;
  const fullWidth = rewards.reduce(
    (total, reward) => total + REWARD_ICON_SIZE + 2 + REWARD_GAP + textWidth(reward.full, style),
    0,
  );
  const isRunning = reading?.state === "running";
  const short = fullWidth > questBodyWidth(look, width) - (isRunning ? 0 : END_WIDTH);
  const spent = bane?.broken || reading?.state === "collected";
  return row(
    [
      row(
        [
          ...rewards.filter((reward) => !reward.spent).map((reward) => rewardMark(reward, short, look)),
          bane?.doubles && !spent && twiceMark(look),
        ],
        {
          gap: REWARD_GAP,
          align: "center",
          grow: 1,
          element: { tag: "div", attributes: { "data-quest-rewards": "" } },
        },
      ),
      ...claimEnd(card, tone, look),
    ],
    { gap: 8, align: "center", height: 26 },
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

const twiceMark = (look: HudLook): UiNode =>
  row([kitOf(look).chip(words.dayBanner.twiceTag, { tint: "gold", label: words.dayBanner.twiceIfBroken })], {
    element: { tag: "span", attributes: { "data-bane-twice": "" } },
  });

const claimEnd = (card: QuestCard, tone: UiColor, look: HudLook): UiNode[] => {
  const state = card.reading?.state;
  if (state === "running" || state === undefined) return [];
  if (state === "collected") return [questDone(words.dayBanner.claimed, look, tone)];
  const { button } = kitOf(look);
  const claim = (label: string, press: () => void) =>
    button(label, press, {
      kind: "primary",
      size: "small",
      busy: card.collecting ? words.dayBanner.claiming : undefined,
    });
  if (card.confirming)
    return [button(words.cancel, card.cancel, { size: "small" }), claim(words.dayBanner.claim, card.confirm)];
  return [claim(state === "again" ? words.dayBanner.claimTwice : words.dayBanner.claim, card.collect)];
};

const baneRibbon = (
  bane: BaneStanding,
  state: DayQuestReading["state"] | undefined,
  tint: UiColor,
  look: HudLook,
): UiBox => {
  const lifted = bane.doubles && state === "again" ? words.dayBanner.brokenTwice : words.dayBanner.baneLifted;
  const { chip } = kitOf(look);
  const sender = iconUrl(bane.sender === null ? "people" : aspectMeaning(bane.sender));
  return row(
    [
      bane.broken
        ? chip(lifted, { iconUrl: iconUrl("check"), tint, label: lifted })
        : chip(bane.chip, {
            iconUrl: iconUrl("flame"),
            tint,
            label: `${bane.effect} · ${bane.spoken}`,
            end: row([image(sender, 16), text(bane.standing, look.type.label, look.tone.ink)], {
              gap: 4,
              align: "center",
            }),
          }),
    ],
    { element: { tag: "span", attributes: { "data-bane-row": "" } } },
  );
};
