import type { UiBox, UiInsets, UiNode, UiPaint, UiRows, UiText, UiTextStyle } from "./ui-node";
import { renderedAt } from "./ui-tile";
import { textLines, textWidth } from "./ui-type";

export interface UiPlaced {
  id: string;
  node: UiNode;
  x: number;
  y: number;
  width: number;
  height: number;
  lines: readonly string[];
  children: readonly UiPlaced[];
  rowIndex: number | null;
  contentHeight: number;
  tip: UiPlaced | null;
}

export interface UiPlacedRows extends UiPlaced {
  node: UiRows;
}

export interface RowsInView {
  first: number;
  held: number | null;
}

const paintAt = <Paint extends UiPaint>(paint: Paint, width: number, height: number): Paint =>
  paint.rendered ? { ...paint, rendered: renderedAt(paint.rendered, width, height) } : paint;

const drawnFor = (node: UiNode, width: number, height: number): UiNode => {
  if (node.kind !== "box" || !node.paint?.rendered) return node;
  const { paint, hover } = node;
  return {
    ...node,
    paint: { ...paintAt(paint, width, height), pressed: paint.pressed && paintAt(paint.pressed, width, height) },
    hover: hover && {
      ...paintAt(hover, width, height),
      pressed: hover.pressed && paintAt(hover.pressed, width, height),
    },
  };
};

interface Size {
  width: number;
  height: number;
}

const NO_PAD: UiInsets = [0, 0, 0, 0];
const TIP_MAX_WIDTH = { card: 240, words: 384 } as const;
const ROWS_BEYOND_VIEW = 4;

const padOf = (box: UiBox): UiInsets => box.pad ?? NO_PAD;
const gapsOf = (box: UiBox, count = box.children.length): number => (box.gap ?? 0) * Math.max(0, count - 1);
const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
const largest = (values: readonly number[]): number => values.reduce((most, value) => Math.max(most, value), 0);

export class UiLayout {
  private readonly sizes = new Map<UiNode, Map<number, Size>>();

  constructor(
    private readonly rowsInView: (id: string) => RowsInView,
    private readonly tipOf: (words: string) => UiNode,
    private readonly widestTip = Infinity,
  ) {}

  place(given: UiNode, x: number, y: number, width: number, height: number, id = "ui"): UiPlaced {
    const node = drawnFor(this.asItFits(given, width), width, height);
    const inner = this.placeInside(node, x, y, width, height, id);
    const [, , bottom] = node.kind === "box" ? padOf(node) : NO_PAD;
    return {
      id,
      node,
      x,
      y,
      width,
      height,
      lines: node.kind === "text" ? linesOf(node, width) : [],
      children: inner,
      rowIndex: null,
      contentHeight: node.kind === "rows" ? height : largest(inner.map((child) => child.y + child.height - y)) + bottom,
      tip: node.element?.tip ? this.placeTip(node.element.tip, `${id}/tip`) : null,
    };
  }

  placeRows(rows: UiRows, x: number, y: number, width: number, id: string, standing: readonly UiPlaced[]): UiPlaced[] {
    const known = new Map(standing.map((row) => [row.rowIndex, row]));
    return rowsWanted(rows, this.rowsInView(id)).map((index) => {
      const placed = known.get(index);
      if (placed) return placed;
      const row = rows.rowAt(index);
      const top = y + index * rows.rowHeight;
      return { ...this.place(row, x, top, width, rows.rowHeight, childIdOf(id, row, index)), rowIndex: index };
    });
  }

  private placeInside(node: UiNode, x: number, y: number, width: number, height: number, id: string): UiPlaced[] {
    if (node.kind === "rows") return this.placeRows(node, x, y, width, id, []);
    return node.kind === "box" ? this.placeChildren(node, x, y, width, height, id) : [];
  }

  measure(node: UiNode, most: number): Size {
    let byWidth = this.sizes.get(node);
    if (!byWidth) this.sizes.set(node, (byWidth = new Map()));
    const known = byWidth.get(most);
    if (known) return known;
    const size = this.sizeOf(this.asItFits(node, most), Math.min(most, node.width ?? Infinity));
    byWidth.set(most, size);
    return size;
  }

