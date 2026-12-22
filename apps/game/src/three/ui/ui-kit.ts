import { APP_SHEET } from "@/tokens";

import { badgeOf } from "./parts/badge";
import { chipOf } from "./parts/chip";
import { figureOf } from "./parts/figure";
import { listOf } from "./parts/list";
import { markOf } from "./parts/mark";
import { fieldsOf } from "./ui-field";
import { artOf } from "./parts/art";
import { barOf } from "./parts/bar";
import { hexagon } from "./parts/hexagon";
import { mapLabelOf } from "./parts/map-label";
import { mapMarkOf } from "./parts/map-mark";
import { switchOf } from "./parts/switch";
import { priceOf } from "./parts/price";
import { noticeOf } from "./parts/notice";
import { nameOf } from "./parts/name";
import { tabsOf } from "./parts/tabs";
import { menuOf } from "./parts/menu";
import { bulletsOf } from "./parts/bullets";
import { paragraphOf } from "./parts/paragraph";
import { plateOf } from "./parts/plate";
import { risingOf } from "./parts/rising";
import { cardsOf } from "./parts/card";
import { pagesOf } from "./parts/page";
import { posterOf } from "./parts/poster";
import { APP_LOOK, tintOf, type UiButtonKind, type UiLook, type UiTint } from "./ui-look";
import { portraitOf } from "./parts/portrait";
import {
  column,
  fainter,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiChildren,
  type UiColor,
  type UiElement,
  type UiNode,
  type UiText,
  type UiTextStyle,
  withAlpha,
} from "./ui-node";
import type { UiViewStyle } from "./ui-view";
import { windowsOf } from "./ui-window";

const PAINTED_HEAD_HEIGHT = 104;
const LARGE_CONTROL = parseFloat(APP_SHEET["control-lg"]);
const HUD_PART_MARK = { "data-hud-part": "" };

type UiButtonSize = "small" | "regular" | "large" | "largeOnPhone";

interface UiButtonOptions {
  size?: UiButtonSize;
  kind?: UiButtonKind;
  iconUrl?: string;
  end?: UiNode;
  busy?: string;
  disabled?: boolean;
  href?: string;
  grow?: number;
}

const DISABLED_STRENGTH = 0.45;

const spinner = (ink: UiColor, size: number): UiNode => ({
  kind: "ring",
  width: size,
  height: size,
  thickness: 2.5,
  share: 0.3,
  color: ink,
  track: withAlpha(ink, 0.25),
});

export const icon = (url: string, size: number, opacity = 1): UiNode => image(url, size, { opacity });

