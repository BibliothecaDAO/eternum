import { textWidth } from "@/three/ui/ui-type";
import type { HudLook } from "@/three/ui/hud-look";
import type { BadgeOptions } from "@/three/ui/parts/badge";
import { footButton, kitOf } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { DayClock } from "../hud/day-clock";
import { art, HUD_PART, shownMark, toneColor } from "./frame-marks";
import { FRAME_BAR_MARK } from "./frame-room";
import { crestMark, standingOf, type CardCell, type RealmCardView } from "./realm-card";
import { HUD_SEATS as STAGE } from "@/three/game-ui/hud-stage-view";
import { COMPUTER_EDGE } from "./hud-seats";

const BAR = { height: 68, plate: 64, gap: 4 } as const;
const DAY_WIDTH = 80;
const STORE_ICON = 30;
const STOCK_WIDTH = (STAGE.hex.at[0] - COMPUTER_EDGE) * 2;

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
  const group = { gap, align: "center" } as const;
  return row(
    [row(left, group), middle.length > 0 && row(middle, { ...group, grow: 1, justify: "center" }), row(right, group)],
    {
      width,
      justify: "between",
      height: BAR.height,
      align: "center",
      gap,
      element: { tag: "div", attributes: FRAME_BAR_MARK },
    },
  );
};

const realmHeading = (look: HudLook, view: RealmCardView, width: number): UiBox => {
  const { type, tone } = look;
  return row(
    [
      crestMark(look, view, 46),
      column([
        row(
          [view.sealed && art("final-seal", 16), text(view.name, type.heading, tone.ink, { lines: 1, shrink: true })],
          { width: width - 60, align: "center", gap: 4 },
        ),
        row([view.aspect && art(view.aspect.icon, 16), text(standingOf(view), type.label, tone.muted, { lines: 1 })], {
          gap: 4,
          align: "center",
        }),
      ]),
    ],
    { width, align: "center", gap: 8 },
  );
};

export const stockStrip = (look: HudLook, view: RealmCardView, room: number, press: () => void): UiBox => {
  const { phone } = look;
  const { rule, panel } = kitOf(look);
  const stores = phone ? view.stores.filter((cell) => cell.key !== "lords") : view.stores;
  const measure = (names: boolean) =>
    stores.map((cell) => {
      const label = cell.reading?.text ?? (names ? cell.caption?.text : undefined);
      return Math.max(38, Math.ceil(textWidth(label ?? "", look.type.labelLight)));
    });
  const sum = (widths: number[]) => widths.reduce((total, width) => total + width, 0);
  const pad = 16;
  const labelled = phone ? [] : measure(true);
  const nameGap = 2;
  const dividers = stores.length - 1;
  const needed = pad + sum(labelled) + stores.length * nameGap + dividers;
  const names = !phone && needed <= room;
  const width = phone ? Math.min(388, room - BAR.gap) : names ? Math.max(STOCK_WIDTH, needed) : STOCK_WIDTH;
  const inside = width - pad;
  const compact = !names && !stores.some((cell) => cell.reading);
  const band = (cells: readonly CardCell[], troops: boolean) => {
    const widths = phone || troops ? [] : names ? labelled : measure(false);
    const kind = troops ? "troops" : compact ? "compact" : names ? "named" : "amounts";
    const spare = (inside - cells.length + 1 - sum(widths)) / cells.length;
    return row(
      cells.flatMap((cell, index) => [
        index > 0 && !phone && rule({ height: troops ? 26 : compact ? STORE_ICON + look.type.strong.line : 66 }),
        stockChip(look, cell, (widths[index] ?? 0) + spare, kind),
      ]),
      { align: phone ? "start" : "center", justify: "between", width: inside },
    );
  };
  return panel({
    face: "strip",
    width,
    height: phone ? BAR.plate : undefined,
    align: "center",
    justify: "center",
    gap: phone ? 0 : 6,
    pad: phone ? undefined : [8, 0, 8, 0],
    press,
    label: view.name,
    attributes: { "data-frame-realm": "" },
    body: [
      !phone && realmHeading(look, view, inside),
      !phone && rule({ width: inside, height: 1 }),
      band(stores, false),
      !phone && view.troops.length > 0 && rule({ width: inside, height: 1 }),
      !phone && view.troops.length > 0 && band(view.troops, true),
    ],
  });
};

const JOLT_REACH = 0.34;

const joltedSign = ({ icon, jolt = 1, flyTarget }: CardCell, size: number): UiBox => {
  const scale = 1 + JOLT_REACH * Math.sin(Math.PI * Math.min(1, jolt)) * (1 - jolt / 2);
  const shift = (-(scale - 1) * size) / 2;
  return stack([stack([art(icon, size)], { width: size, height: size, view: () => ({ x: shift, y: shift, scale }) })], {
    width: size,
    height: size,
    element: { tag: "span", attributes: flyTarget ? { "data-fly-target": flyTarget } : undefined },
  });
};

const stockChip = (
  look: HudLook,
  cell: CardCell,
  width: number,
  kind: "troops" | "named" | "amounts" | "compact",
): UiBox => {
  const { type, tone, phone } = look;
  const amount = text(
    cell.value ?? "",
    phone ? type.labelStrong : type.strong,
    cell.valueColor === tone.warn ? tone.bad : (cell.valueColor ?? tone.ink),
    { lines: 1 },
  );
  const icon = joltedSign(cell, kind === "troops" || phone ? 24 : STORE_ICON);
  const element = {
    tag: "span",
    label: cell.label,
    tip: cell.label,
    attributes: { role: "img", ...cell.attributes },
  } as const;
  if (kind === "troops") return row([icon, amount], { width, element, justify: "center", align: "center", gap: 4 });
  const caption = cell.reading ?? (kind === "named" ? cell.caption : undefined);
  return column(
    [icon, amount, caption && text(caption.text, phone ? type.label : type.labelLight, caption.color, { lines: 1 })],
    { width, element, align: "center", justify: "start", height: phone || kind === "compact" ? undefined : 72 },
  );
};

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
  word: "1",
  label: words.gifts.one,
};

const newsOfTheDay = (giftWaits: boolean, quest: QuestView | null): BadgeOptions | undefined => {
  if (giftWaits) return GIFT_ON_THE_SUN;
  return quest?.waits ? { word: "1", label: quest.label } : undefined;
};

export const dayPlate = (look: HudLook, { clock, giftWaits, open, press }: DayView, quest: QuestView | null): UiBox => {
  const left = timeLeftShort(clock);
  const style = look.type.labelStrong;
  const day = words.dayName(clock.day);
  return kitOf(look).stoneBar(
    [
      {
        key: "day",
        width: DAY_WIDTH,
        chosen: open,
        badge: newsOfTheDay(giftWaits, quest),
        inside: column(
          [
            row([art("sun", 16), text(day, style, look.tone.ink, { lines: 1 })], { align: "center", gap: 4 }),
            left && text(left, look.type.label, toneColor(look, clock.tone), { lines: 1 }),
          ],
          { align: "center", gap: 2 },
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
