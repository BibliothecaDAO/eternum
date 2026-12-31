import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { LEAST_MARGIN } from "./safe-area";
import { CREST } from "@/three/game-ui/frame-places";
import { HUD_HUNG_MARK } from "@/three/utils/labels/hud-clearance";
import type { HudLook } from "@/three/ui/hud-look";
import type { BadgeOptions } from "@/three/ui/parts/badge";
import { courtArt, kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { DayClock } from "../hud/day-clock";
import { HUD_PART, toneColor } from "./frame-marks";
import { FRAME_BAR_MARK } from "./frame-room";
import { type CardCell, type RealmCardView } from "./realm-card";

const PHONE_CREST = { width: 80, height: 98 } as const;
export const belowPhoneBar = (inset: number) => Math.max(LEAST_MARGIN, inset) + PHONE_CREST.height;
const BAR = { plate: 86, gap: 0 } as const;
const crestSize = (look: HudLook) => (look.phone ? PHONE_CREST : CREST);

export interface DayView {
  clock: DayClock;
  giftWaits: boolean;
  open: boolean;
  press: () => void;
}

interface BarSides {
  left: readonly UiNode[];
  middle: readonly UiNode[];
  right: readonly UiNode[];
}

export const barAcross = ({ left, middle, right }: BarSides, width: number): UiBox => {
  const { gap } = BAR;
  const group = { gap, align: "start" } as const;
  return row(
    [row(left, group), middle.length > 0 && row(middle, { ...group, grow: 1, justify: "center" }), row(right, group)],
    {
      width,
      justify: "between",
      height: PHONE_CREST.height,
      align: "start",
      gap,
      element: { tag: "div", attributes: FRAME_BAR_MARK },
    },
  );
};

export const stockStrip = (
  look: HudLook,
  view: RealmCardView,
  room: number,
  press: () => void,
  expanded = false,
): UiBox => {
  const { phone } = look;
  const stores = view.stores.filter((cell) => cell.key !== "lords");
  const width = phone ? Math.min(room, 440) : Math.min((room - CREST.width) / 2, 398);
  const band = (cells: readonly CardCell[], height: number, troops = false) => {
    const inset = phone ? 0 : 22;
    const art = phone ? courtArt.BAND : troops ? courtArt.TROOPS : courtArt.STORES;
    const space = () => column([], { grow: 1 });
    const compact = (width - inset) / cells.length < (phone ? 70 : 88);
    return stack(
      [
        image(art, width, { height, focus: phone ? [0.5, 1] : undefined }),
        row([space(), ...cells.flatMap((cell) => [stockChip(look, cell, compact), space()])], {
          width,
          height,
          align: "center",
          pad: troops ? [0, inset, 0, 0] : [0, 0, 0, inset],
        }),
      ],
      { width, height },
    );
  };
  const plate = (body: UiBox[], troops = false) =>
    kitOf(look).panel({
      face: "hung",
      width,
      height: phone ? BAR.plate : 64,
      press,
      label: troops ? words.troops : view.name,
      attributes: { ...(troops ? HUD_PART : { "data-frame-realm": "" }), "aria-expanded": String(expanded) },
      body,
    });
  if (!phone)
    return row([plate([band(stores, 64)]), view.troops.length > 0 && plate([band(view.troops, 64, true)], true)], {
      gap: CREST.width,
    });
  if (!view.troops.length) return plate([band(stores, BAR.plate)]);
  return plate([band(stores, 44), band(view.troops, 42, true)]);
};

const JOLT_REACH = 0.34;

const joltedSign = ({ icon, jolt = 1, flyTarget }: CardCell, size: number): UiBox => {
  const scale = 1 + JOLT_REACH * Math.sin(Math.PI * Math.min(1, jolt)) * (1 - jolt / 2);
  const shift = (-(scale - 1) * size) / 2;
  return stack(
    [
      stack([image(courtIcon(icon), size)], {
        width: size,
        height: size,
        view: () => ({ x: shift, y: shift, scale }),
      }),
    ],
    {
      width: size,
      height: size,
      element: { tag: "span", attributes: flyTarget ? { "data-fly-target": flyTarget } : undefined },
    },
  );
};

const stockChip = ({ tone, type, phone }: HudLook, cell: CardCell, compact: boolean): UiBox => {
  const size = phone ? (compact ? 16 : 19) : compact ? 19 : 24;
  const style = phone ? (compact ? type.strong : type.control) : compact ? type.control : type.value;
  const amount = text(
    cell.value ?? "",
    style,
    cell.valueColor === tone.warn ? tone.bad : (cell.valueColor ?? tone.ink),
    {
      lines: 1,
      leastSize: 10,
      shrink: true,
    },
  );
  return row([joltedSign(cell, size), amount], {
    align: "center",
    gap: phone ? 2 : 8,
    untouched: true,
    shrink: true,
    element: { tag: "span", label: cell.label, tip: cell.label, attributes: { role: "img", ...cell.attributes } },
  });
};

const dayTip = (clock: DayClock): string =>
  [
    words.dayEnds(clock.endsAt),
    words.dayLeftCompact(clock.secondsLeft) ? words.dayLeft(clock.secondsLeft) : undefined,
    clock.tomorrowSeconds === undefined ? undefined : words.tomorrowLasts(clock.tomorrowSeconds),
  ]
    .flatMap((phrase) => (phrase ? [words.phraseText(phrase)] : []))
    .join(" · ");

const GIFT_ON_THE_SUN: BadgeOptions = {
  word: "1",
  get label() {
    return words.gifts.one;
  },
};

const newsOfTheDay = (giftWaits: boolean, quest: QuestView | null): BadgeOptions | undefined => {
  if (giftWaits) return GIFT_ON_THE_SUN;
  return quest?.waits ? { word: "1", label: quest.label } : undefined;
};

export const dayPlate = (look: HudLook, { clock, giftWaits, open, press }: DayView, quest: QuestView | null): UiBox => {
  const reading = words.dayLeftCompact(clock.secondsLeft);
  const left = look.phone || !reading ? reading : words.phraseText({ ...words.dayLeft(clock.secondsLeft), reading });
  const day = words.dayName(clock.day);
  const { panel } = kitOf(look);
  const news = newsOfTheDay(giftWaits, quest);
  const { width, height } = crestSize(look);
  const told = column(
    [
      image(courtArt.SUN, look.phone ? 30 : 38),
      text(day, look.type.day, look.tone.ink, { lines: 1, shrink: true, leastSize: 12 }),
      left &&
        text(
          left,
          look.phone ? look.type.strong : look.type.control,
          clock.tone === "calm" ? look.tone.gold : toneColor(look, clock.tone),
          {
            lines: 1,
            shrink: true,
            element: {
              tag: "span",
              label: `${day} · ${words.phraseText(words.dayLeft(clock.secondsLeft))}`,
              attributes: { role: "timer", "data-tone": clock.tone },
            },
          },
        ),
    ],
    { width, pad: look.phone ? [6, 4, 0, 4] : [8, 0, 0, 0], align: "center" },
  );
  return panel({
    key: "day",
    face: "pennant",
    width,
    height,
    label: words.todayWord,
    tip: dayTip(clock),
    press,
    voice: "tab",
    attributes: {
      ...HUD_PART,
      ...HUD_HUNG_MARK,
      "aria-expanded": String(open),
      ...(quest && { "data-quest-standing": quest.standing }),
    },
    body: [crest(look, told, news)],
  });
};

const crest = (look: HudLook, told: UiBox, news?: BadgeOptions): UiBox => {
  const { width, height } = crestSize(look);
  return stack(
    [
      image(look.phone ? courtArt.PHONE_PENNANT : courtArt.PENNANT, width, { height }),
      told,
      news && { ...kitOf(look).badge(news), offset: [width - (look.phone ? 27 : 24), 3] },
    ],
    { width, height, untouched: true },
  );
};

export interface QuestView {
  iconUrl: string;
  label: string;
  open: boolean;
  standing: string;
  waits: boolean;
  badge: { icon?: IconMeaning; value?: string } | null;
  objective?: string;
  press: () => void;
}

export const questAttributes = (view: QuestView): Record<string, string> => ({
  ...HUD_PART,
  "data-daily-quest-chip": "",
  "data-quest-standing": view.standing,
  ...(view.waits && { "data-waits": "" }),
});
