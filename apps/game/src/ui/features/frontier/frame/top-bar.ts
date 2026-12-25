import type { HudLook } from "@/three/ui/hud-look";
import type { BadgeOptions } from "@/three/ui/parts/badge";
import { kitOf } from "@/three/ui/ui-kit";
import {
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiColor,
  type UiInsets,
  type UiNode,
  type UiTextStyle,
} from "@/three/ui/ui-node";
import { HUD_HUNG_MARK } from "@/three/utils/labels/hud-clearance";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { sharedWords } from "@bibliothecadao/types";

import { type DayClock, dayElapsedShare } from "../hud/day-clock";
import { art, HUD_PART, shownMark, storeColor, toneColor } from "./frame-marks";
import { FRAME_BAR_MARK } from "./frame-room";
import type { StoreFigure } from "./store-figures";

const PLATE_HEIGHT = 48;
const BAR_HEIGHT = 52;
const BAR_SHADE = { height: 64, power: 0.86, beyond: 24 } as const;
const SMALLEST_PHONE = 370;
const NARROW_PLATE = 56;
const SMALL_PHONE = 440;

export interface DayView {
  clock: DayClock;
  giftWaits: boolean;
  open: boolean;
  press: () => void;
}

interface PhoneStockView {
  realmName: string | null;
  sealed: boolean;
  realmOpen: boolean;
  openRealm?: () => void;
  stores: readonly StoreFigure[];
}

interface MenuButtonView {
  open: boolean;
  dot?: string;
  press: () => void;
}

interface BarSizes {
  icon: number;
  pad: number;
  side: number;
  gap: number;
  stores: number;
  figure: number;
  plate: UiInsets;
  label: boolean;
}

const barSizes = (width: number): BarSizes =>
  width <= SMALLEST_PHONE
    ? { icon: 30, pad: 0, side: 4, gap: 6, stores: 5, figure: 0, plate: [0, 2, 4, 0], label: true }
    : width <= SMALL_PHONE
      ? { icon: 30, pad: 0, side: 6, gap: 6, stores: 6, figure: 0, plate: [0, 2, 4, 0], label: false }
      : { icon: 20, pad: 8, side: 14, gap: 8, stores: 6, figure: 2, plate: [0, 6, 4, 4], label: false };

interface BarSides {
  left: readonly UiNode[];
  middle: readonly UiNode[];
  right: readonly UiNode[];
}

export const barAcross = (look: HudLook, { left, middle, right }: BarSides, width: number): UiBox => {
  const { gap, side } = barSizes(width);
  const group = { gap, align: "center" } as const;
  return stack(
    [
      {
        ...kitOf(look).shade(width + BAR_SHADE.beyond * 2, BAR_SHADE.height, "top", BAR_SHADE.power),
        offset: [-BAR_SHADE.beyond, 0],
      },
      row(
        [
          row(left, group),
          middle.length > 0 && row(middle, { ...group, grow: 1, justify: "center" }),
          row(right, group),
        ],
        {
          width,
          justify: "between",
          height: BAR_HEIGHT,
          align: "center",
          gap,
          pad: [0, side, 0, side],
        },
      ),
    ],
    { width, height: BAR_HEIGHT, element: { tag: "div", attributes: FRAME_BAR_MARK } },
  );
};

export const phoneStock = (look: HudLook, view: PhoneStockView, width: number): UiBox => {
  const { realmName, sealed, realmOpen, openRealm, stores } = view;
  const sizes = barSizes(width);
  const press = realmName === null ? undefined : openRealm;
  const style = sizes.label ? look.type.labelStrong : look.type.strong;
  return kitOf(look).panel({
    face: "button",
    chosen: realmOpen,
    height: PLATE_HEIGHT,
    pad: sizes.plate,
    width: width - sizes.side * 2 - 2 * NARROW_PLATE - 2 * sizes.gap,
    align: "center",
    justify: "center",
    press,
    label: press ? (realmName ?? undefined) : words.realmCard.stores,
    attributes: press ? { "aria-expanded": String(realmOpen), "data-frame-realm": "" } : { role: "group" },
    body: [
      row([sealed && art("final-seal", 20), ...stores.map((store) => stockChip(look, store, style, sizes))], {
        align: "center",
        gap: sizes.stores,
      }),
    ],
  });
};

const JOLT_REACH = 0.34;

const joltedSign = ({ icon, jolt = 1, flyTarget }: StoreFigure, size: number): UiBox => {
  const scale = 1 + JOLT_REACH * Math.sin(Math.PI * Math.min(1, jolt)) * (1 - jolt / 2);
  const shift = (-(scale - 1) * size) / 2;
  return stack([stack([art(icon, size)], { width: size, height: size, view: () => ({ x: shift, y: shift, scale }) })], {
    width: size,
    height: size,
    element: { tag: "span", attributes: { "data-fly-target": flyTarget } },
  });
};

const stockChip = (look: HudLook, store: StoreFigure, style: UiTextStyle, sizes: BarSizes): UiBox =>
  row([joltedSign(store, sizes.icon), text(store.value, style, storeColor(look, store.tone))], {
    gap: sizes.figure,
    height: 34,
    align: "center",
    pad: [0, sizes.pad, 0, sizes.pad],
    element: {
      tag: "span",
      label: store.line,
      tip: store.line,
      attributes: { role: "img", "data-store": store.kind },
    },
  });

export const menuButton = (look: HudLook, { open, dot, press }: MenuButtonView): UiBox =>
  kitOf(look).wordPlate({
    word: words.menu,
    iconUrl: iconUrl("menu"),
    size: "narrow",
    press,
    chosen: open,
    badge: dot === undefined ? undefined : { label: dot },
    attributes: {
      ...HUD_PART,
      "data-hud-menu": "",
      "aria-expanded": String(open),
      ...(open && { "aria-current": "page" }),
    },
  });

