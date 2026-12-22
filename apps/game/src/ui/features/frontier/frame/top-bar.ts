import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiTint } from "@/three/ui/ui-look";
import { column, row, stack, text, type UiBox, type UiColor, type UiNode, type UiTextStyle } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatShort, sharedWords } from "@bibliothecadao/types";

import type { DayClock } from "../hud/day-clock";
import { art, caps, part, shownMark, storeColor, toneColor } from "./frame-marks";
import { FRAME_BAR_MARK } from "./frame-room";
import { withLanding } from "./landings";
import type { StoreFigure } from "./store-figures";

const BAR_HEIGHT = 48;
const SMALL_PHONE = 440;
const PILL_HEIGHT = 40;

export interface DayView {
  clock: DayClock;
  tip: string;
  share: number | undefined;
  open: boolean;
  press: () => void;
}

export interface PhoneBarView {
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
  width <= SMALL_PHONE
    ? { icon: 15, fragment: 16, plus: 20, pad: 2, lead: 4, chips: 0, gap: 4, day: 6, label: true }
    : { icon: 18, fragment: 20, plus: 22, pad: 6, lead: 6, chips: 4, gap: 4, day: 10, label: false };

type BarSizes = ReturnType<typeof barSizes>;

export const phoneBar = (look: HudLook, view: PhoneBarView, width: number): UiBox => {
  const sizes = barSizes(width);
  return kitOf(look).plate(
    row(
      [
        stockChips(look, view, sizes),
        row([], { grow: 1 }),
        view.fragments && fragmentsChip(look, view.fragments, sizes),
        row([view.day], { height: BAR_HEIGHT, align: "center", pad: [0, sizes.day, 0, sizes.day === 6 ? 6 : 8] }),
        menuButton(look, view.menu),
      ],
      {
        height: BAR_HEIGHT,
        align: "center",
        pad: [0, 0, 0, sizes.lead],
        element: { tag: "div", attributes: FRAME_BAR_MARK },
      },
    ),
  );
};

const stockChips = (look: HudLook, view: PhoneBarView, sizes: BarSizes): UiBox => {
  const { realmName, sealed, realmOpen, openRealm, stores } = view;
  const press = realmName === null ? undefined : openRealm;
  const style = sizes.label ? look.type.labelStrong : look.type.strong;
  return kitOf(look).plate(
    row(
      [
        sealed && art("final-seal", 20),
        ...stores.flatMap((store, index) => [
          (index > 0 || sealed) && kitOf(look).rule({ height: 20 }),
          stockChip(look, store, style, sizes),
        ]),
      ],
      {
        height: 28,
        align: "center",
        pad: [0, sizes.chips, 0, sizes.chips],
        element: press
          ? {
              tag: "button",
              label: realmName ?? undefined,
              press,
              attributes: { "aria-expanded": String(realmOpen), "data-frame-realm": "" },
            }
          : { tag: "div", label: words.realmCard.stores, attributes: { role: "group" } },
      },
    ),
    { face: "plain", chosen: realmOpen, edge: realmOpen ? "gold" : undefined },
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
      art("fragment", sizes.fragment),
      text(held === null ? sharedWords.unknown : formatShort(held), type.strong, tone.ink),
      kitOf(look).plate(
        stack([text("+", type.title, tone.dark)], {
          width: sizes.plus,
          height: sizes.plus,
          align: "center",
          justify: "center",
          silent: true,
        }),
        { face: "gold", edge: open ? "gold" : undefined, edgeWidth: 2 },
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
  const { badge, plate, rule } = kitOf(look);
  return plate(
    stack(
      [
        rule({ height: BAR_HEIGHT, tint: open ? "gold" : undefined }),
        row([art("menu", 18)], { width: 44, height: BAR_HEIGHT, align: "center", justify: "center" }),
        dot && { ...badge({ label: dot }), offset: [28, 11] as const },
      ],
      {
        width: 44,
        height: BAR_HEIGHT,
        element: part({
          tag: "button",
          label: words.menu,
          press,
          attributes: { "aria-expanded": String(open), "data-hud-menu": "", ...(open && { "aria-current": "page" }) },
        }),
      },
    ),
    { face: "plain", corner: "panel", chosen: open },
  );
};

export const dayMedallion = (look: HudLook, { clock, tip, share, open, press }: DayView): UiBox => {
  const color = toneColor(look, clock.tone);
  const left = words.dayLeftCompact(clock.secondsLeft);
  return kitOf(look).mark({
    iconUrl: iconUrl("sun"),
    label: words.todayWord,
    tip,
    ring: { share: share ?? 0, tint: color },
    tint: color,
    badge: left ? { word: left, face: "outlined", tint: color } : undefined,
    size: 32,
    expanded: open,
    press,
  });
};

export const dayPill = (look: HudLook, { clock, tip, share, open, press }: DayView, ring: boolean): UiBox => {
  const { tone, type } = look;
  const left = words.dayLeftCompact(clock.secondsLeft);
  const day = clock.day ?? sharedWords.unknown;
  const mark = clock.tone === "ember" ? tone.bad : tone.gold;
  const spoken = left
    ? `${words.day} ${day} · ${words.phraseText(words.dayLeft(clock.secondsLeft))}`
    : `${words.day} ${day}`;
  const figures = row(
    [
      ring &&
        shownMark(look, {
          size: 24,
          iconUrl: iconUrl("sun"),
          label: words.todayWord,
          ring: { share: share ?? 0, tint: toneColor(look, clock.tone) },
        }),
      row([text(caps(words.day), type.caps, tone.ink), text(String(day), type.strong, tone.ink)], {
        gap: 4,
        align: "center",
      }),
      left && kitOf(look).rule({ height: 14 }),
      left && text(left, type.strong, mark),
    ],
    {
      height: PILL_HEIGHT,
      gap: 8,
      pad: [0, 12, 0, 6],
      align: "center",
      element: { tag: "span", label: spoken, attributes: { role: "timer", "data-tone": clock.tone } },
    },
  );
  return pill(look, figures, {
    share,
    tint: mark,
    element: part({
      tag: "button",
      label: words.todayWord,
      press,
      tip,
      attributes: { "aria-expanded": String(open), "data-hud-hung": "" },
    }),
  });
};

const pill = (
  look: HudLook,
  inside: UiBox,
  { share, tint, edge, element }: { share?: number; tint: UiTint; edge?: UiTint; element: UiBox["element"] },
): UiBox => {
  const { bar, plate } = kitOf(look);
  return plate(
    stack([inside, share !== undefined && bar({ value: share, max: 1, tint, height: 3, width: SHARE_WIDTH })], {
      height: PILL_HEIGHT,
      align: "end",
      element,
    }),
    { corner: "control", edge },
  );
};

const SHARE_WIDTH = 100;

export interface QuestView {
  icon: IconMeaning;
  label: string;
  tip?: string;
  open: boolean;
  standing: string;
  color: UiColor;
  running: boolean;
  waits: boolean;
  undrawn: boolean;
  ringShare: number | undefined;
  barShare: number | undefined;
  badge: { icon?: IconMeaning; value?: string } | null;
  name?: string;
  objective?: string;
  press: () => void;
}

const questElement = (look: HudLook, view: QuestView): UiBox["element"] =>
  part({
    tag: "button",
    label: view.label,
    press: view.press,
    tip: view.tip,
    attributes: {
      "aria-expanded": String(view.open),
      "aria-haspopup": "dialog",
      "data-daily-quest-chip": "",
      "data-standing": view.standing,
      ...(view.waits && { "data-waits": "" }),
      ...(view.undrawn && { "data-undrawn": "" }),
    },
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
  return { ...box, element: questElement(look, view) };
};

export const questPill = (look: HudLook, view: QuestView, detail: "all" | "name" | "none"): UiBox => {
  const { tone, type } = look;
  const { color, running, undrawn, badge, name, objective, barShare } = view;
  const ink = running ? tone.ink : color;
  const wordsOf = undrawn
    ? column(
        [
          text(caps(words.dayBanner.quest), type.tab, tone.muted),
          text(words.dayBanner.undrawnPill, type.strong, tone.ink),
        ],
        { align: "start" },
      )
    : row(
        [
          name && (view.standing.startsWith("bane") ? text(caps(name), type.caps, ink) : text(name, type.strong, ink)),
          detail === "all" && objective && text(objective, type.label, tone.muted),
        ],
        { gap: 8, align: "center" },
      );
  const inside = row(
    [
      shownMark(look, {
        size: 32,
        iconUrl: iconUrl(view.icon),
        label: view.label,
        ring: { share: view.ringShare ?? 0, tint: running ? "gold" : color },
        tint: view.open ? "gold" : running ? "lineStrong" : color,
      }),
      detail !== "none" && wordsOf,
      badge && !undrawn && questCount(look, badge, running, color),
    ],
    { height: PILL_HEIGHT, gap: 8, pad: [0, 12, 0, 4], align: "center" },
  );
  return pill(look, inside, {
    share: barShare,
    tint: running ? "accent" : color,
    edge: running ? undefined : color,
    element: questElement(look, view),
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
