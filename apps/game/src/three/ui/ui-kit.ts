import { APP_SHEET, APP_TYPE, FONTS, MEDAL_COLORS } from "@/tokens";

import {
  blend,
  colorOf,
  column,
  image,
  row,
  rowsOf,
  stack,
  text,
  type UiBox,
  type UiChildren,
  type UiColor,
  type UiElement,
  type UiNode,
  type UiPaint,
  type UiText,
  type UiTextStyle,
} from "./ui-node";
import { textWidth } from "./ui-type";
import type { UiViewStyle } from "./ui-view";

type Role = keyof typeof APP_TYPE;

const pixels = (value: string): number => parseFloat(value);

const styleOf = ({ size, line, weight, face }: (typeof APP_TYPE)[Role]): UiTextStyle => ({
  family: FONTS[face],
  size: pixels(size),
  line: pixels(line),
  weight,
});

export const TYPE = {
  title: styleOf(APP_TYPE.title),
  heading: styleOf(APP_TYPE.heading),
  body: styleOf(APP_TYPE.body),
  strong: styleOf(APP_TYPE.strong),
  control: styleOf(APP_TYPE.control),
  label: styleOf(APP_TYPE.label),
  labelStrong: { ...styleOf(APP_TYPE.label), weight: APP_TYPE.strong.weight },
} as const satisfies Record<string, UiTextStyle>;

export const TONE = {
  ink: colorOf(APP_SHEET.ink),
  muted: colorOf(APP_SHEET.muted),
  dark: colorOf(APP_SHEET.dark),
  gold: colorOf(APP_SHEET.gold),
  accent: colorOf(APP_SHEET.accent),
  good: colorOf(APP_SHEET.good),
  bad: colorOf(APP_SHEET.bad),
  line: colorOf(APP_SHEET.line),
  lineStrong: colorOf(APP_SHEET["line-strong"]),
  surface: colorOf(APP_SHEET.surface),
  raised: colorOf(APP_SHEET["surface-2"]),
  well: colorOf(APP_SHEET.well),
} as const;

export const RADIUS = {
  chip: pixels(APP_SHEET["radius-chip"]),
  control: pixels(APP_SHEET["radius-control"]),
  panel: pixels(APP_SHEET["radius-panel"]),
} as const;

export const VIEW_STYLE: UiViewStyle = { focus: withAlpha(TONE.accent, 0.8), scrollbar: withAlpha(TONE.muted, 0.45) };

const WHITE: UiColor = [1, 1, 1, 1];
const CONTROL_HEIGHT = pixels(APP_SHEET.control);
export const ROW_HEIGHT = 56;
const HOVER = withAlpha(TONE.accent, 0.08);
const CHOSEN = withAlpha(TONE.accent, 0.14);

export function withAlpha([red, green, blue]: UiColor, alpha: number): UiColor {
  return [red, green, blue, alpha];
}

export const icon = (url: string, size: number, opacity = 1): UiNode => image(url, size, { opacity });

export const read = (value: string, options: Partial<UiText> = {}): UiText =>
  text(value, TYPE.body, TONE.muted, options);

export const panel = ({
  title,
  iconUrl,
  cue,
  body,
  flush = false,
  clear = false,
  attributes,
}: {
  title?: string;
  iconUrl?: string;
  cue?: UiChildren;
  body: UiChildren;
  flush?: boolean;
  clear?: boolean;
  attributes?: UiElement["attributes"];
}): UiBox =>
  column(
    [
      title !== undefined &&
        row(
          [
            iconUrl && icon(iconUrl, 26),
            text(title, TYPE.heading, TONE.ink, { element: { tag: "h2" }, lines: 1 }),
            cue && row(cue, { gap: 8, wrap: true, align: "center" }),
          ],
          { gap: 10, pad: clear ? [0, 0, 8, 0] : [16, 20, 16, 20], align: "center", wrap: true },
        ),
      title !== undefined && !clear && rule(),
      column(body, { pad: clear ? [0, 0, 0, 0] : flush ? [4, 0, 4, 0] : [20, 20, 20, 20] }),
    ],
    {
      paint: clear ? undefined : PANEL_FACE,
      element: { tag: "section", label: title, attributes: { ...HUD_PART_MARK, ...attributes } },
    },
  );

