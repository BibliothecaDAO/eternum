import { isCoarsePointer } from "@/utils/pointer";
import type { UiRendered } from "./ui-tile";

export type UiColor = readonly [red: number, green: number, blue: number, alpha: number];
export type UiInsets = readonly [top: number, right: number, bottom: number, left: number];

export interface UiTextStyle {
  family: string;
  size: number;
  leastLetter?: number;
  line: number;
  weight: string;
  spacing?: number;
  glow?: readonly UiGlow[];
}

export interface UiGlow {
  color: UiColor;
  radius: number;
  x?: number;
  y?: number;
}

export interface UiInk {
  paper?: UiColor;
  icons?: UiColor;
  swaps: readonly (readonly [written: UiColor, shown: UiColor])[];
  edges: readonly UiGlow[];
}

export interface UiPaint {
  fill?: UiColor;
  fillTo?: UiColor;
  fillAcross?: boolean;
  border?: UiColor;
  borderWidth?: number;
  borderDash?: readonly [drawn: number, gap: number];
  radius?: number;
  hexagon?: boolean;
  focusRim?: UiRendered;
  rendered?: UiRendered;
  sinks?: number;
  letters?: UiInk;
  pressed?: Omit<UiPaint, "pressed">;
  glow?: { color: UiColor; radius: number };
}

interface UiLayer {
  modal: boolean;
  close?: () => void;
  back?: () => void;
  closesOutside?: boolean;
}

export type UiVoice = "click" | "tab" | "on" | "off" | "play";

export type UiPress = (() => unknown) | null;

export interface UiElement {
  tag: "a" | "article" | "button" | "div" | "h1" | "h2" | "input" | "li" | "ol" | "p" | "section" | "span" | "ul";
  label?: string;
  attributes?: Readonly<Record<string, string>>;
  press?: () => unknown;
  voice?: UiVoice;
  href?: string;
  steer?: (key: string) => string | null;
  tip?: UiNode | string;
  focusWhen?: string;
  showWhen?: string;
  layer?: UiLayer;
  dragDown?: () => void;
  drag?: () => (across: number, down: number) => void;
  wheel?: (down: number) => void;
}

export interface UiClosing {
  label: string;
  close: () => void;
}

export interface UiMove {
  x: number;
  y: number;
  scale: number;
  strength?: number;
}

interface UiPlacement {
  key?: string;
  width?: number;
  height?: number;
  grow?: number;
  growsFromItself?: boolean;
  shrink?: boolean;
  offset?: readonly [x: number, y: number];
  element?: UiElement;
  silent?: boolean;
}

export interface UiBox extends UiPlacement {
  kind: "box";
  axis: "row" | "column" | "stack";
  children: readonly UiNode[];
  gap?: number;
  pad?: UiInsets;
  leastSidePad?: number;
  squeezed?: UiBox;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between";
  wrap?: boolean;
  burning?: boolean;
  paint?: UiPaint;
  hover?: UiPaint;
  maxHeight?: number;
  scroll?: {
    across?: boolean;
    maxHeight?: number;
    stands?: UiStanding;
    latest?: { nearOldest?: () => void; moved?: (atLatest: boolean) => void };
  };
  pinned?: boolean;
  fieldWithLine?: boolean;
  view?: () => UiMove | null;
  clipped?: boolean;
  untouched?: boolean;
  comesWhole?: string;
  runsOut?: number;
  action?: boolean;
  sent?: UiBox;
  leastPress?: number;
  lifts?: boolean;
  pointedInside?: boolean;
  whenPointed?: boolean;
}

export interface UiText extends UiPlacement {
  leastSize?: number;
  leastBrokenSize?: number;
  kind: "text";
  text: string;
  style: UiTextStyle;
  color: UiColor;
  lines?: number;
  align?: "start" | "center" | "end";
  writtenByPlayer?: boolean;
}

export interface UiImage extends UiPlacement {
  kind: "image";
  url: string;
  width: number;
  height: number;
  radius?: number;
  cut?: number;
  opacity?: number;
  bright?: number;
  fill?: boolean;
  focus?: readonly [across: number, down: number];
  grey?: boolean;
  sign?: boolean;
}

export interface UiRing extends UiPlacement {
  kind: "ring";
  width: number;
  height: number;
  thickness: number;
  share: number;
  turns?: boolean;
  color: UiColor;
  track: UiColor;
}

export interface UiRows extends UiPlacement {
  kind: "rows";
  count: number;
  rowHeight: number;
  inView: number;
  pinnedRow: number | null;
  rowAt: (index: number) => UiNode;
}

