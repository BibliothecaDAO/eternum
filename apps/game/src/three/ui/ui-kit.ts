import { APP_SHEET } from "@/tokens";

import { type BadgeOptions, badgeOf, cornerBadgeOf } from "./parts/badge";
import { chipOf } from "./parts/chip";
import { closeButton } from "./parts/close-button";
import { figureOf } from "./parts/figure";
import { listOf } from "./parts/list";
import { ruleOf } from "./parts/rule";
import { markOf } from "./parts/mark";
import { fieldsOf } from "./ui-field";
import { barOf } from "./parts/bar";
import { hexagon } from "./parts/hexagon";
import { mapLabelOf } from "./parts/map-label";
import { mapMarkOf } from "./parts/map-mark";
import { switchOf } from "./parts/switch";
import { overSceneOf } from "./parts/over-scene";
import { priceOf } from "./parts/price";
import { noticeOf } from "./parts/notice";
import { messageCardOf } from "./parts/message-card";
import { nameOf } from "./parts/name";
import { placeBarOf } from "./parts/place-bar";
import { shelf as slidingShelf } from "./parts/shelf";
import { spinner } from "./parts/spinner";
import { tabsOf } from "./parts/tabs";
import { menuOf } from "./parts/menu";
import { treeOf } from "./parts/tree";
import { chevronOf } from "./parts/chevron";
import { clearFrameOf } from "./parts/clear-frame";
import { speechOf } from "./parts/speech";
import { paneOf } from "./parts/pane";
import { paragraphOf } from "./parts/paragraph";
import { plateOf, type PlateOptions, roomIn } from "./parts/plate";
import { floatingOf } from "./parts/floating";
import { cardsOf } from "./parts/card";
import { confirmOf } from "./parts/confirm";
import { APP_LOOKS, FINGER_PRESS, tintOf, type UiButtonKind, type UiLook, type UiTint, underTitle } from "./ui-look";
import { portraitOf } from "./parts/portrait";
import { wordPlateOf } from "./parts/word-plate";
import {
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiChildren,
  type UiElement,
  type UiInsets,
  type UiNode,
  type UiPress,
  type UiText,
  type UiTextStyle,
  unseen,
  withAlpha,
} from "./ui-node";
import type { UiViewStyle } from "./ui-view";
import { insideFrame } from "./ui-faces";
import type { SkinName } from "./ui-skin";
import { windowsOf } from "./ui-window";
import { wornSkin } from "./worn-skin";

const TIP_LINES_WIDTH = 264;
const TIP_PAD: UiInsets = [8, 14, 8, 14];
const LARGE_CONTROL = parseFloat(APP_SHEET["control-lg"]);
const HUD_PART_MARK = { "data-hud-part": "" };

type UiButtonSize = "price" | "small" | "regular" | "large" | "largeOnPhone";

interface UiButtonOptions {
  size?: UiButtonSize;
  kind?: UiButtonKind;
  iconUrl?: string;
  picture?: { url: string; size: number };
  tint?: UiTint;
  end?: UiNode;
  endWords?: string;
  busy?: string;
  disabled?: boolean;
  href?: string;
  spoken?: string;
  focusWhen?: string;
  grow?: number;
}

interface UiPanelOptions {
  face?: undefined;
  title?: string;
  label?: string;
  chosen?: boolean;
  iconUrl?: string;
  cue?: UiNode;
  body: UiChildren;
  flush?: boolean;
  attributes?: UiElement["attributes"];
}

interface UiInnerPanelOptions
  extends
    Pick<UiBox, "key" | "width" | "height" | "maxHeight" | "grow" | "gap" | "pad" | "align" | "justify" | "scroll">,
    Pick<UiElement, "label" | "tip" | "press" | "href" | "layer" | "voice" | "attributes"> {
  face:
    | "panel"
    | "strip"
    | "well"
    | "quiet"
    | "button"
    | "block"
    | "cell"
    | "primary"
    | "own"
    | "foe"
    | "bare"
    | "lit"
    | "pane"
    | "fold";
  edge?: UiTint;
  edgeWidth?: PlateOptions["edgeWidth"];
  pointed?: boolean;
  chosen?: boolean;
  disabled?: boolean;
  section?: boolean;
  badge?: BadgeOptions;
  folds?: "up" | "down";
  body: UiChildren;
}

const DISABLED_STRENGTH = 0.45;
const FLUSH_PAD: UiInsets = [4, 0, 0, 0];
const PICTURE_ROOM = 8;
const UNDRAWN = { silent: true, view: () => null };
const PICTURE_SIDE = 10;
const BESIDE_LONG_POINTS = 24;
const WAITING_RING = 32;
const BARE_SIDE = 8;
const PRICE_LETTERS = { size: 17, line: 21 } as const;