const HUD_PART_MARK = { "data-hud-part": "" };

const PANEL_FACE: UiPaint = {
  fill: withAlpha(TONE.surface, 0.94),
  border: TONE.line,
  borderWidth: 1,
  radius: RADIUS.panel,
  shadow: 24,
};

export const rule = (): UiBox => column([], { height: 1, paint: { fill: withAlpha(TONE.line, 0.7) } });

export const chip = (label: string, { iconUrl, tone }: { iconUrl?: string; tone?: UiColor } = {}): UiBox =>
  row([iconUrl && icon(iconUrl, 18), text(label, TYPE.label, tone ?? TONE.ink, { shrink: true, lines: 1 })], {
    gap: 6,
    height: 28,
    pad: [0, 10, 0, 10],
    align: "center",
    paint: {
      fill: [0.06, 0.05, 0.04, 0.72],
      border: tone ? withAlpha(tone, 0.5) : TONE.line,
      borderWidth: 1,
      radius: RADIUS.chip,
    },
  });

const BUTTON_FACES = {
  primary: {
    ink: TONE.dark,
    paint: { fill: TONE.gold, radius: RADIUS.control },
    hover: { fill: blend(TONE.gold, WHITE, 0.12) },
  },
  secondary: {
    ink: TONE.ink,
    paint: { fill: TONE.raised, border: TONE.lineStrong, borderWidth: 1, radius: RADIUS.control },
    hover: { border: TONE.accent },
  },
} as const satisfies Record<string, { ink: UiColor; paint: UiPaint; hover: UiPaint }>;

export const button = (
  label: string,
  press: () => void,
  {
    kind = "secondary",
    iconUrl,
    ...placement
  }: { kind?: keyof typeof BUTTON_FACES; iconUrl?: string; grow?: number } = {},
): UiBox =>
  row([iconUrl && icon(iconUrl, 22), text(label, TYPE.control, BUTTON_FACES[kind].ink, { shrink: true, lines: 1 })], {
    ...placement,
    gap: 8,
    height: CONTROL_HEIGHT,
    pad: [0, 16, 0, 16],
    align: "center",
    justify: "center",
    paint: BUTTON_FACES[kind].paint,
    hover: BUTTON_FACES[kind].hover,
    element: { tag: "button", press },
  });

export const textLink = (label: string, press: () => void): UiBox =>
  row([text(label, TYPE.label, TONE.muted)], {
    height: CONTROL_HEIGHT,
    pad: [0, 8, 0, 8],
    align: "center",
    hover: { fill: HOVER, radius: RADIUS.control },
    paint: { fill: withAlpha(HOVER, 0), radius: RADIUS.control },
    element: { tag: "button", press, attributes: { role: "link" } },
  });

export const iconButton = (label: string, iconUrl: string, press: () => void, lit = false): UiBox =>
  row([icon(iconUrl, 24)], {
    width: CONTROL_HEIGHT,
    height: CONTROL_HEIGHT,
    align: "center",
    justify: "center",
    paint: { ...BUTTON_FACES.secondary.paint, border: lit ? TONE.gold : TONE.lineStrong },
    hover: BUTTON_FACES.secondary.hover,
    element: { tag: "button", label, press },
  });

export interface UiTab<Key> {
  key: Key;
  label: string;
  iconUrl?: string;
  tone?: UiColor;
}

const TAB_STEPS: Readonly<Record<string, (from: number, count: number) => number>> = {
  ArrowRight: (from, count) => (from + 1) % count,
  ArrowLeft: (from, count) => (from + count - 1) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
};

