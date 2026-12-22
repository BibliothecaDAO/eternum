import type { UiTextStyle } from "./ui-node";

const ELLIPSIS = "…";
const CACHE_LIMIT = 4000;

export const fontOf = ({ family, size, weight }: UiTextStyle, scale = 1): string =>
  `${weight} ${size * scale}px ${family}`;

let pen: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
const wrapped = new Map<string, string[]>();

function measuringPen(): CanvasRenderingContext2D {
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) throw new Error("This browser gives the interface no canvas to measure text with");
  return pen;
}

export function forgetTextMeasures(): void {
  widths.clear();
  wrapped.clear();
}

function remembered<Value>(known: Map<string, Value>, key: string, measure: () => Value): Value {
  const standing = known.get(key);
  if (standing !== undefined) return standing;
  const value = measure();
  if (known.size > CACHE_LIMIT) known.clear();
  known.set(key, value);
  return value;
}

export function textWidth(value: string, style: UiTextStyle): number {
  const font = fontOf(style);
  return remembered(widths, `${font}|${value}`, () => {
    const context = measuringPen();
    context.font = font;
    return context.measureText(value).width;
  });
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const wordBreaks = new Intl.Segmenter(undefined, { granularity: "word" });
const partsOf = (segmenter: Intl.Segmenter, value: string) =>
  Array.from(segmenter.segment(value), ({ segment }) => segment);

function cutToWidth(value: string, style: UiTextStyle, width: number): string {
  const letters = partsOf(graphemes, value);
  let low = 0;
  let high = letters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (textWidth(letters.slice(0, middle).join("").trimEnd() + ELLIPSIS, style) <= width) low = middle;
    else high = middle - 1;
  }
  return letters.slice(0, low).join("").trimEnd() + ELLIPSIS;
}

export function textLines(value: string, style: UiTextStyle, width: number, most = Infinity): string[] {
  if (textWidth(value, style) <= width) return [value];
  return remembered(wrapped, `${fontOf(style)}|${width}|${most}|${value}`, () => breakLines(value, style, width, most));
}

function breakLines(value: string, style: UiTextStyle, width: number, most: number): string[] {
  const lines: string[] = [];
  let line = "";
  const words = partsOf(wordBreaks, value);
  for (let index = 0; index < words.length; index += 1) {
    const longer = line + words[index]!;
    if (line.trim() === "" || textWidth(longer.trimEnd(), style) <= width) {
      line = longer;
      continue;
    }
    if (lines.length + 1 >= most)
      return [...lines, cutToWidth((line + words.slice(index).join("")).trim(), style, width)];
    lines.push(line.trim());
    line = words[index]!.trimStart();
  }
  const last = line.trim();
  return [...lines, textWidth(last, style) <= width ? last : cutToWidth(last, style, width)];
}