export const icon = (url: string, size: number, opacity = 1): UiNode => image(url, size, { opacity });

export const kitOf = (look: UiLook) => {
  const { type: TYPE, tone: TONE } = look;
  const sizes: Readonly<
    Record<UiButtonSize, { height: number; sidePad: number; iconSize: number; letters?: Partial<UiTextStyle> }>
  > = {
    price: {
      height: look.control - 8,
      sidePad: 16,
      iconSize: 16,
      letters: { ...TYPE.label, ...PRICE_LETTERS },
    },
    small: { height: look.control - 8, sidePad: 16, iconSize: 16, letters: TYPE.label },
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
        pad: insideFrame(look.frame.card, TIP_PAD),
        paint: look.surface.card.rest,
        element: { tag: "span", attributes: { role: "tooltip" } },
      }),
  };

  const read = (value: string, options: Partial<UiText> = {}): UiText => text(value, TYPE.body, TONE.muted, options);

  const panel = (options: UiPanelOptions | UiInnerPanelOptions): UiBox =>
    options.face === undefined ? standingPanel(options) : innerPanel(options);

  const innerPanel = ({
    face,
    edge,
    edgeWidth,
    pointed,
    chosen,
    disabled = false,
    section = false,
    badge,
    body,
    label,
    tip,
    press,
    href,
    layer,
    voice,
    attributes,
    pad: room,
    folds,
    ...placement
  }: UiInnerPanelOptions): UiBox => {
    const pad = room && roomIn(look, face, room);
    const still = section ? "section" : "div";
    const tag = href !== undefined ? "a" : press || disabled ? "button" : still;
    const element: UiElement = {
      tag,
      label,
      tip,
      layer,
      voice,
      press: disabled ? undefined : press,
      href: disabled ? undefined : href,
      attributes: disabled ? { ...attributes, disabled: "" } : attributes,
    };
    const inside = folds ? [row([...body, chevronOf(look)(folds)], { gap: 8, align: "center" })] : body;
    const standing = plateOf(look)(column(inside, { ...placement, pad, element }), {
      face,
      edge,
      edgeWidth,
      pointed,
      chosen,
    });
    if (!badge) return standing;
    const { key, width, height, grow } = placement;
    return stack([standing, cornerBadgeOf(look)(badge, { right: "end" })], {
      key,
      width,
      height,
      grow,
      justify: "end",
    });
  };

  const standingPanel = ({
    title,
    label = title,
    chosen = false,
    iconUrl,
    cue,
    body,
    flush = false,
    attributes,
  }: UiPanelOptions): UiBox =>
    column(
      [
        title !== undefined && panelHead(title, { iconUrl, cue }),
        column(body, {
          pad: flush ? flushPad(title) : [title === undefined ? bottom : top, right, bottom, left],
        }),
      ],
      {
        paint: {
          ...look.surface.card[chosen ? "chosen" : "rest"],
        },
        element: { tag: "section", label, attributes: { ...HUD_PART_MARK, ...attributes } },
      },
    );

  const [top, right, bottom, left] = look.panel.bodyPad;

  const flushPad = (title: string | undefined): UiInsets =>
    title === undefined ? insideFrame(look.frame.card, FLUSH_PAD) : underTitle(look, "card", FLUSH_PAD);

  const panelHead = (title: string, { iconUrl, cue }: { iconUrl?: string; cue?: UiNode }): UiBox => {
    const name = row(
      [
        iconUrl && icon(iconUrl, look.panel.iconSize),
        text(title, TYPE.heading, TONE.ink, { element: { tag: "h2" }, lines: 2, shrink: true }),
      ],
      { gap: 10, align: "center", shrink: true },
    );
    return row([name, cue], {
      grow: 1,
      gap: 10,
      pad: look.panel.titlePad,
      align: "center",
      justify: "between",
    });
  };

  const rule = ruleOf(look);

  const button = (label: string, press: UiPress, options: UiButtonOptions = {}): UiBox => {
    const { kind = "secondary", size = "regular", iconUrl, picture, end, endWords } = options;
    const isBare = kind === "bare";
    const { tint = isBare ? "gold" : "ink" } = options;
    const { disabled = false, href, spoken, grow } = options;
    const waits = press === null && href === undefined && !disabled;
    const busy = options.busy ?? (waits ? label : undefined);
    const type = look.button.type[kind];
    const face = isBare ? look.bare : look.surface[kind === "secondary" && size === "small" ? "light" : kind];
    const { height, sidePad: usual, iconSize, letters } = sizes[size];
    const sidePad = picture ? PICTURE_SIDE : isBare ? BARE_SIDE : usual;
    const drawnHeight = picture ? picture.size + PICTURE_ROOM : height;
    const wordSide = drawnHeight > LARGE_CONTROL ? Math.max(usual, BESIDE_LONG_POINTS) : isBare ? BARE_SIDE : usual;
    const refused = disabled && busy === undefined;
    const pressable = !refused && busy === undefined;
    const strength = refused ? DISABLED_STRENGTH : 1;
    const written = isBare ? type : { ...type, ...letters };
    const resting = row(
      [
        iconUrl && icon(iconUrl, iconSize, strength),
        picture && image(picture.url, picture.size, { opacity: strength }),
        text(label, written, tintOf(look, tint), { shrink: true, lines: 1 }),
        end,
      ],
      { gap: 8 },
    );
    const centred = { align: "center", justify: "center" } as const;
    const waiting = (word: string) => {
      const ring = spinner(TONE.ink, iconSize);
      const beside = (style: UiTextStyle, squeezed: UiBox) =>
        row([ring, text(word, style, tintOf(look, tint), { lines: 1 })], {
          ...centred,
          gap: resting.gap,
          shrink: true,
          squeezed,
        });
      const smaller = { ...written, size: Math.min(written.size, type.size) };
      const told = beside(written, beside(smaller, row([ring, unseen(word, written)], centred)));
      return stack([{ ...resting, ...UNDRAWN }, row([told], { ...centred, width: 0, grow: 1 })]);
    };
    return {
      ...(busy === undefined ? resting : waiting(busy)),
      pad: [0, wordSide, 0, sidePad],
      grow,
      sent: pressable ? button(label, press, { ...options, busy: label }) : undefined,
      height: drawnHeight,
      leastSidePad: 8,
      leastPress: size === "small" || size === "price" ? FINGER_PRESS : undefined,
      align: "center",
      justify: "center",
      paint: refused ? face.off : face.rest,
      hover: pressable ? face.hover : undefined,
      element: {
        tag: href !== undefined && pressable ? "a" : "button",
        label: spoken ?? (end && busy === undefined ? label : undefined),
        focusWhen: options.focusWhen,
        href: pressable ? href : undefined,
        press: pressable ? (press ?? undefined) : undefined,
        voice: "click",
        attributes: {
          ...(!pressable && { disabled: "" }),
          ...(busy !== undefined && { "aria-busy": "true" }),
          ...(busy === undefined && endWords !== undefined && { "aria-description": endWords }),
        },
      },
    };
  };

  const washed = (lit: boolean): Pick<UiBox, "paint" | "hover"> => ({
    paint: { fill: withAlpha(look.hover, lit ? look.hover[3] : 0), radius: Infinity },
    hover: { fill: look.hover },
  });

  const wordPlate = wordPlateOf(look);

  const iconButton = (
    label: string,
    iconUrl: string,
    press: () => void,
    {
      lit = false,
      size = "regular",
      kind = "secondary",
      disabled = false,
      withWord = false,
      href,
    }: {
      lit?: boolean;
      size?: "small" | "regular";
      kind?: "primary" | "secondary" | "quiet" | "close";
      disabled?: boolean;
      withWord?: boolean;
      href?: string;
    } = {},
  ): UiBox => {
    if (withWord) return wordPlate({ word: label, iconUrl, press, href });
    if (kind === "close") return closeButton(look, label, press);
    const disc = look.disc[kind === "primary" ? "add" : "button"];
    return row([icon(iconUrl, size === "small" ? sizes.small.iconSize : 24, disabled ? DISABLED_STRENGTH : 1)], {
      width: sizes[size].height,
      height: sizes[size].height,
      leastPress: size === "small" ? FINGER_PRESS : undefined,
      align: "center",
      justify: "center",
      ...(kind === "quiet" ? washed(lit) : { paint: lit ? disc.chosen : disc.rest }),
      ...(kind !== "quiet" && !lit && !disabled && { hover: disc.hover }),
      element: disabled ? { tag: "button", label, attributes: { disabled: "" } } : { tag: "button", label, press },
    });
  };

  const portrait = portraitOf(look);

  const emptyState = (iconUrl: string, line: string, action?: UiNode): UiBox =>
    column([icon(iconUrl, 56), read(line, { align: "center" }), action], {
      gap: 16,
      align: "center",
      pad: [24, 24, 24, 24],
    });

  const loadingRows = (label: string, rows: number | "ring" = 3): UiBox =>
    column(
      rows === "ring"
        ? [spinner(TONE.ink, WAITING_RING)]
        : Array.from({ length: rows }, () => column([], { height: 40, paint: look.surface.well.rest })),
      {
        gap: 12,
        pad: [16, 16, 16, 16],
        element: { tag: "div", label, attributes: { role: "status", "data-loading": "" } },
      },
    );

  const tip = ({
    title,
    aside,
    lines = [],
    attributes,
  }: {
    title?: string;
    aside?: string;
    lines?: UiChildren;
    attributes?: UiElement["attributes"];
  }): UiBox =>
    column(
      [
        title !== undefined &&
          row([text(title, TYPE.labelStrong, TONE.ink), aside && text(aside, TYPE.label, TONE.gold)], {
            gap: 8,
            wrap: true,
          }),
        ...lines,
      ],
      {
        width: lines.length > 0 ? TIP_LINES_WIDTH : undefined,
        gap: 4,
        pad: insideFrame(look.frame.card, TIP_PAD),
        paint: look.surface.card.rest,
        element: { tag: "span", attributes: { role: "tooltip", ...attributes } },
      },
    );

  const windows = windowsOf(look);
  return {
    viewStyle,
    read,
    panel,
    rule,
    chip: chipOf(look),
    badge: badgeOf(look),
    mark: markOf(look),
    button,
    iconButton,
    tabs: tabsOf(look),
    shelf: slidingShelf,
    ...listOf(look),
    portrait,
    figure: figureOf(look),
    name: nameOf(look, portrait),
    emptyState,
    loadingRows,
    tip,
    bar: barOf(look),
    hexagon,
    mapMark: mapMarkOf(look),
    mapLabel: mapLabelOf(look),
    switch: switchOf(look),
    price: priceOf(look),
    placeBar: placeBarOf(look),
    wordPlate,
    ...overSceneOf(look),
    notice: noticeOf(look),
    ...cardsOf(look),
    floating: floatingOf(look),
    paragraph: paragraphOf(look),
    ...paneOf(look),
    ...clearFrameOf(look),
    ...speechOf(look),
    tree: treeOf(look),
    menu: menuOf(look),
    ...fieldsOf(look),
    ...windows,
    confirm: confirmOf(look, button, windows.frame),
    messageCard: messageCardOf(look, button, windows.frame),
  };
};

