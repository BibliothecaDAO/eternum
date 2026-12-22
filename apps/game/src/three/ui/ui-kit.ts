import { APP_SHEET } from "@/tokens";

import { badgeOf } from "./parts/badge";
import { chipOf } from "./parts/chip";
import { figureOf } from "./parts/figure";
import { listOf } from "./parts/list";
import { medallionOf } from "./parts/medallion";
import { signpostOf } from "./parts/signpost";
import { markOf } from "./parts/mark";
import { fieldsOf } from "./ui-field";
import { artOf } from "./parts/art";
import { barOf } from "./parts/bar";
import { hexagon } from "./parts/hexagon";
import { mapLabelOf } from "./parts/map-label";
import { mapMarkOf } from "./parts/map-mark";
import { switchOf } from "./parts/switch";
import { overSceneOf } from "./parts/over-scene";
import { priceOf } from "./parts/price";
import { noticeOf } from "./parts/notice";
import { nameOf } from "./parts/name";
import { tabsOf } from "./parts/tabs";
import { menuOf } from "./parts/menu";
import { bulletsOf } from "./parts/bullets";
import { paragraphOf } from "./parts/paragraph";
import { plateOf } from "./parts/plate";
import { floatingOf } from "./parts/floating";
import { risingOf } from "./parts/rising";
import { cardsOf } from "./parts/card";
import { pagesOf } from "./parts/page";
import { posterOf } from "./parts/poster";
import { APP_LOOK, tintOf, type UiButtonKind, type UiLook, type UiTint } from "./ui-look";
import { portraitOf } from "./parts/portrait";
import {
  column,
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

const FRAME = 6;
const PAINTED_HEAD_HEIGHT = 104;
const LARGE_CONTROL = parseFloat(APP_SHEET["control-lg"]);
const HUD_PART_MARK = { "data-hud-part": "" };

type UiButtonSize = "small" | "regular" | "large" | "largeOnPhone";

interface UiButtonOptions {
  size?: UiButtonSize;
  kind?: UiButtonKind;
  iconUrl?: string;
  picture?: { url: string; size: number };
  tint?: UiTint;
  end?: UiNode;
  busy?: string;
  disabled?: boolean;
  href?: string;
  grow?: number;
}

const DISABLED_STRENGTH = 0.45;
const PICTURE_ROOM = 8;
const PICTURE_SIDE = 10;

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
    focus: look.focus,
    scrollbar: withAlpha(TONE.muted, 0.45),
    tip: (words) =>
      column([text(words, TYPE.body, TONE.ink, { align: "center" })], {
        pad: [9, 14, 9, 14],
        paint: look.surface.card.rest,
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
        column(body, {
          pad: flush ? [4, FRAME, FRAME, FRAME] : [title === undefined ? bottom : top, right, bottom, left],
        }),
      ],
      {
        paint: look.surface.card.rest,
        element: { tag: "section", label: title, attributes: { ...HUD_PART_MARK, ...attributes } },
      },
    );

  const [top, right, bottom, left] = look.panel.bodyPad;

  const panelHead = (
    title: string,
    { iconUrl, cue, paintingUrl }: { iconUrl?: string; cue?: UiNode; paintingUrl?: string },
  ): UiBox => {
    const name = row(
      [
        iconUrl && icon(iconUrl, look.panel.iconSize),
        text(title, TYPE.heading, TONE.gold, { element: { tag: "h2" }, lines: 2, shrink: true }),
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
      { pad: [FRAME, FRAME, 0, FRAME], align: "end" },
    );
  };

  const rule = ({
    width,
    height,
    tint = "divider",
    word,
  }: { width?: number; height?: number; tint?: UiTint; word?: string } = {}): UiBox => {
    if (word !== undefined) {
      const side = (): UiBox => column([rule({ tint })], { grow: 1 });
      return row([side(), text(word, TYPE.label, TONE.muted), side()], { gap: 12, align: "center", width });
    }
    return column([], {
      width: width ?? (height === undefined ? undefined : 1),
      height: height ?? (width === undefined ? 1 : undefined),
      paint: { fill: tintOf(look, tint) },
    });
  };

  const button = (label: string, press: () => unknown, options: UiButtonOptions = {}): UiBox => {
    const { kind = "secondary", size = "regular", iconUrl, picture, tint = "ink", end } = options;
    const { busy, disabled = false, href, grow } = options;
    const type = look.button.type[kind];
    const face = look.surface[kind];
    const { height, sidePad: usual, iconSize, letters } = sizes[size];
    const sidePad = picture ? PICTURE_SIDE : usual;
    const refused = disabled && busy === undefined;
    const pressable = !refused && busy === undefined;
    const strength = refused ? DISABLED_STRENGTH : 1;
    return row(
      [
        busy !== undefined && spinner(TONE.ink, iconSize),
        busy === undefined && iconUrl && icon(iconUrl, iconSize, strength),
        busy === undefined && picture && image(picture.url, picture.size, { opacity: strength }),
        text(busy ?? label, { ...type, ...letters }, tintOf(look, tint), { shrink: true, lines: 1 }),
        busy === undefined && end,
      ],
      {
        grow,
        sent: pressable ? button(label, press, { ...options, busy: label }) : undefined,
        gap: 8,
        height: picture ? picture.size + PICTURE_ROOM : height,
        pad: [0, sidePad, 0, sidePad],
        leastSidePad: 8,
        align: "center",
        justify: "center",
        paint: refused ? face.off : face.rest,
        hover: pressable ? face.hover : undefined,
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

  const washed = (lit: boolean): Pick<UiBox, "paint" | "hover"> => ({
    paint: { fill: withAlpha(look.hover, lit ? look.hover[3] : 0), radius: Infinity },
    hover: { fill: look.hover },
  });

  const iconButton = (
    label: string,
    iconUrl: string,
    press: () => void,
    {
      lit = false,
      size = "regular",
      kind = "secondary",
    }: { lit?: boolean; size?: "small" | "regular"; kind?: "primary" | "secondary" | "quiet" } = {},
  ): UiBox => {
    const disc = look.disc[kind === "primary" ? "add" : "button"];
    return row([icon(iconUrl, size === "small" ? sizes.small.iconSize : 24)], {
      width: sizes[size].height,
      height: sizes[size].height,
      align: "center",
      justify: "center",
      ...(kind === "quiet" ? washed(lit) : { paint: lit ? disc.chosen : disc.rest }),
      ...(kind !== "quiet" && !lit && { hover: disc.hover }),
      element: { tag: "button", label, press },
    });
  };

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
      Array.from({ length: rows }, () => column([], { height: 40, paint: look.surface.well.rest })),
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
        pad: [14, 20, 14, 20],
        paint: look.surface.card.rest,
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
    medallion: medallionOf(look),
    signpost: signpostOf(look),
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
    ...overSceneOf(look),
    notice: noticeOf(look),
    ...pagesOf(look),
    ...posterOf(look, portrait),
    ...cardsOf(look),
    plate: plateOf(look),
    rising: risingOf(look),
    floating: floatingOf(look),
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
  bar,
  page,
  doorPage,
  card,
  cardGrid,
  mark,
  medallion,
  signpost,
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
  notice,
  plate,
  price,
  tip,
  posterAt,
  posterSheet,
  litIcon,
  frame,
  switch: switchNode,
  typingField,
  codeBoxes,
  menu,
  paragraph,
  storyTicks,
  bullets,
  bigButton,
  shade,
  outlined,
  placeTitle,
  bigTitle,
} = kitOf(APP_LOOK);