  private asItFits(node: UiNode, width: number): UiNode {
    if (node.kind === "text") return lettersThatFit(node, width);
    if (node.kind !== "box" || !node.squeezed || width === Infinity) return node;
    return this.measure(node, Infinity).width > width + 0.5 ? this.asItFits(node.squeezed, width) : node;
  }

  private placeTip(given: UiNode | string, id: string): UiPlaced {
    const isWords = typeof given === "string";
    const tip = isWords ? this.tipOf(given) : given;
    const widest = Math.min(this.widestTip, tip.width ?? TIP_MAX_WIDTH[isWords ? "words" : "card"]);
    const { width, height } = this.measure(tip, widest);
    return this.place(tip, 0, 0, Math.min(width, widest), height, id);
  }

  private sizeOf(node: UiNode, most: number): Size {
    if (node.kind === "image" || node.kind === "ring") return { width: node.width, height: node.height };
    if (node.kind === "text") return sizeOfText(lettersThatFit(node, most), most);
    if (node.kind === "input") {
      const [top, right, bottom, left] = node.pad ?? NO_PAD;
      const width = Number.isFinite(most) ? most : left + right;
      return { width: node.width ?? width, height: node.height ?? node.style.line + top + bottom };
    }
    if (node.kind === "slider")
      return { width: node.width ?? (Number.isFinite(most) ? most : node.thumb), height: node.height ?? node.thumb };
    if (node.kind === "rows") return { width: Number.isFinite(most) ? most : 0, height: node.count * node.rowHeight };
    const [top, right, bottom, left] = this.padWithin(node, most);
    const content = this.contentSize(node, most - left - right);
    const height = content.height + top + bottom;
    return {
      width: node.width ?? Math.min(most, content.width + left + right),
      height: node.height ?? Math.min(height, node.maxHeight ?? Infinity, node.scroll?.maxHeight ?? Infinity),
    };
  }

  private padWithin(box: UiBox, width: number): UiInsets {
    const [top, right, bottom, left] = padOf(box);
    const { leastSidePad: least } = box;
    if (least === undefined) return [top, right, bottom, left];
    const side = Math.max(least, (width - this.contentSize(box, Infinity).width) / 2);
    return [top, Math.min(right, side), bottom, Math.min(left, side)];
  }

  private contentSize(box: UiBox, most: number): Size {
    if (box.axis === "row" && box.wrap) {
      const lines = this.wrappedLines(box, most);
      return {
        width: largest(lines.map((line) => line.width)),
        height: sum(lines.map((line) => line.height)) + gapsOf(box, lines.length),
      };
    }
    if (box.axis === "row") {
      const widths = this.rowWidths(box, most);
      return {
        width: sum(widths) + gapsOf(box),
        height: largest(box.children.map((child, index) => this.measure(child, widths[index]!).height)),
      };
    }
    const sizes = box.children.map((child) => this.measure(child, most));
    const heights = sizes.map((size) => size.height);
    return {
      width: largest(sizes.map((size) => size.width)),
      height: box.axis === "stack" ? largest(heights) : sum(heights) + gapsOf(box),
    };
  }

  private rowWidths(box: UiBox, most: number): number[] {
    const own = box.children.map((child) =>
      child.grow && !child.growsFromItself && Number.isFinite(most) ? 0 : this.measure(child, Infinity).width,
    );
    const grows = this.growing(box, own, most);
    const natural = own.map((width, index) => (grows[index] ? 0 : width));
    const free = most - sum(natural) - gapsOf(box);
    if (free >= 0) {
      const shares = sum(grows);
      return natural.map((width, index) => (grows[index] ? (free * grows[index]!) / shares : width));
    }
    const yielding = sum(natural.filter((_, index) => box.children[index]!.shrink));
    if (yielding === 0) return natural;
    return natural.map((width, index) =>
      box.children[index]!.shrink ? Math.max(0, width + (free * width) / yielding) : width,
    );
  }

