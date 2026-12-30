import { groundOf } from "../ui-faces";
import { tintOf, type UiLook, type UiTint } from "../ui-look";
import {
  column,
  fainter,
  image,
  row,
  rowsOf,
  stack,
  text,
  type UiBox,
  type UiChildren,
  type UiElement,
  type UiNode,
  type UiStanding,
  type UiTextStyle,
  unseen,
} from "../ui-node";
import { textWidth } from "../ui-type";
import { barOf, type BarOptions } from "./bar";
import { ruleOf } from "./rule";

interface RowOptions {
  key: string;
  time?: string;
  pictureUrl?: string;
  pictureSize?: number;
  pictureBackdrop?: string;
  lead?: UiChildren;
  title: string | UiNode;
  detail?: string | UiNode;
  wraps?: boolean;
  bar?: Pick<BarOptions, "label" | "value" | "max" | "segment" | "tint">;
  end?: UiChildren;
  amount?: { value: string; column: readonly string[] };
  controls?: UiChildren;
  chosen?: boolean;
  own?: boolean;
  bare?: boolean;
  disabled?: boolean;
  press?: () => void;
  href?: string;
  label?: string;
  tip?: UiElement["tip"];
  attributes?: UiElement["attributes"];
}

interface RowFigure {
  value: string;
  label: string;
  iconUrl?: string;
  tint?: UiTint;
  strong?: boolean;
}

interface ListOptions<Entry> {
  key: string;
  entries: readonly Entry[];
  rowOf: (entry: Entry) => Omit<RowOptions, "own" | "wraps" | "bar" | "bare">;
  isOwn?: (entry: Entry) => boolean;
  figuresOf?: (entry: Entry) => readonly RowFigure[];
  heads?: { title: string | UiNode; figures: readonly string[] };
  visibleRows: number;
  stands?: UiStanding;
  rowHeight?: number;
  boxed?: boolean;
  bare?: boolean;
  lineOver?: (index: number) => string | undefined;
}

const EDGE = 3;
const RULE = 4;
const LINE = 28;
const CONTROLS_EDGE = 6;
const PICTURE = { plated: 40, bare: 32 };
const FIGURE_ICON = 18;
const BOX_HEIGHT = 28;
const FIGURE_GAP = 6;
const BOX_PAD = 10;
const ROOMY = 12;
const FAINT = 0.45;

interface RowRoom {
  gap: number;
  left: number;
  right: number;
  height?: number;
}

const ALONE: RowRoom = { gap: 12, left: 16 - EDGE, right: 16 };
const BARE: RowRoom = { ...ALONE, height: 56 };
const CLEAR_OF_SCROLLBAR = 14;

const widestShape = (values: readonly string[], style: UiTextStyle): number =>
  Math.ceil(
    [...new Set(values.map((value) => value.replace(/\d/g, "0")))].reduce(
      (most, shape) => Math.max(most, textWidth(shape, style)),
      0,
    ),
  );