export const kitOf = (look: UiLook) => {
  const { type: TYPE, tone: TONE, radius: RADIUS } = look;
  const sizes: Readonly<
    Record<UiButtonSize, { height: number; sidePad: number; iconSize: number; letters?: Partial<UiTextStyle> }>
  > = {
    small: { height: look.control - 8, sidePad: 8, iconSize: 16, letters: TYPE.label },
    regular: { height: look.control, sidePad: 16, iconSize: look.button.iconSize },
    large: {
      height: LARGE_CONTROL,
      sidePad: 32,
      iconSize: look.button.iconSize,
      letters: { size: TYPE.heading.size },
    },
    largeOnPhone: { height: LARGE_CONTROL, sidePad: 16, iconSize: look.button.iconSize },
  };
  const viewStyle: UiViewStyle = {
    focus: withAlpha(TONE.accent, 0.8),
    scrollbar: withAlpha(TONE.muted, 0.45),
    tip: (words) =>
      column([text(words, TYPE.body, TONE.ink, { align: "center" })], {
        pad: [6, 12, 6, 12],
        paint: { ...look.panel.face, border: TONE.lineStrong, radius: RADIUS.control },
        element: { tag: "span", attributes: { role: "tooltip" } },
      }),
  };

  const read = (value: string, options: Partial<UiText> = {}): UiText => text(value, TYPE.body, TONE.muted, options);

  const panel = ({
    title,
    iconUrl,
    cue,
    paintingUrl,
    body,
    flush = false,
    attributes,
  }: {
    title?: string;
    iconUrl?: string;
    cue?: UiNode;
    paintingUrl?: string;
    body: UiChildren;
    flush?: boolean;
    attributes?: UiElement["attributes"];
  }): UiBox =>
    column(
      [
        title !== undefined && panelHead(title, { iconUrl, cue, paintingUrl }),
        title !== undefined && rule(),
        column(body, { pad: flush ? [4, 0, 4, 0] : look.panel.bodyPad }),
      ],
      {
        paint: look.panel.face,
        element: { tag: "section", label: title, attributes: { ...HUD_PART_MARK, ...attributes } },
      },
    );

  const panelHead = (
    title: string,
    { iconUrl, cue, paintingUrl }: { iconUrl?: string; cue?: UiNode; paintingUrl?: string },
  ): UiBox => {
    const name = row(
      [
        iconUrl && icon(iconUrl, look.panel.iconSize),
        text(title, TYPE.heading, TONE.ink, { element: { tag: "h2" }, lines: 2, shrink: true }),
      ],
      { gap: 10, align: "center", shrink: true },
    );
    const head = row([name, cue], {
      grow: 1,
      gap: 10,
      pad: look.panel.titlePad,
      align: "center",
      justify: "between",
    });
    if (paintingUrl === undefined) return head;
    return stack(
      [
        image(paintingUrl, 0, {
          grow: 1,
          height: PAINTED_HEAD_HEIGHT,
          fill: true,
          focus: [0.5, 0.35],
          radius: RADIUS.panel,
        }),
        column([], {
          grow: 1,
          height: Math.round(PAINTED_HEAD_HEIGHT * 0.9),
          paint: { fill: withAlpha(TONE.surface, 0), fillTo: TONE.surface },
        }),
        head,
      ],
      { pad: [1, 1, 0, 1], align: "end" },
    );
  };

  const rule = ({ width, height, tint = "divider" }: { width?: number; height?: number; tint?: UiTint } = {}): UiBox =>
    column([], {
      width: width ?? (height === undefined ? undefined : 1),
      height: height ?? (width === undefined ? 1 : undefined),
      paint: { fill: tintOf(look, tint) },
    });

  const button = (label: string, press: () => unknown, options: UiButtonOptions = {}): UiBox => {
    const { kind = "secondary", size = "regular", iconUrl, end, busy, disabled = false, href, ...placement } = options;
    const { type, ink, paint, hover } = look.button.faces[kind];
    const { height, sidePad, iconSize, letters } = sizes[size];
    const refused = disabled && busy === undefined;
    const pressable = !refused && busy === undefined;
    const strength = refused ? DISABLED_STRENGTH : 1;
    return row(
      [
        busy !== undefined && spinner(ink, iconSize),
        busy === undefined && iconUrl && icon(iconUrl, iconSize, strength),
        text(busy ?? label, { ...type, ...letters }, fainter(ink, strength), { shrink: true, lines: 1 }),
        busy === undefined && end,
      ],
      {
        ...placement,
        sent: pressable ? button(label, press, { ...options, busy: label }) : undefined,
        gap: 8,
        height,
        pad: [0, sidePad, 0, sidePad],
        leastSidePad: 8,
        align: "center",
        justify: "center",
        paint: { ...paint, fill: fainter(paint.fill, strength), border: fainter(paint.border, strength) },
        hover: pressable ? hover : undefined,
        element: {
          tag: href !== undefined && pressable ? "a" : "button",
          href: pressable ? href : undefined,
          press: pressable ? press : undefined,
          voice: "click",
          attributes: { ...(!pressable && { disabled: "" }), ...(busy !== undefined && { "aria-busy": "true" }) },
        },
      },
    );
  };

  const textLink = (label: string, href: string, follow: (path: string) => void): UiBox =>
    row([text(label, TYPE.label, TONE.muted)], {
      height: look.control,
      pad: [0, 8, 0, 8],
      align: "center",
      hover: { fill: look.hover, radius: RADIUS.control },
      paint: { fill: withAlpha(look.hover, 0), radius: RADIUS.control },
      element: { tag: "a", href, press: () => follow(href) },
    });

  const iconButton = (
    label: string,
    iconUrl: string,
    press: () => void,
    {
      lit = false,
      size = "regular",
      kind = "secondary",
    }: { lit?: boolean; size?: "small" | "regular"; kind?: "secondary" | "quiet" } = {},
  ): UiBox =>
    row([icon(iconUrl, size === "small" ? sizes.small.iconSize : 24)], {
      width: sizes[size].height,
      height: sizes[size].height,
      align: "center",
      justify: "center",
      paint: { ...look.button.faces[kind].paint, ...(lit && { border: TONE.gold, borderWidth: 1 }) },
      hover: look.button.faces[kind].hover,
      element: { tag: "button", label, press },
    });

  const portrait = portraitOf(look);

  const emptyState = (iconUrl: string, line: string, action?: UiNode): UiBox =>
    column([icon(iconUrl, 56), read(line), action], { gap: 16, align: "center", pad: [24, 24, 24, 24] });

  const failure = (line: string, retryLabel: string, retry: () => void): UiBox =>
    column(
      [
        text(line, TYPE.body, TONE.bad, { element: { tag: "p", attributes: { role: "alert" } } }),
        button(retryLabel, retry),
      ],
      {
        gap: 16,
        align: "start",
        pad: [20, 20, 20, 20],
      },
    );

  const loadingRows = (label: string, rows = 3): UiBox =>
    column(
      Array.from({ length: rows }, () =>
        column([], { height: 40, paint: { fill: withAlpha(TONE.raised, 0.8), radius: 8 } }),
      ),
      { gap: 12, pad: [16, 16, 16, 16], element: { tag: "div", label, attributes: { role: "status" } } },
    );

  const tip = ({
    title,
    aside,
    rule: line,
    timing,
    timingTone = TONE.gold,
  }: {
    title: string;
    aside?: string;
    rule?: string | null;
    timing?: string | null;
    timingTone?: UiColor;
  }): UiBox =>
    column(
      [
        row([text(title, TYPE.labelStrong, TONE.ink), aside && text(aside, TYPE.label, TONE.gold)], {
          gap: 8,
          wrap: true,
        }),
        line && text(line, TYPE.label, TONE.muted),
        timing && text(timing, TYPE.labelStrong, timingTone),
      ],
      {
        gap: 2,
        pad: [8, 10, 8, 10],
        paint: {
          fill: TONE.surface,
          border: withAlpha(TONE.gold, 0.55),
          borderWidth: 1,
          radius: RADIUS.control,
          shadow: 16,
        },
        element: { tag: "span", attributes: { role: "tooltip" } },
      },
    );

  return {
    viewStyle,
    read,
    panel,
    rule,
    chip: chipOf(look),
    badge: badgeOf(look),
    mark: markOf(look),
    button,
    textLink,
    iconButton,
    tabs: tabsOf(look),
    ...listOf(look),
    portrait,
    figure: figureOf(look),
    name: nameOf(look, portrait),
    emptyState,
    failure,
    loadingRows,
    tip,
    bar: barOf(look),
    art: artOf(look),
    hexagon,
    mapMark: mapMarkOf(look),
    mapLabel: mapLabelOf(look),
    switch: switchOf(look),
    price: priceOf(look),
    notice: noticeOf(look),
    ...pagesOf(look),
    ...posterOf(look, portrait),
    ...cardsOf(look),
    plate: plateOf(look),
    rising: risingOf(look),
    paragraph: paragraphOf(look),
    bullets: bulletsOf(look),
    menu: menuOf(look),
    ...fieldsOf(look),
    ...windowsOf(look),
  };
};

export const { type: TYPE, tone: TONE, radius: RADIUS } = APP_LOOK;
export const {
  viewStyle: VIEW_STYLE,
  read,
  panel,
  rule,
  chip,
  badge,
  page,
  doorPage,
  card,
  cardGrid,
  mark,
  button,
  textLink,
  iconButton,
  tabs,
  list,
  listRow,
  portrait,
  figure,
  name,
  emptyState,
  failure,
  loadingRows,
  tip,
  posterAt,
  posterSheet,
  litIcon,
  storyTicks,
  bullets,
} = kitOf(APP_LOOK);