export const tabs = <Key extends string | number>(
  label: string,
  choices: readonly UiTab<Key>[],
  chosen: Key,
  choose: (key: Key) => void,
): UiBox =>
  row(
    choices.map(({ key, label: name, iconUrl, tone = TONE.accent }, index) => {
      const lit = key === chosen;
      return row([iconUrl && icon(iconUrl, 18), text(name, TYPE.control, lit ? tone : TONE.muted)], {
        key: `tab-${key}`,
        gap: 6,
        height: CONTROL_HEIGHT,
        pad: [0, 12, 0, 12],
        align: "center",
        paint: { fill: withAlpha(tone, lit ? 0.14 : 0), radius: RADIUS.control },
        hover: { fill: withAlpha(tone, lit ? 0.2 : 0.08) },
        element: {
          tag: "button",
          attributes: { role: "tab", "aria-selected": String(lit), tabindex: lit ? "0" : "-1" },
          press: () => choose(key),
          steer: (pressed) => {
            const step = TAB_STEPS[pressed];
            if (!step) return null;
            const next = choices[step(index, choices.length)]!.key;
            choose(next);
            return `tab-${next}`;
          },
        },
      });
    }),
    { gap: 4, wrap: true, element: { tag: "div", label, attributes: { role: "tablist" } } },
  );

export interface UiListRow {
  key: string;
  own?: boolean;
  lead: UiChildren;
  name: UiNode;
  figure: { iconUrl: string; value: string; label: string };
  press?: () => void;
}

interface UiList<Entry> {
  key: string;
  entries: readonly Entry[];
  valueOf: (entry: Entry) => string;
  rowOf: (entry: Entry) => UiListRow;
  visibleRows: number;
  boxed: boolean;
}

export const list = <Entry extends { own: boolean }>(shown: UiList<Entry>): UiBox => {
  const { key, entries, rowOf, visibleRows, boxed } = shown;
  const valueWidth = widestFigure(entries.map(shown.valueOf));
  const own = entries.findIndex((entry) => entry.own);
  return column(
    [
      rowsOf({
        count: entries.length,
        rowHeight: ROW_HEIGHT,
        inView: visibleRows,
        pinnedRow: own < 0 ? null : own,
        rowAt: (index) => listRow(rowOf(entries[index]!), { index, count: entries.length, valueWidth, boxed }),
        element: { tag: "ol" },
      }),
    ],
    { key, scroll: { maxHeight: visibleRows * ROW_HEIGHT } },
  );
};

function widestFigure(values: readonly string[]): number {
  const shapes = new Set(values.map((value) => value.replace(/\d/g, "0")));
  return Math.ceil([...shapes].reduce((most, shape) => Math.max(most, textWidth(shape, TYPE.label)), 0));
}

const listRow = (
  { key, own = false, lead, name, figure, press }: UiListRow,
  { index, count, valueWidth, boxed }: { index: number; count: number; valueWidth: number; boxed: boolean },
): UiBox =>
  column(
    [
      column([], { height: 1, paint: { fill: withAlpha(TONE.line, 0.7) }, silent: true }),
      row(
        [
          column([], { width: 3, height: ROW_HEIGHT - 1, paint: own ? { fill: TONE.accent } : undefined }),
          row(lead, { gap: 8, align: "center" }),
          row([name], { grow: 1, align: "center" }),
          row(
            [
              icon(figure.iconUrl, 18),
              row([text(figure.value, TYPE.label, TONE.gold)], { width: valueWidth, justify: "end" }),
              text(figure.label, TYPE.label, [0, 0, 0, 0], { width: 0 }),
            ],
            {
              gap: 6,
              height: 28,
              align: "center",
              pad: boxed ? [0, 10, 0, 10] : [0, 0, 0, 0],
              paint: boxed
                ? { fill: [0, 0, 0, 0.3], border: withAlpha(TONE.gold, 0.5), borderWidth: 1, radius: RADIUS.chip }
                : undefined,
            },
          ),
        ],
        {
          gap: boxed ? 12 : 8,
          height: ROW_HEIGHT - 1,
          pad: [0, boxed ? 16 : 12, 0, 0],
          align: "center",
          paint: { fill: own ? CHOSEN : withAlpha(HOVER, 0) },
          hover: press && { fill: own ? CHOSEN : HOVER },
          element: press ? { tag: "button", press } : undefined,
        },
      ),
    ],
    {
      key,
      pinned: own,
      paint: own ? { fill: TONE.surface } : undefined,
      element: {
        tag: "li",
        attributes: {
          "aria-setsize": String(count),
          "aria-posinset": String(index + 1),
          ...(own && { "data-own": "" }),
        },
      },
    },
  );

