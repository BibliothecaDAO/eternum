import { HUD_HUNG_MARK } from "@/three/utils/labels/hud-clearance";
import type { HudLook } from "@/three/ui/hud-look";
import type { BadgeOptions } from "@/three/ui/parts/badge";
import { courtArt, kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { DayClock } from "../hud/day-clock";
import { art, HUD_PART, shownMark, toneColor } from "./frame-marks";
import { FRAME_BAR_MARK } from "./frame-room";
import { type CardCell, type RealmCardView } from "./realm-card";
import { stockMarks } from "./silhouettes";

const BAR = { height: 98, plate: 86, gap: 0 } as const;
const DAY_WIDTH = 114;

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
      height: BAR.height,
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
  const width = phone ? Math.min(room, 440) : Math.min((room - DAY_WIDTH) / 2, 398);
  const band = (cells: readonly CardCell[], height: number, troops = false) => {
    const inset = phone ? 0 : 22;
    const art = phone ? courtArt.BAND : troops ? courtArt.TROOPS : courtArt.STORES;
    const space = () => column([], { grow: 1 });
    const compact = (width - inset) / cells.length < (phone ? 70 : 88);
    return stack(
      [
        image(art, width, { height }),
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
      gap: DAY_WIDTH,
    });
  if (!view.troops.length) return plate([band(stores, BAR.plate)]);
  return plate([band(stores, 44), band(view.troops, 42, true)]);
};

const JOLT_REACH = 0.34;

const joltedSign = ({ key, icon, jolt = 1, flyTarget }: CardCell, size: number): UiBox => {
  const url = stockMarks.get(key);
  const scale = 1 + JOLT_REACH * Math.sin(Math.PI * Math.min(1, jolt)) * (1 - jolt / 2);
  const shift = (-(scale - 1) * size) / 2;
  return stack(
    [
      stack([url ? image(url, size) : art(icon, size)], {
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
      shrink: true,
    },
  );
  return row([joltedSign(cell, size), amount], {
    align: "center",
    gap: phone ? 4 : 8,
    untouched: true,
    shrink: true,
    element: { tag: "span", label: cell.label, tip: cell.label, attributes: { role: "img", ...cell.attributes } },
  });
};

const timeLeftShort = ({ secondsLeft }: DayClock): string | undefined => {
  const reading = words.dayLeftCompact(secondsLeft);
  return reading === "" ? undefined : words.phraseText({ ...words.dayLeft(secondsLeft), reading });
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
  label: words.gifts.one,
};

const newsOfTheDay = (giftWaits: boolean, quest: QuestView | null): BadgeOptions | undefined => {
  if (giftWaits) return GIFT_ON_THE_SUN;
  return quest?.waits ? { word: "1", label: quest.label } : undefined;
};

export const dayPlate = (look: HudLook, { clock, giftWaits, open, press }: DayView, quest: QuestView | null): UiBox => {
  const left = timeLeftShort(clock);
  const day = words.dayName(clock.day);
  const { panel, badge } = kitOf(look);
  const news = newsOfTheDay(giftWaits, quest);
  const width = look.phone ? 80 : DAY_WIDTH;
  const height = look.phone ? BAR.height : 117;
  const told = column(
    [
      image(courtArt.SUN, look.phone ? 30 : 38),
      text(day, look.type.day, look.tone.ink, { lines: 1, shrink: true }),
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
    { width, pad: [look.phone ? 6 : 8, 0, 0, 0], align: "center" },
  );
  return panel({
    key: "day",
    face: "hung",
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
    body: [
      stack(
        [
          image(look.phone ? courtArt.PHONE_PENNANT : courtArt.PENNANT, width, { height }),
          told,
          news && { ...badge(news), offset: [width - 24, 3] },
        ],
        {
          width,
          height,
          untouched: true,
        },
      ),
    ],
  });
};

export interface QuestView {
  iconUrl: string;
  label: string;
  open: boolean;
  standing: string;
  color: UiColor;
  running: boolean;
  waits: boolean;
  ringShare: number | undefined;
  badge: { icon?: IconMeaning; value?: string } | null;
  name?: string;
  objective?: string;
  press: () => void;
}

export const questAttributes = (view: QuestView): Record<string, string> => ({
  ...HUD_PART,
  "aria-haspopup": "dialog",
  "data-daily-quest-chip": "",
  "data-quest-standing": view.standing,
  ...(view.waits && { "data-waits": "" }),
});

const WHOLE_HEIGHT = 66;

export const questPill = (look: HudLook, view: QuestView): UiBox => {
  const { tone, type } = look;
  const { color, running, badge, name, objective } = view;
  const ink = running ? tone.ink : color;
  return kitOf(look).chip("", {
    pill: true,
    height: WHOLE_HEIGHT,
    label: view.label,
    press: view.press,
    expanded: view.open,
    edge: running ? undefined : color,
    start: shownMark(look, {
      size: 32,
      iconUrl: view.iconUrl,
      label: view.label,
      ring: { share: view.ringShare ?? 0, tint: running ? "gold" : color },
      tint: view.open ? "gold" : running ? "lineStrong" : color,
    }),
    end: row(
      [
        column(
          [
            name && text(name, type.strong, ink, { lines: 1 }),
            objective && text(objective, type.label, tone.muted, { shrink: true }),
          ],
          { grow: 1 },
        ),
        badge && questCount(look, badge, running, color),
      ],
      { gap: 8, align: "center", grow: 1 },
    ),
    attributes: questAttributes(view),
  });
};

const questCount = (
  look: HudLook,
  { icon, value }: NonNullable<QuestView["badge"]>,
  running: boolean,
  color: UiColor,
) =>
  icon === undefined
    ? text(value ?? "", look.type.labelStrong, running ? look.tone.ink : color)
    : kitOf(look).badge({
        word: value,
        iconUrl: iconUrl(icon),
        tint: color,
        face: value === undefined ? "filled" : "outlined",
        size: "large",
      });
