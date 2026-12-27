import type { HudLook } from "@/three/ui/hud-look";
import type { BadgeOptions } from "@/three/ui/parts/badge";
import { footButton, kitOf } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { sharedWords } from "@bibliothecadao/types";

import type { DayClock } from "../hud/day-clock";
import { art, HUD_PART, shownMark, storeColor, toneColor } from "./frame-marks";
import { FRAME_BAR_MARK } from "./frame-room";
import type { StoreFigure } from "./store-figures";

const BAR = { height: 52, plate: 49, gap: 4, icon: 22 } as const;
const DAY_WIDTH = 84;
const WIDEST_STOCK = 460;
const BAR_SHADE = { height: 64, power: 0.86, beyond: 24 } as const;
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

interface BarSides {
  left: readonly UiNode[];
  middle: readonly UiNode[];
  right: readonly UiNode[];
}

export const barAcross = (look: HudLook, { left, middle, right }: BarSides, width: number): UiBox => {
  const { gap } = BAR;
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
          height: BAR.height,
          align: "center",
          gap,
        },
      ),
    ],
    { width, height: BAR.height, element: { tag: "div", attributes: FRAME_BAR_MARK } },
  );
};

export const phoneStock = (look: HudLook, view: PhoneStockView, room: number): UiBox => {
  const { realmName, sealed, realmOpen, openRealm, stores } = view;
  const press = realmName === null ? undefined : openRealm;
  return kitOf(look).panel({
    face: "strip",
    chosen: realmOpen,
    height: BAR.plate,
    width: Math.min(WIDEST_STOCK, room - BAR.gap),
    align: "center",
    justify: "center",
    press,
    label: press ? (realmName ?? undefined) : words.realmCard.stores,
    attributes: press ? { "aria-expanded": String(realmOpen), "data-frame-realm": "" } : { role: "group" },
    body: [
      row([sealed && art("final-seal", 20), ...stores.map((store) => stockChip(look, store))], {
        align: "center",
        gap: 8,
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

const stockChip = (look: HudLook, store: StoreFigure): UiBox =>
  row([joltedSign(store, BAR.icon), text(store.value, look.type.labelStrong, storeColor(look, store.tone))], {
    gap: 4,
    height: 34,
    align: "center",
    element: {
      tag: "span",
      label: store.line,
      tip: store.line,
      attributes: { role: "img", "data-store": store.kind },
    },
  });

export const timeLeftShort = ({ secondsLeft }: DayClock): string | undefined => {
  const reading = words.dayLeftCompact(secondsLeft);
  return reading === "" ? undefined : words.phraseText({ ...words.dayLeft(secondsLeft), reading });
};

export const dayTip = (clock: DayClock): string =>
  [
    words.dayEnds(clock.endsAt),
    words.dayLeftCompact(clock.secondsLeft) ? words.dayLeft(clock.secondsLeft) : undefined,
    clock.tomorrowSeconds === undefined ? undefined : words.tomorrowLasts(clock.tomorrowSeconds),
  ]
    .flatMap((phrase) => (phrase ? [words.phraseText(phrase)] : []))
    .join(" · ");

export const GIFT_ON_THE_SUN: BadgeOptions = {
  iconUrl: iconUrl("reward-chest"),
  label: words.gifts.one,
  size: "large",
};

const newsOfTheDay = (giftWaits: boolean, quest: QuestView | null): BadgeOptions | undefined => {
  if (giftWaits) return { word: "1", label: words.gifts.one, face: "news" };
  return quest?.waits ? { word: "1", label: quest.label, face: "news" } : undefined;
};

export const dayPlate = (look: HudLook, { clock, giftWaits, open, press }: DayView, quest: QuestView | null): UiBox => {
  const left = timeLeftShort(clock);
  const style = look.type.labelStrong;
  const day = `${words.day} ${clock.day ?? sharedWords.unknown}`;
  return kitOf(look).stoneBar(
    [
      {
        key: "day",
        width: DAY_WIDTH,
        chosen: open,
        badge: newsOfTheDay(giftWaits, quest),
        inside: column(
          [
            text(day, { ...style, size: 15, line: 19 }, look.tone.ink, { lines: 1 }),
            left && text(left, { ...style, size: 13, line: 16 }, toneColor(look, clock.tone), { lines: 1 }),
          ],
          { align: "center" },
        ),
        element: footButton({
          spoken: words.todayWord,
          press,
          attributes: {
            ...HUD_PART,
            "aria-expanded": String(open),
            ...(quest && { "data-quest-standing": quest.standing }),
          },
        }),
      },
    ],
    { height: BAR.plate },
  );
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
      iconUrl: iconUrl(view.icon),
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