export const entryRow = ({
  key,
  picture,
  title,
  detail,
  trail,
  press,
}: {
  key: string;
  picture: string;
  title: string;
  detail?: string;
  trail?: UiChildren;
  press: () => void;
}): UiBox =>
  row(
    [
      image(picture, 40, { radius: 8 }),
      column(
        [
          text(title, TYPE.strong, TONE.ink, { lines: 1 }),
          detail !== undefined && text(detail, TYPE.label, TONE.muted, { lines: 1 }),
        ],
        { grow: 1 },
      ),
      trail && row(trail, { gap: 6, align: "center" }),
    ],
    {
      key,
      gap: 12,
      pad: [8, 16, 8, 16],
      align: "center",
      paint: { fill: withAlpha(HOVER, 0) },
      hover: { fill: HOVER },
      element: { tag: "button", press, attributes: { "data-row": "" } },
    },
  );

export const medal = (place: number, crownUrl: string, size = 26): UiNode => {
  const face = MEDAL_COLORS.faces[place - 1];
  const rim = MEDAL_COLORS.rims[place - 1];
  if (!face || !rim) return row([text(String(place), TYPE.strong, TONE.muted)], { width: 36, justify: "center" });
  const crown = Math.round(size * 0.6);
  return stack(
    [
      row([text(String(place), TYPE.labelStrong, colorOf(MEDAL_COLORS.ink))], {
        width: size,
        height: size,
        align: "center",
        justify: "center",
        paint: { fill: colorOf(face), border: colorOf(rim), borderWidth: 2, radius: size / 2 },
      }),
      place === 1 && { ...image(crownUrl, crown), offset: [0, -size / 2 - crown * 0.05] },
    ],
    { width: 36, height: size, align: "center", justify: "center" },
  );
};

export const portrait = (url: string | null, own: boolean, size = 28): UiNode =>
  stack(
    [
      url
        ? image(url, size - 2, { radius: size / 2 })
        : column([], { width: size - 2, height: size - 2, paint: { fill: TONE.raised, radius: size / 2 } }),
      column([], {
        width: size,
        height: size,
        paint: { border: own ? TONE.accent : TONE.lineStrong, borderWidth: 1.5, radius: size / 2 },
      }),
    ],
    { width: size, height: size, align: "center", justify: "center", silent: true },
  );

export const emptyState = (iconUrl: string, line: string, action?: UiNode): UiBox =>
  column([icon(iconUrl, 56), read(line), action], { gap: 16, align: "center", pad: [24, 24, 24, 24] });

export const failure = (line: string, retryLabel: string, retry: () => void): UiBox =>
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

export const loadingRows = (label: string, rows = 3): UiBox =>
  column(
    Array.from({ length: rows }, () =>
      column([], { height: 40, paint: { fill: withAlpha(TONE.raised, 0.8), radius: 8 } }),
    ),
    { gap: 12, pad: [16, 16, 16, 16], element: { tag: "div", label, attributes: { role: "status" } } },
  );

export const tip = ({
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
