import { LANGUAGE, onLanguageChange } from "@bibliothecadao/types";
import { languageFace } from "@/tokens";
import type { UiTextStyle } from "./ui-node";

export const ELLIPSIS = "…";
const CACHE_LIMIT = 4000;

interface TextOverhang {
  left: number;
  right: number;
}

export const letterSizeOf = ({ size, leastLetter = 0 }: UiTextStyle): number => Math.max(size, leastLetter);

export const fontOf = (style: UiTextStyle, scale = 1): string =>
  `${style.weight} ${letterSizeOf(style) * scale}px ${languageFace(LANGUAGE, style.family)}`;

const FACE_LOADED_AT = 16;
export const faceOfLetters = (style: UiTextStyle): string => fontOf({ ...style, size: FACE_LOADED_AT, leastLetter: 0 });

let drawing = 0;
export const typeKeyOf = (style: UiTextStyle, scale = 1): string =>
  `${fontOf(style, scale)}|${style.spacing ?? 0}|${drawing}`;

let pen: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
const overhangs = new Map<string, TextOverhang>();
const wrapped = new Map<string, string[]>();

function measuringPen(): CanvasRenderingContext2D {
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) throw new Error("This browser gives the interface no canvas to measure text with");
  return pen;
}

export function forgetTextMeasures(): void {
  widths.clear();
  overhangs.clear();
  wrapped.clear();
}

/** Gives every letter a new key, so none drawn or measured before is used again. */
export function drawLettersAgain(): void {
  drawing += 1;
  forgetTextMeasures();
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
  return remembered(widths, `${typeKeyOf(style)}|${value}`, () => {
    const context = measuringPen();
    context.font = fontOf(style);
    return context.measureText(value).width + (style.spacing ? style.spacing * lettersOf(value).length : 0);
  });
}

export function textOverhang(value: string, style: UiTextStyle): TextOverhang {
  return remembered(overhangs, `${typeKeyOf(style)}|${value}`, () => {
    const context = measuringPen();
    context.font = fontOf(style);
    const { width, actualBoundingBoxLeft, actualBoundingBoxRight } = context.measureText(value);
    return { left: Math.max(0, actualBoundingBoxLeft), right: Math.max(0, actualBoundingBoxRight - width) };
  });
}

const TYPED_PIECE = /\s+|\S{1,24}/gu;
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

export const typedPieces = (value: string): readonly string[] =>
  RIGHT_TO_LEFT.test(value) ? [value] : (value.match(TYPED_PIECE) ?? []);

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const wordSegmenter = () => new Intl.Segmenter(LANGUAGE, { granularity: "word" });
let wordBreaks = wordSegmenter();
onLanguageChange(() => {
  wordBreaks = wordSegmenter();
  forgetTextMeasures();
});
const partsOf = (segmenter: Intl.Segmenter, value: string) =>
  Array.from(segmenter.segment(value), ({ segment }) => segment);

export const lettersOf = (value: string): string[] => partsOf(graphemes, value);

const SPACED_WORD = /\S+(?:\s+\d[\d,.]*(?=\s*(?:·|$)))?\s*(?:·\s+)*|\s+/gu;
const UNSPACED_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

export const flowingWords = (value: string): string[] =>
  (value.match(SPACED_WORD) ?? []).flatMap((word) => (UNSPACED_SCRIPT.test(word) ? partsOf(wordBreaks, word) : [word]));

export const everyWordIsWhole = (value: string, lines: readonly string[]): boolean =>
  lines.length < 2 || partsOf(wordBreaks, value).every((word) => lines.some((line) => line.includes(word.trim())));

function cutToWidth(value: string, style: UiTextStyle, width: number): string {
  const letters = lettersOf(value);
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
  return remembered(wrapped, `${typeKeyOf(style)}|${width}|${most}|${value}`, () =>
    breakLines(value, style, width, most),
  );
}

function breakLines(value: string, style: UiTextStyle, width: number, most: number): string[] {
  const lines: string[] = [];
  let line = "";
  const isTooWide = (piece: string) => textWidth(piece.trimEnd(), style) > width;
  const words = flowingWords(value)
    .flatMap((word) => (isTooWide(word) ? partsOf(wordBreaks, word) : [word]))
    .flatMap((part) => (isTooWide(part) ? lettersOf(part) : [part]));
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