export { cssOf } from "./parts/drawn";
export { COMPUTER_BAR, homeBarHeight, PHONE_BAR_HEIGHT, placeBarHang, type PlaceDoor } from "./parts/place-bar";
export { COMPUTER_CORNER } from "./parts/place-corner";
export type { FootPlace } from "./parts/place-foot";
export { landmarkHeight, MAP_DISC_SIZE } from "./parts/map-label";
type Kit = ReturnType<typeof kitOf>;
type KitParts = Omit<Kit, "viewStyle">;

const APP_KITS: Readonly<Record<SkinName, Kit>> = {
  launcher: kitOf(APP_LOOKS.launcher),
  match: kitOf(APP_LOOKS.match),
};

const asWornNow = <Name extends keyof KitParts>(part: Name): KitParts[Name] => {
  const drawn = (...given: unknown[]) => (APP_KITS[wornSkin.now()][part] as (...given: unknown[]) => unknown)(...given);
  return drawn as unknown as KitParts[Name];
};

const wornKit = () =>
  Object.fromEntries(
    (Object.keys(APP_KITS.launcher) as (keyof KitParts)[]).map((part) => [part, asWornNow(part)]),
  ) as unknown as KitParts;

export const appLook = (): UiLook => APP_LOOKS[wornSkin.now()];
export const appViewStyle = (): UiViewStyle => APP_KITS[wornSkin.now()].viewStyle;
export const { type: TYPE } = APP_LOOKS.launcher;
export const TONE = Object.defineProperties(
  {},
  Object.fromEntries(
    (Object.keys(APP_LOOKS.launcher.tone) as (keyof UiLook["tone"])[]).map((tone) => [
      tone,
      { enumerable: true, get: () => appLook().tone[tone] },
    ]),
  ),
) as UiLook["tone"];
export const {
  read,
  panel,
  rule,
  chip,
  badge,
  bar,
  card,
  cardGrid,
  mark,
  button,
  iconButton,
  tabs,
  shelf,
  list,
  listRow,
  portrait,
  figure,
  name,
  emptyState,
  loadingRows,
  notice,
  price,
  placeBar,
  tip,
  frame,
  confirm,
  messageCard,
  switch: switchNode,
  typingField,
  codeBoxes,
  sizeRow,
  menu,
  clearFrame,
  quote,
  speech,
  paneGroup,
  paneLine,
  paragraph,
  bigButton,
  shade,
  outlined,
  bigTitle,
} = wornKit();
