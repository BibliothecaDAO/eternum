import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { row, stack, text, type UiBox, type UiColor, type UiNode, type UiTextStyle } from "@/three/ui/ui-node";
import { HUD_HUNG_MARK } from "@/three/utils/labels/hud-clearance";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatShort, sharedWords } from "@bibliothecadao/types";

import { type DayClock, dayElapsedShare } from "../hud/day-clock";
import { art, HUD_PART, shownMark, storeColor, toneColor, withAttributes } from "./frame-marks";
import { FRAME_BAR_MARK } from "./frame-room";
import { withLanding } from "./landings";
import type { StoreFigure } from "./store-figures";

const BAR_HEIGHT = 44;
const BAR_SHADE = { height: 64, power: 0.86, beyond: 24 } as const;
const SMALLEST_PHONE = 370;
const SMALL_PHONE = 440;
const MENU_DISC = 36;

export interface DayView {
  clock: DayClock;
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

interface FragmentsView {
  held: number | null;
  open: boolean;
  press: () => void;
}

interface MenuButtonView {
  open: boolean;
  dot?: string;
  press: () => void;
}

const barSizes = (width: number) =>
  width <= SMALLEST_PHONE
    ? { icon: 15, pad: 2, side: 8, gap: 4, label: true }
    : width <= SMALL_PHONE
      ? { icon: 18, pad: 2, side: 10, gap: 4, label: false }
      : { icon: 20, pad: 8, side: 14, gap: 8, label: false };

type BarSizes = ReturnType<typeof barSizes>;

interface BarSides {
  left: readonly UiNode[];
  middle: readonly UiNode[];
  right: readonly UiNode[];
}

export const barAcross = (look: HudLook, { left, middle, right }: BarSides, width: number): UiBox => {
  const { gap, side } = barSizes(width);
  return stack(
    [
      {
        ...kitOf(look).shade(width + BAR_SHADE.beyond * 2, BAR_SHADE.height, "top", BAR_SHADE.power),
        offset: [-BAR_SHADE.beyond, 0],
      },
      row([...left, row(middle, { grow: 1, gap, justify: "center", align: "center" }), ...right], {
        width,
        height: BAR_HEIGHT,
        align: "center",
        gap,
        pad: [0, side, 0, side],
      }),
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
    face: realmOpen ? "quiet" : "bare",
    chosen: realmOpen,
    press,
    label: press ? (realmName ?? undefined) : words.realmCard.stores,
    attributes: press ? { "aria-expanded": String(realmOpen), "data-frame-realm": "" } : { role: "group" },
    body: [
      row([sealed && art("final-seal", 20), ...stores.map((store) => stockChip(look, store, style, sizes))], {
        height: 28,
        align: "center",
      }),
    ],
  });
};

const stockChip = (look: HudLook, store: StoreFigure, style: UiTextStyle, sizes: BarSizes): UiBox =>
  withLanding(
    look,
    row([art(store.icon, sizes.icon), text(store.value, style, storeColor(look, store.tone))], {
      gap: 4,
      height: 28,
      align: "center",
      pad: [0, sizes.pad, 0, sizes.pad],
      element: {
        tag: "span",
        label: store.line,
        tip: store.line,
        attributes: { role: "img", "data-store": store.kind, "data-fly-target": store.flyTarget },
      },
    }),
    store.landing,
  );

export const fragmentsChip = (look: HudLook, { held, open, press }: FragmentsView, width: number): UiBox => {
  const { tone, type } = look;
  const sizes = barSizes(width);
  const line = held === null ? sharedWords.fragments.other : words.shop.fragments(held);
  return kitOf(look).panel({
    face: "bare",
    pad: [0, sizes.gap, 0, 4],
    label: line,
    tip: line,
    press,
    attributes: { ...HUD_PART, "aria-expanded": String(open), "data-store": "fragments" },
    body: [
      row(
        [
          art("fragment", sizes.icon),
          text(held === null ? sharedWords.unknown : formatShort(held), type.strong, tone.ink),
          shownMark(look, { size: 24, iconUrl: iconUrl("plus"), label: line, ground: "add", expanded: open }),
        ],
        { gap: 8, height: 36, align: "center" },
      ),
    ],
  });
};

export const menuButton = (look: HudLook, { open, dot, press }: MenuButtonView): UiBox => {
  const { badge, mark } = kitOf(look);
  const disc = mark({ size: MENU_DISC, iconUrl: iconUrl("menu"), label: words.menu, press, expanded: open });
  const attributes = { ...HUD_PART, "data-hud-menu": "", ...(open && { "aria-current": "page" }) };
  return stack([
    withAttributes(disc, attributes),
    dot && { ...badge({ label: dot }), offset: [MENU_DISC - 10, -2] as const },
  ]);
};

const dayTip = (clock: DayClock): string =>
  [
    words.dayEnds(clock.endsAt),
    words.dayLeftCompact(clock.secondsLeft) ? words.dayLeft(clock.secondsLeft) : undefined,
    clock.tomorrowSeconds === undefined ? undefined : words.tomorrowLasts(clock.tomorrowSeconds),
  ]
    .flatMap((phrase) => (phrase ? [words.phraseText(phrase)] : []))
    .join(" · ");

export const dayMedallion = (look: HudLook, { clock, open, press }: DayView): UiBox => {
  const color = toneColor(look, clock.tone);
  const left = words.dayLeftCompact(clock.secondsLeft);
  return kitOf(look).mark({
    iconUrl: iconUrl("sun"),
    label: words.todayWord,
    tip: dayTip(clock),
    ring: { share: dayElapsedShare(clock) ?? 0, tint: color },
    tint: color,
    badge: left ? { word: left, face: "outlined", tint: color } : undefined,
    size: 32,
    expanded: open,
    press,
  });
};

export const dayPill = (look: HudLook, { clock, open, press }: DayView, ring: boolean): UiBox => {
  const share = dayElapsedShare(clock);
  const { tone, type } = look;
  const left = words.dayLeftCompact(clock.secondsLeft);
  const day = clock.day ?? sharedWords.unknown;
  const mark = clock.tone === "ember" ? tone.bad : tone.gold;
  const spoken = `${words.day} ${day}`;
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
    end:
      left === ""
        ? undefined
        : text(left, type.strong, mark, {
            element: {
              tag: "span",
              label: `${spoken} · ${words.phraseText(words.dayLeft(clock.secondsLeft))}`,
              attributes: { role: "timer", "data-tone": clock.tone },
            },
          }),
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
  name?: string;
  objective?: string;
  press: () => void;
}

const questAttributes = (view: QuestView): Record<string, string> => ({
  ...HUD_PART,
  "aria-haspopup": "dialog",
  "data-daily-quest-chip": "",
  "data-standing": view.standing,
  ...(view.waits && { "data-waits": "" }),
});

export const questOrb = (look: HudLook, view: QuestView): UiBox => {
  const { icon, open, color, running, ringShare, badge } = view;
  const settled = badge?.icon !== undefined && badge.value === undefined;
  const disc = kitOf(look).mark({
    iconUrl: iconUrl(icon),
    label: view.label,
    ring: { share: ringShare ?? 0, tint: running ? "gold" : color },
    tint: running ? "gold" : color,
    badge: badge
      ? {
          word: badge.value,
          iconUrl: badge.icon && iconUrl(badge.icon),
          tint: color,
          face: settled ? "filled" : "outlined",
        }
      : undefined,
    size: 46,
    expanded: open,
    press: view.press,
  });
  return withAttributes(disc, questAttributes(view));
};

export const questPill = (look: HudLook, view: QuestView, detail: "all" | "name" | "none"): UiBox => {
  const { tone, type } = look;
  const { color, running, badge, name, objective, barShare } = view;
  const ink = running ? tone.ink : color;
  return kitOf(look).chip("", {
    pill: true,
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
        detail !== "none" && name && text(name, type.strong, ink),
        detail === "all" && objective && text(objective, type.label, tone.muted),
        badge && questCount(look, badge, running, color),
      ],
      { gap: 8, align: "center" },
    ),
    bar: barShare === undefined ? undefined : { value: barShare, max: 1, tint: running ? "accent" : color },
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