export interface UiInput extends UiPlacement {
  kind: "input";
  value: string;
  style: UiTextStyle;
  color: UiColor;
  placeholder?: { text: string; color: UiColor };
  align?: "start" | "center" | "end";
  pad?: UiInsets;
  paint?: UiPaint;
  hover?: UiPaint;
  focus?: UiPaint;
  unseen?: boolean;
  onType: (text: string, caret: number) => void;
  onCaret?: (caret: number) => void;
  onKey?: (key: string) => boolean;
  holds?: (typed: string) => boolean;
}

export interface UiSlider extends UiPlacement {
  kind: "slider";
  value: number;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  thumb: number;
  thumbTall?: number;
  fill: UiColor;
  rest: UiColor;
  thumbFace: UiPaint;
  onSlide: (value: number) => void;
}

export type UiNode = UiBox | UiText | UiImage | UiRing | UiRows | UiInput | UiSlider;

type BoxOptions = Omit<UiBox, "kind" | "axis" | "children">;
export type UiChildren = readonly (UiNode | null | false | "" | undefined)[];

const present = (children: UiChildren): UiNode[] =>
  children.flatMap((child, place) => (child ? [placeKept(child, place, children)] : []));

const placeKept = (child: UiNode, place: number, children: UiChildren): UiNode =>
  child.key === undefined && children.slice(0, place).some((before) => !before)
    ? { ...child, key: String(place) }
    : child;

const boxOf =
  (axis: UiBox["axis"]) =>
  (children: UiChildren, options: BoxOptions = {}): UiBox => ({
    kind: "box",
    axis,
    children: present(children),
    ...options,
  });

export const row = boxOf("row");
export const column = boxOf("column");
export const stack = boxOf("stack");

export const text = (
  value: string,
  style: UiTextStyle,
  color: UiColor,
  options: Omit<UiText, "kind" | "text" | "style" | "color"> = {},
): UiText => ({ kind: "text", text: value, style, color, ...options });

export const unseen = (words: string, style: UiTextStyle): UiText =>
  text(words, style, [0, 0, 0, 0], { width: 0, lines: 1 });

export const slider = (options: Omit<UiSlider, "kind">): UiSlider => ({ kind: "slider", ...options });

export const image = (url: string, size: number, options: Partial<Omit<UiImage, "kind" | "url">> = {}): UiImage => ({
  kind: "image",
  url,
  width: size,
  height: size,
  ...options,
});

export const input = ({ style, ...options }: Omit<UiInput, "kind">): UiInput => ({
  kind: "input",
  ...options,
  style: isCoarsePointer() && style.size < 16 ? { ...style, size: 16 } : style,
});

export interface UiStanding {
  at: number;
  moved: (offset: number) => void;
}

export const rowsOf = (options: Omit<UiRows, "kind">): UiRows => ({ kind: "rows", ...options });

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const CHANNELS = /^(?:rgba?\()?\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[/,]\s*([\d.]+))?\s*\)?$/;

export function colorOf(value: string, alpha = 1): UiColor {
  const hex = HEX.exec(value);
  if (hex) return [parseInt(hex[1]!, 16) / 255, parseInt(hex[2]!, 16) / 255, parseInt(hex[3]!, 16) / 255, alpha];
  const channels = CHANNELS.exec(value.trim());
  if (!channels) throw new Error(`The interface cannot read the colour ${value}`);
  const [, red, green, blue, own] = channels;
  return [Number(red) / 255, Number(green) / 255, Number(blue) / 255, alpha * Number(own ?? 1)];
}

export const blend = (from: UiColor, to: UiColor, share: number): UiColor => [
  from[0] + (to[0] - from[0]) * share,
  from[1] + (to[1] - from[1]) * share,
  from[2] + (to[2] - from[2]) * share,
  from[3] + (to[3] - from[3]) * share,
];

const isSameTone = (one: UiColor, other: UiColor): boolean =>
  one[0] === other[0] && one[1] === other[1] && one[2] === other[2];

export const inkedOn = (color: UiColor, ink: UiInk | null): UiColor => {
  const shown = ink?.swaps.find(([written]) => isSameTone(written, color))?.[1];
  return shown ? withAlpha(shown, shown[3] * color[3]) : color;
};

export const fainter = <Color extends UiColor | undefined>(color: Color, strength: number): Color =>
  (color && withAlpha(color, color[3] * strength)) as Color;

export const withAlpha = ([red, green, blue]: UiColor, alpha: number): UiColor => [red, green, blue, alpha];