  private growing(box: UiBox, own: readonly number[], most: number): number[] {
    let grows = box.children.map((child) => (Number.isFinite(most) ? (child.grow ?? 0) : 0));
    for (;;) {
      const shared = most - gapsOf(box) - sum(own.filter((_, index) => !grows[index]));
      const each = shared / sum(grows);
      const kept = grows.map((grow, index) => (own[index]! > grow * each ? 0 : grow));
      if (sum(kept) === sum(grows)) return grows;
      grows = kept;
    }
  }

  private wrappedLines(box: UiBox, most: number): { from: number; sizes: Size[]; width: number; height: number }[] {
    const lines: { from: number; sizes: Size[]; width: number; height: number }[] = [];
    box.children.forEach((child, index) => {
      const size = this.measure(child, most);
      const line = lines.at(-1);
      const width = line ? line.width + (box.gap ?? 0) + size.width : Infinity;
      if (!line || width > most) lines.push({ from: index, sizes: [size], ...size });
      else {
        line.sizes.push(size);
        line.width = width;
        line.height = Math.max(line.height, size.height);
      }
    });
    return lines;
  }

  private placeChildren(box: UiBox, x: number, y: number, width: number, height: number, id: string): UiPlaced[] {
    const [top, right, bottom, left] = this.padWithin(box, width);
    const area = { x: x + left, y: y + top, width: width - left - right, height: height - top - bottom };
    const put = (index: number, childX: number, childY: number, childWidth: number, childHeight: number) => {
      const child = box.children[index]!;
      const [dx, dy] = child.offset ?? [0, 0];
      return this.place(child, childX + dx, childY + dy, childWidth, childHeight, childIdOf(id, child, index));
    };
    if (box.axis === "stack")
      return box.children.map((child, index) => {
        const measured = this.measure(child, area.width);
        const size = child.grow ? { ...measured, width: area.width } : measured;
        return put(
          index,
          area.x + slack(box.justify === "between" ? "start" : box.justify, area.width - size.width),
          area.y + slack(box.align, area.height - size.height),
          size.width,
          size.height,
        );
      });
    if (box.axis === "row" && box.wrap) {
      let lineY = area.y;
      return this.wrappedLines(box, area.width).flatMap((line) => {
        let childX = area.x + slack(box.justify === "between" ? "start" : box.justify, area.width - line.width);
        const placed = line.sizes.map((size, index) => {
          const childY = lineY + slack(box.align, line.height - size.height);
          const child = put(line.from + index, childX, childY, size.width, size.height);
          childX += size.width + (box.gap ?? 0);
          return child;
        });
        lineY += line.height + (box.gap ?? 0);
        return placed;
      });
    }
    if (box.axis === "row") {
      const widths = this.rowWidths(box, area.width);
      const free = Math.max(0, area.width - sum(widths) - gapsOf(box));
      const between = box.justify === "between" ? free / Math.max(1, box.children.length - 1) : 0;
      let childX = area.x + (box.justify === "between" ? 0 : slack(box.justify, free));
      return box.children.map((child, index) => {
        const childWidth = widths[index]!;
        const natural = this.measure(child, childWidth).height;
        const childHeight = box.align === "stretch" ? area.height : natural;
        const placed = put(
          index,
          childX,
          area.y + slack(box.align, area.height - childHeight),
          childWidth,
          childHeight,
        );
        childX += childWidth + (box.gap ?? 0) + between;
        return placed;
      });
    }
    const overflow = this.contentSize(box, area.width).height - area.height;
    const beyond = box.maxHeight === undefined ? 0 : Math.max(0, overflow);
    const free = Math.max(0, -overflow);
    const apart = box.justify === "between" ? free / Math.max(1, box.children.length - 1) : 0;
    let childY = area.y + (box.justify === "between" ? 0 : slack(box.justify, free));
    return box.children.map((child, index) => {
      const measured = this.measure(child, area.width);
      const gives = child.kind === "box" && child.scroll !== undefined;
      const natural = gives ? { ...measured, height: Math.max(0, measured.height - beyond) } : measured;
      const stretched =
        child.width === undefined &&
        (box.align ?? "stretch") === "stretch" &&
        (child.kind !== "image" || child.fill === true) &&
        child.kind !== "ring";
      const childWidth = stretched ? area.width : natural.width;
      const childX = area.x + (stretched ? 0 : slack(box.align, area.width - childWidth));
      const placed = put(index, childX, childY, childWidth, natural.height);
      childY += natural.height + (box.gap ?? 0) + apart;
      return placed;
    });
  }
}