const dayTip = (clock: DayClock): string =>
  [
    words.dayEnds(clock.endsAt),
    words.dayLeftCompact(clock.secondsLeft) ? words.dayLeft(clock.secondsLeft) : undefined,
    clock.tomorrowSeconds === undefined ? undefined : words.tomorrowLasts(clock.tomorrowSeconds),
  ]
    .flatMap((phrase) => (phrase ? [words.phraseText(phrase)] : []))
    .join(" · ");

const questOnTheSun = ({ waits, label, count }: QuestView): BadgeOptions | undefined => {
  if (waits) return { word: "1", label, tint: "good" };
  return count && { word: count.shown, label: count.spoken, tint: "ink", face: "outlined" };
};

const GIFT_ON_THE_SUN: BadgeOptions = { iconUrl: iconUrl("reward-chest"), label: words.gifts.one, size: "large" };

const markOnTheSun = (giftWaits: boolean, quest: QuestView | null): BadgeOptions | undefined => {
  if (giftWaits) return GIFT_ON_THE_SUN;
  return quest ? questOnTheSun(quest) : undefined;
};

export const dayPlate = (look: HudLook, { clock, giftWaits, open, press }: DayView, quest: QuestView | null): UiBox =>
  kitOf(look).wordPlate({
    word: `${words.day} ${clock.day ?? sharedWords.unknown}`,
    label: words.todayWord,
    tip: dayTip(clock),
    iconUrl: iconUrl("sun"),
    size: "narrow",
    tint: clock.tone === "calm" ? undefined : toneColor(look, clock.tone),
    press,
    chosen: open,
    badge: markOnTheSun(giftWaits, quest),
    attributes: {
      ...HUD_PART,
      "aria-expanded": String(open),
      ...(quest && { "data-quest-standing": quest.standing }),
    },
  });

const giftSign = (): UiNode =>
  image(iconUrl("reward-chest"), 20, {
    element: { tag: "span", label: words.gifts.one, attributes: { role: "img" } },
  });

export const dayPill = (look: HudLook, { clock, giftWaits, open, press }: DayView, ring: boolean): UiBox => {
  const share = dayElapsedShare(clock);
  const { tone, type } = look;
  const left = words.dayLeftCompact(clock.secondsLeft);
  const day = clock.day ?? sharedWords.unknown;
  const mark = clock.tone === "ember" ? tone.bad : tone.gold;
  const spoken = `${words.day} ${day}`;
  const timeLeft =
    left !== "" &&
    text(left, type.strong, mark, {
      element: {
        tag: "span",
        label: `${spoken} · ${words.phraseText(words.dayLeft(clock.secondsLeft))}`,
        attributes: { role: "timer", "data-tone": clock.tone },
      },
    });
  return kitOf(look).chip(spoken, {
    pill: true,
    label: words.todayWord,
    tip: dayTip(clock),
    press,
    expanded: open,
    start: ring
      ? shownMark(look, {
          size: 24,
          iconUrl: iconUrl("sun"),
          label: words.todayWord,
          ring: { share: share ?? 0, tint: toneColor(look, clock.tone) },
        })
      : undefined,
    bar: ring || share === undefined ? undefined : { value: share, max: 1, tint: mark },
    end: row([giftWaits && giftSign(), timeLeft], { gap: 6, align: "center" }),
    attributes: { ...HUD_PART, ...HUD_HUNG_MARK },
  });
};

export interface QuestView {
  icon: IconMeaning;
  label: string;
  open: boolean;
  standing: string;
  color: UiColor;
  running: boolean;
  waits: boolean;
  ringShare: number | undefined;
  barShare: number | undefined;
  badge: { icon?: IconMeaning; value?: string } | null;
  count?: { shown: string; spoken: string };
  name?: string;
  objective?: string;
  press: () => void;
}

const questAttributes = (view: QuestView): Record<string, string> => ({
  ...HUD_PART,
  "aria-haspopup": "dialog",
  "data-daily-quest-chip": "",
  "data-quest-standing": view.standing,
  ...(view.waits && { "data-waits": "" }),
});

const WHOLE_HEIGHT = 66;

export const questPill = (look: HudLook, view: QuestView, detail: "all" | "name" | "none"): UiBox => {
  const { tone, type } = look;
  const { color, running, badge, name, objective, barShare } = view;
  const ink = running ? tone.ink : color;
  const whole = detail === "all";
  return kitOf(look).chip("", {
    pill: true,
    height: whole ? WHOLE_HEIGHT : undefined,
    label: view.label,
    press: view.press,
    expanded: view.open,
    edge: running ? undefined : color,
    start: shownMark(look, {
      size: 32,
      iconUrl: iconUrl(view.icon),
      label: view.label,
      ring: { share: view.ringShare ?? 0, tint: running ? "gold" : color },
      tint: view.open ? "gold" : running ? "lineStrong" : color,
    }),
    end: row(
      [
        column(
          [
            detail !== "none" && name && text(name, type.strong, ink, { lines: 1 }),
            whole && objective && text(objective, type.label, tone.muted, { shrink: true }),
          ],
          { grow: whole ? 1 : undefined },
        ),
        badge && questCount(look, badge, running, color),
      ],
      { gap: 8, align: "center", grow: whole ? 1 : undefined },
    ),
    bar: barShare === undefined || whole ? undefined : { value: barShare, max: 1, tint: running ? "accent" : color },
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
