import { tintOf, type UiLook, type UiTint } from "../ui-look";
import {
  column,
  fainter,
  image,
  row,
  rowsOf,
  text,
  type UiBox,
  type UiChildren,
  type UiElement,
  type UiNode,
  type UiTextStyle,
  unseen,
  withAlpha,
} from "../ui-node";
import { textWidth } from "../ui-type";

interface RowOptions {
  key: string;
  time?: string;
  pictureUrl?: string;
  lead?: UiChildren;
  title: string | UiNode;
  detail?: string;
  end?: UiChildren;
  controls?: UiChildren;
  chosen?: boolean;
  own?: boolean;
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
}

interface ListOptions<Entry> {
  key: string;
  entries: readonly Entry[];
  rowOf: (entry: Entry) => Omit<RowOptions, "own">;
  isOwn?: (entry: Entry) => boolean;
  figuresOf?: (entry: Entry) => readonly RowFigure[];
  heads?: { title: string; figures: readonly string[] };
  visibleRows: number;
  boxed?: boolean;
  compact?: boolean;
}

const EDGE = 3;
const RULE = 1;
const PICTURE = 40;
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

const widestShape = (values: readonly string[], style: UiTextStyle): number =>
  Math.ceil(
    [...new Set(values.map((value) => value.replace(/\d/g, "0")))].reduce(
      (most, shape) => Math.max(most, textWidth(shape, style)),
      0,
    ),
  );

export const listOf = (look: UiLook) => {
  const { tone, type, radius } = look;
  const rule = (): UiBox => column([], { height: RULE, paint: { fill: tone.divider }, silent: true });

  const wordsOf = ({ title, detail, disabled }: RowOptions): UiBox => {
    const strength = disabled ? FAINT : 1;
    return column(
      [
        typeof title === "string" ? text(title, type.strong, fainter(tone.ink, strength), { lines: 1 }) : title,
        detail !== undefined && text(detail, type.label, fainter(tone.muted, strength), { lines: 1 }),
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

  const face = (options: RowOptions, room: RowRoom, figures: UiChildren = []): UiBox => {
    const { gap, left, right, height } = room;
    const { time, pictureUrl, lead, end, controls, disabled } = options;
    const lit = options.chosen === true || options.own === true;
    const opens = !disabled && (options.press !== undefined || options.href !== undefined);
    const ground = { fill: lit ? look.chosen : withAlpha(look.hover, 0) };
    const hover = opens ? { fill: lit ? look.chosen : look.hover } : undefined;
    const pressed = row(
      [
        column([], { width: EDGE, paint: lit ? { fill: tone.accent } : undefined }),
        row(
          [
            time !== undefined && text(time, type.label, tone.muted),
            pictureUrl !== undefined &&
              image(pictureUrl, PICTURE, { radius: radius.chip, opacity: disabled ? FAINT : 1 }),
            lead && row(lead, { gap: 8, align: "center" }),
            wordsOf(options),
            ...figures,
            end && row(end, { gap: 6, align: "center" }),
          ],
          { gap, pad: [height ? 0 : 8, right, height ? 0 : 8, left], align: "center", grow: 1 },
        ),
      ],
      { align: "stretch", height, grow: controls ? 1 : undefined, paint: ground, hover, element: elementOf(options) },
    );
    if (!controls) return pressed;
    return row([pressed, row(controls, { gap: 8, align: "center", pad: [0, right, 0, 0] })], {
      align: "center",
      paint: ground,
    });
  };

  const figureCell = ({ value, label, iconUrl, tint = "gold" }: RowFigure, width: number, boxed: boolean): UiBox =>
    row(
      [
        iconUrl !== undefined && image(iconUrl, FIGURE_ICON),
        row([text(value, type.label, tintOf(look, tint)), unseen(label, type.label)], {
          width,
          justify: "end",
        }),
      ],
      {
        gap: FIGURE_GAP,
        height: BOX_HEIGHT,
        align: "center",
        pad: boxed ? [0, BOX_PAD, 0, BOX_PAD] : undefined,
        paint: boxed
          ? { fill: look.chip.fill, border: fainter(tone.gold, 0.5), borderWidth: 1, radius: radius.chip }
          : undefined,
      },
    );

  const listRow = (options: RowOptions): UiBox => ({
    ...face({ ...options, attributes: { "data-row": "", ...options.attributes } }, ALONE),
    key: options.key,
  });

  const list = <Entry>(options: ListOptions<Entry>): UiBox => {
    const { key, entries, rowOf, isOwn, figuresOf, heads, visibleRows, boxed = false, compact = false } = options;
    const rowHeight = look.control + (compact ? 0 : ROOMY);
    const gap = boxed ? 12 : 8;
    const room: RowRoom = { gap, left: gap, right: gap + 4, height: rowHeight - RULE };
    const table = figuresOf ? entries.map(figuresOf) : [];
    const columns = (table[0] ?? []).map(({ iconUrl }, at) => {
      const beside = (iconUrl === undefined ? 0 : FIGURE_ICON + FIGURE_GAP) + (boxed ? 2 * BOX_PAD : 0);
      const values = widestShape(
        table.map((figures) => figures[at]!.value),
        type.label,
      );
      const head = heads ? widestShape([heads.figures[at]!], type.label) : 0;
      return { value: Math.max(values, head - beside), whole: Math.max(values + beside, head) };
    });
    const own = isOwn ? entries.findIndex(isOwn) : -1;

    const placed = (index: number): UiBox => {
      const mine = index === own;
      const shown = rowOf(entries[index]!);
      const figures = (table[index] ?? []).map((figure, at) => figureCell(figure, columns[at]!.value, boxed));
      return column([rule(), face({ ...shown, own: mine }, room, figures)], {
        key: shown.key,
        pinned: mine,
        paint: mine ? { fill: tone.surface } : undefined,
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

    const rows = column(
      [
        rowsOf({
          count: entries.length,
          rowHeight,
          inView: visibleRows,
          pinnedRow: own < 0 ? null : own,
          rowAt: placed,
          element: { tag: "ol" },
        }),
      ],
      { key, scroll: { maxHeight: visibleRows * rowHeight } },
    );
    if (!heads) return rows;
    const headRow = row(
      [
        text(heads.title, type.label, tone.muted, { grow: 1, lines: 1 }),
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