export const listOf = (look: UiLook) => {
  const { tone, type, radius } = look;
  const airOver = (): UiBox => column([], { height: RULE, silent: true });

  const wordsOf = ({ title, detail, wraps, bar, disabled }: RowOptions): UiBox => {
    const strength = disabled ? FAINT : 1;
    return column(
      [
        typeof title === "string" ? text(title, type.strong, fainter(tone.ink, strength), { lines: 1 }) : title,
        typeof detail === "string"
          ? text(detail, type.label, fainter(tone.muted, strength), wraps ? {} : { lines: 1 })
          : detail,
        bar && row([barOf(look)({ ...bar, grow: 1 })], { pad: [4, 0, 0, 0] }),
      ],
      { grow: 1 },
    );
  };

  const elementOf = ({ press, href, disabled, chosen, label, tip, attributes }: RowOptions): UiElement => ({
    tag: href === undefined ? (press ? "button" : "div") : "a",
    label,
    tip,
    href: disabled ? undefined : href,
    press: disabled ? undefined : press,
    attributes: {
      ...(press && chosen !== undefined && { "aria-pressed": String(chosen) }),
      ...(press && disabled && { disabled: "" }),
      ...attributes,
    },
  });

  const amountCell = ({ value, column: values }: NonNullable<RowOptions["amount"]>): UiBox =>
    row([text(value, type.strong, tone.ink)], { width: widestShape(values, type.strong), justify: "end" });

  const pictureOf = ({ pictureUrl, pictureSize, pictureBackdrop, bare, disabled }: RowOptions) => {
    if (!pictureUrl) return null;
    const size = pictureSize ?? (bare ? PICTURE.bare : PICTURE.plated);
    const style = { radius: radius.chip, opacity: disabled ? FAINT : 1 };
    const picture = image(pictureUrl, size, style);
    return pictureBackdrop
      ? stack([image(pictureBackdrop, size, style), picture], { width: size, height: size })
      : picture;
  };

  const face = (options: RowOptions, room: RowRoom, figures: UiChildren = []): UiBox => {
    const { gap, left, right, height } = room;
    const { time, lead, end, amount, controls, disabled } = options;
    const lit = options.chosen === true || options.own === true;
    const opens = !disabled && (options.press !== undefined || options.href !== undefined);
    const { rest, chosen, off, hover } = options.bare
      ? look.bare
      : groundOf(look, options.press !== undefined || options.href !== undefined);
    const ground = lit ? chosen : disabled ? off : rest;
    const pressed = row(
      [
        column([], { width: EDGE }),
        row(
          [
            time !== undefined && text(time, type.label, tone.muted),
            pictureOf(options),
            lead && row(lead, { gap: 8, align: "center" }),
            wordsOf(options),
            ...figures,
            end && row(end, { gap: 6, align: "center" }),
            amount && amountCell(amount),
          ],
          { gap, pad: [height ? 0 : 8, right, height ? 0 : 8, left], align: "center", grow: 1 },
        ),
      ],
      {
        align: "stretch",
        height,
        grow: controls ? 1 : undefined,
        paint: controls ? undefined : ground,
        hover: opens && !lit && !controls ? hover : undefined,
        element: elementOf(options),
      },
    );
    if (!controls) return pressed;
    return row([pressed, row(controls, { gap: 8, align: "center", pad: [CONTROLS_EDGE, right, CONTROLS_EDGE, 0] })], {
      align: "center",
      paint: ground,
    });
  };

  const figureCell = (
    { value, label, iconUrl, tint = "gold", strong = false }: RowFigure,
    width: number,
    boxed: boolean,
  ): UiBox =>
    row(
      [
        iconUrl !== undefined && image(iconUrl, FIGURE_ICON),
        row([text(value, strong ? type.strong : type.label, tintOf(look, tint)), unseen(label, type.label)], {
          width,
          justify: "end",
        }),
      ],
      {
        gap: FIGURE_GAP,
        height: BOX_HEIGHT,
        align: "center",
        pad: boxed ? [0, BOX_PAD, 0, BOX_PAD] : undefined,
        paint: boxed ? look.surface.tag.rest : undefined,
      },
    );

  const listRow = (options: RowOptions): UiBox => ({
    ...face(
      { ...options, attributes: { "data-row": "", ...options.attributes } },
      options.bare && !options.wraps ? BARE : ALONE,
    ),
    key: options.key,
  });

  const list = <Entry>(options: ListOptions<Entry>): UiBox => {
    const {
      key,
      entries,
      rowOf,
      isOwn,
      figuresOf,
      heads,
      visibleRows,
      stands,
      boxed = false,
      bare = false,
      lineOver,
    } = options;
    const { rowHeight = look.control + ROOMY } = options;
    const gap = boxed ? 12 : 8;
    const room: RowRoom = { gap, left: gap, right: bare ? CLEAR_OF_SCROLLBAR : gap + 4, height: rowHeight - RULE };
    const table = figuresOf ? entries.map(figuresOf) : [];
    const columns = (table[0] ?? []).map(({ iconUrl, strong }, at) => {
      const beside = (iconUrl === undefined ? 0 : FIGURE_ICON + FIGURE_GAP) + (boxed ? 2 * BOX_PAD : 0);
      const values = widestShape(
        table.map((figures) => figures[at]!.value),
        strong ? type.strong : type.label,
      );
      const head = heads ? widestShape([heads.figures[at]!], type.label) : 0;
      return { value: Math.max(values, head - beside), whole: Math.max(values + beside, head) };
    });
    const own = isOwn ? entries.findIndex(isOwn) : -1;

    const placed = (index: number): UiBox => {
      const mine = index === own;
      const shown = rowOf(entries[index]!);
      const widthOf = (figure: RowFigure, at: number): number =>
        at === 0 && !boxed && figure.iconUrl === undefined
          ? widestShape([figure.value], figure.strong ? type.strong : type.label)
          : columns[at]!.value;
      const figures = (table[index] ?? []).map((figure, at) => figureCell(figure, widthOf(figure, at), boxed));
      return column([airOver(), face({ ...shown, bare, own: mine && !bare }, room, figures)], {
        key: shown.key,
        pinned: mine && !bare,
        paint: mine && !bare ? { fill: tone.raised } : undefined,
        element: {
          tag: "li",
          attributes: {
            "aria-setsize": String(entries.length),
            "aria-posinset": String(index + 1),
            ...(mine && { "data-own": "" }),
          },
        },
      });
    };

    const lined = (word: string): UiBox =>
      row([column([ruleOf(look)({ word })], { grow: 1 })], {
        key: `line-${word}`,
        height: LINE,
        pad: [0, bare ? CLEAR_OF_SCROLLBAR : 0, 0, 0],
        align: "center",
      });

    const runFrom = (start: number, end: number, word = ""): UiNode =>
      rowsOf({
        key: `rows-${word}`,
        count: end - start,
        rowHeight,
        inView: Math.min(Math.ceil(visibleRows), end - start),
        pinnedRow: own < start || own >= end || bare ? null : own - start,
        rowAt: (index) => placed(start + index),
        element: { tag: "ol" },
      });

    const starts = entries.flatMap((_, index) => (index === 0 || lineOver?.(index) !== undefined ? [index] : []));

    const rows = column(
      starts.flatMap((start, at) => {
        const word = lineOver?.(start);
        const run = runFrom(start, starts[at + 1] ?? entries.length, word);
        return word === undefined ? [run] : [lined(word), run];
      }),
      { key, scroll: { maxHeight: visibleRows * rowHeight, stands } },
    );
    if (!heads) return rows;
    const headRow = row(
      [
        typeof heads.title === "string"
          ? text(heads.title, type.label, tone.muted, { grow: 1, lines: 1 })
          : row([heads.title], { grow: 1, height: type.label.line, align: "center" }),
        ...heads.figures.map((head, at) =>
          row([text(head, type.label, tone.muted)], { width: columns[at]?.whole, justify: "end" }),
        ),
      ],
      { gap, pad: [8, room.right, 8, EDGE + gap], align: "center" },
    );
    return column([headRow, rows]);
  };

  return { list, listRow };
};
