import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { row, stack, text, type UiBox, type UiColor, type UiNode, type UiTextStyle } from "@/three/ui/ui-node";
import { HUD_HUNG_MARK } from "@/three/utils/labels/hud-clearance";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatShort, sharedWords } from "@bibliothecadao/types";

import { type DayClock, dayElapsedShare } from "../hud/day-clock";
import { art, HUD_PART, part, shownMark, storeColor, toneColor } from "./frame-marks";
import { FRAME_BAR_MARK } from "./frame-room";
import { withLanding } from "./landings";
import type { StoreFigure } from "./store-figures";

const BAR_HEIGHT = 50;
const SMALLEST_PHONE = 370;
const SMALL_PHONE = 440;
const MENU_DISC = 36;

export interface DayView {
  clock: DayClock;
  open: boolean;
  press: () => void;
}

interface PhoneBarView {
  realmName: string | null;
  sealed: boolean;
  realmOpen: boolean;
  openRealm?: () => void;
  stores: readonly StoreFigure[];
  fragments?: { held: number | null; open: boolean; press: () => void };
  day: UiNode;
  menu: { open: boolean; dot?: string; press: () => void };
}

const barSizes = (width: number) =>
  width <= SMALLEST_PHONE
    ? { icon: 15, plus: 24, pad: 2, side: 8, gap: 4, label: true }
    : width <= SMALL_PHONE
      ? { icon: 18, plus: 26, pad: 2, side: 10, gap: 4, label: false }
      : { icon: 20, plus: 26, pad: 8, side: 14, gap: 8, label: false };

type BarSizes = ReturnType<typeof barSizes>;

export const phoneBar = (look: HudLook, view: PhoneBarView, width: number): UiBox => {
  const sizes = barSizes(width);
  return kitOf(look).plate(
    row(
      [
        stockChips(look, view, sizes),
        row([], { grow: 1 }),
        view.fragments && fragmentsChip(look, view.fragments, sizes),
        view.day,
        menuButton(look, view.menu),
      ],
      {
        height: BAR_HEIGHT,
        align: "center",
        gap: sizes.gap,
        pad: [0, sizes.side, 0, sizes.side],
        element: { tag: "div", attributes: FRAME_BAR_MARK },
      },
    ),
    { face: "strip" },
  );
};

const stockChips = (look: HudLook, view: PhoneBarView, sizes: BarSizes): UiBox => {
  const { realmName, sealed, realmOpen, openRealm, stores } = view;
  const press = realmName === null ? undefined : openRealm;
  const style = sizes.label ? look.type.labelStrong : look.type.strong;
  return kitOf(look).plate(
    row([sealed && art("final-seal", 20), ...stores.map((store) => stockChip(look, store, style, sizes))], {
      height: 28,
      align: "center",
      element: press
        ? {
            tag: "button",
            label: realmName ?? undefined,
            press,
            attributes: { "aria-expanded": String(realmOpen), "data-frame-realm": "" },
          }
        : { tag: "div", label: words.realmCard.stores, attributes: { role: "group" } },
    }),
    { face: realmOpen ? "quiet" : "bare", chosen: realmOpen },
  );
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

const fragmentsChip = (
  look: HudLook,
  { held, open, press }: NonNullable<PhoneBarView["fragments"]>,
  sizes: BarSizes,
): UiBox => {
  const { tone, type } = look;
  const line = held === null ? sharedWords.fragments.other : words.shop.fragments(held);
  return row(
    [
      art("fragment", sizes.icon),
      text(held === null ? sharedWords.unknown : formatShort(held), type.strong, tone.ink),
      kitOf(look).plate(
        stack([art("plus", 16)], {
          width: sizes.plus,
          height: sizes.plus,
          align: "center",
          justify: "center",
          silent: true,
        }),
        { face: "add", chosen: open },
      ),
    ],
    {
      gap: sizes.gap,
      height: 36,
      align: "center",
      pad: [0, sizes.gap, 0, 4],
      element: part({
        tag: "button",
        label: line,
        press,
        tip: line,
        attributes: { "aria-expanded": String(open), "data-store": "fragments" },
      }),
    },
  );
};

const menuButton = (look: HudLook, { open, dot, press }: PhoneBarView["menu"]): UiBox => {
  const { badge, plate } = kitOf(look);
  return plate(
    stack(
      [
        row([art("menu", 20)], { width: MENU_DISC, height: MENU_DISC, align: "center", justify: "center" }),
        dot && { ...badge({ label: dot }), offset: [MENU_DISC - 10, -2] as const },
      ],
      {
        width: MENU_DISC,
        height: MENU_DISC,
        element: part({
          tag: "button",
          label: words.menu,
          press,
          attributes: { "aria-expanded": String(open), "data-hud-menu": "", ...(open && { "aria-current": "page" }) },
        }),
      },
    ),
    { face: "round", chosen: open },
  );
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
  tip?: string;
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
  const box = kitOf(look).mark({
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
  });
  return {
    ...box,
    element: {
      tag: "button",
      label: view.label,
      press: view.press,
      tip: view.tip,
      attributes: { "aria-expanded": String(view.open), ...questAttributes(view) },
    },
  };
};

export const questPill = (look: HudLook, view: QuestView, detail: "all" | "name" | "none"): UiBox => {
  const { tone, type } = look;
  const { color, running, badge, name, objective, barShare } = view;
  const ink = running ? tone.ink : color;
  return kitOf(look).chip("", {
    pill: true,
    label: view.label,
    tip: view.tip,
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