export const sizeWithin = (node: UiNode, width: number): Size =>
  new UiLayout(
    () => ({ first: 0, held: null }),
    () => node,
  ).measure(node, width);

export const heightWithin = (node: UiNode, width: number): number => sizeWithin(node, width).height;

const childIdOf = (parent: string, child: UiNode, index: number): string => `${parent}/${child.key ?? index}`;

export function withSent(node: UiNode, sending: ReadonlySet<string>, id = "ui"): UiNode {
  if (sending.size === 0) return node;
  const inside = (child: UiNode, index: number) => withSent(child, sending, childIdOf(id, child, index));
  if (node.kind === "rows") return { ...node, rowAt: (index) => inside(node.rowAt(index), index) };
  if (node.kind !== "box") return node;
  return node.sent && sending.has(id) ? node.sent : { ...node, children: node.children.map(inside) };
}

function rowsWanted({ count, inView, pinnedRow }: UiRows, { first, held }: RowsInView): number[] {
  const from = Math.max(0, Math.min(first, count - inView) - ROWS_BEYOND_VIEW);
  const until = Math.min(count, from + inView + ROWS_BEYOND_VIEW * 2 + 1);
  const wanted = new Set(Array.from({ length: until - from }, (_, index) => from + index));
  for (const index of [pinnedRow, held]) if (index !== null && index < count) wanted.add(index);
  return [...wanted].toSorted((one, other) => one - other);
}

export function slack(align: UiBox["align"], free: number): number {
  if (align === "center") return free / 2;
  return align === "end" ? free : 0;
}

const linesOf = ({ text, style, lines }: UiText, width: number): string[] => textLines(text, style, width + 0.5, lines);

const inSize = (style: UiTextStyle, size: number): UiTextStyle => ({
  ...style,
  size,
  spacing: style.spacing && (style.spacing * size) / style.size,
});

function largestBroken({ text, style, lines = Infinity }: UiText, width: number, most: number, least: number): number {
  const linesAt = (size: number) => textLines(text, inSize(style, size), width + 0.5).length;
  let size = Math.max(least, most);
  while (size > least && linesAt(size) > lines) size -= 1;
  return size;
}

function largestOnOneLine(words: string, style: UiTextStyle, width: number, least: number): number {
  let size = Math.min(style.size, Math.floor((style.size * (width + 0.5)) / textWidth(words, style)));
  while (size > least && textWidth(words, inSize(style, size)) > width + 0.5) size -= 1;
  return size;
}

function lettersThatFit(node: UiText, width: number): UiText {
  const { text, style, lines, leastSize, leastBrokenSize } = node;
  if (leastSize === undefined) return node;
  const sizeFor = (part: string) => largestOnOneLine(part, style, width, leastBrokenSize ?? leastSize);
  const onOneLine = sizeFor(text);
  const isOneLine = lines === 1 || onOneLine >= leastSize;
  const size = isOneLine
    ? Math.max(leastSize, onOneLine)
    : largestBroken(node, width, Math.min(...text.split(" ").map(sizeFor)), leastBrokenSize ?? leastSize);
  return size === style.size ? node : { ...node, style: inSize(style, size) };
}

function sizeOfText(node: UiText, most: number): Size {
  const lines = linesOf(node, most);
  return {
    width: node.width ?? Math.min(most, Math.ceil(largest(lines.map((line) => textWidth(line, node.style))))),
    height: node.height ?? lines.length * node.style.line,
  };
}
