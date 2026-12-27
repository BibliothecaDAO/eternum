import { HUD_SEATS as STAGE } from "@/three/game-ui/hud-stage-view";
import { HUD_HUNG_MARK } from "@/three/utils/labels/hud-clearance";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { titled } from "@/three/ui/ui-look";
import { column, row, stack, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { sharedWords } from "@bibliothecadao/types";

import type { BoonToday } from "../day/boon-face";
import { boonMark } from "./boon-marks";
import { art, HUD_PART, shownMark, toneColor } from "./frame-marks";
import { type DayView, dayTip, GIFT_ON_THE_SUN, questAttributes, type QuestView } from "./top-bar";

export const DAY_STAND_WIDTH = 320;

const MIDDLE = DAY_STAND_WIDTH / 2;
const PICTURE = 40;
const PIECE = { width: 124, gap: 4 } as const;
const TAG = { height: 22, side: 7 } as const;
const UNDER_THE_DIAL = { top: 114, gap: 6 } as const;

const at = (node: UiBox, x: number, y: number): UiBox => ({ ...node, offset: [x, y] });

const nameTag = (look: HudLook, word: string, count?: string): UiBox =>
  kitOf(look).mapLabel.tag(
    [
      text(word, look.type.labelStrong, look.tone.ink, { lines: 1 }),
      count !== undefined && text(count, look.type.labelStrong, look.tone.gold, { lines: 1 }),
    ],
    { tint: "lineStrong", plate: "dark", height: TAG.height, sidePad: TAG.side },
  );

type Piece = Pick<Parameters<ReturnType<typeof kitOf>["panel"]>[0], "attributes"> & {
  key: string;
  label: string;
  tip?: string;
  press: () => void;
  width?: number;
};

const hungPiece = (look: HudLook, picture: UiNode, tag: UiBox, { attributes, ...door }: Piece): UiBox =>
  kitOf(look).panel({
    ...door,
    face: "bare",
    gap: PIECE.gap,
    align: "center",
    voice: "tab",
    attributes: { ...HUD_PART, ...attributes },
    body: [row([picture], { width: PICTURE, height: PICTURE, align: "center", justify: "center" }), tag],
  });

const besideTheDial = (piece: UiBox, across: number): UiBox =>
  at(piece, MIDDLE + across - PIECE.width / 2, STAGE.quest[1] - PICTURE / 2);

const boonPiece = (look: HudLook, boon: BoonToday, press: () => void, width?: number) =>
  hungPiece(look, shownMark(look, boonMark(boon, look)), nameTag(look, boon.name), {
    key: `${boon.effect}-${boon.name}`,
    label: boon.line,
    tip: boon.line,
    press,
    width,
  });

const questPiece = (look: HudLook, quest: QuestView): UiBox => {
  const waits = quest.waits && at(kitOf(look).badge({ word: "1", label: quest.label, tint: "good" }), 22, -8);
  const picture = stack([art(quest.icon, 28), waits], { width: 28, height: 28 });
  return hungPiece(look, picture, nameTag(look, words.dayBanner.quest, quest.count?.shown ?? quest.badge?.value), {
    key: "quest",
    label: quest.label,
    press: quest.press,
    width: PIECE.width,
    attributes: { ...questAttributes(quest), "aria-expanded": String(quest.open) },
  });
};

const dialFace = (look: HudLook, { clock, giftWaits, open, press }: DayView): UiBox => {
  const { radius, at: middle } = STAGE.dial;
  const across = radius * 2;
  const spoken = `${words.day} ${clock.day ?? sharedWords.unknown}`;
  const reading = words.dayLeftCompact(clock.secondsLeft);
  const left = words.dayLeft(clock.secondsLeft);
  const told = column(
    [
      text(spoken, titled(look.type.strong), look.tone.ink, { lines: 1 }),
      reading !== "" &&
        text(words.phraseText({ ...left, reading }), look.type.labelStrong, toneColor(look, clock.tone), {
          lines: 1,
          element: {
            tag: "span",
            label: `${spoken} · ${words.phraseText(left)}`,
            attributes: { role: "timer", "data-tone": clock.tone },
          },
        }),
    ],
    { width: across, height: across, align: "center", justify: "center" },
  );
  const gift = giftWaits && at(kitOf(look).badge(GIFT_ON_THE_SUN), across - 24, -4);
  return at(
    kitOf(look).panel({
      key: "day",
      face: "bare",
      width: across,
      height: across,
      label: words.todayWord,
      tip: dayTip(clock),
      press,
      voice: "tab",
      attributes: { ...HUD_PART, ...HUD_HUNG_MARK, "aria-expanded": String(open) },
      body: [stack([told, gift], { width: across, height: across })],
    }),
    MIDDLE + middle[0] - radius,
    middle[1] - radius,
  );
};

export const dayStand = (
  look: HudLook,
  { day, boons, quest }: { day: DayView; boons: readonly BoonToday[]; quest: QuestView | null },
): UiBox => {
  const [questAcross] = STAGE.quest;
  const hasUnder = boons.length > 1;
  const beside = hasUnder ? undefined : boons[0];
  const under = row(
    boons.map((boon) => boonPiece(look, boon, day.press)),
    { gap: UNDER_THE_DIAL.gap },
  );
  const { width: across, height: tall } = sizeWithin(under, Infinity);
  return stack(
    [
      dialFace(look, day),
      beside && besideTheDial(boonPiece(look, beside, day.press, PIECE.width), -questAcross),
      quest && besideTheDial(questPiece(look, quest), questAcross),
      hasUnder && at(under, MIDDLE - across / 2, UNDER_THE_DIAL.top),
    ],
    {
      width: DAY_STAND_WIDTH,
      height: hasUnder ? UNDER_THE_DIAL.top + tall : STAGE.dial.at[1] + STAGE.dial.radius,
    },
  );
};
