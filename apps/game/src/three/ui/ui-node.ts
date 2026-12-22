export type UiColor = readonly [red: number, green: number, blue: number, alpha: number];
export type UiInsets = readonly [top: number, right: number, bottom: number, left: number];

export interface UiTextStyle {
  family: string;
  size: number;
  line: number;
  weight: string;
}

export interface UiPaint {
  fill?: UiColor;
  fillTo?: UiColor;
  border?: UiColor;
  borderWidth?: number;
  radius?: number;
  shadow?: number;
}

export interface UiElement {
  tag: "article" | "button" | "div" | "h1" | "h2" | "li" | "ol" | "p" | "section" | "span";
  label?: string;
  attributes?: Readonly<Record<string, string>>;
  press?: () => void;
  steer?: (key: string) => string | null;
  tip?: UiNode;
}

interface UiPlacement {
  key?: string;
  width?: number;
  height?: number;
  grow?: number;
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
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between";
  wrap?: boolean;
  paint?: UiPaint;
  hover?: UiPaint;
  scroll?: { maxHeight?: number };
  pinned?: boolean;
}

export interface UiText extends UiPlacement {
  kind: "text";
  text: string;
  style: UiTextStyle;
  color: UiColor;
  lines?: number;
}

export interface UiImage extends UiPlacement {
  kind: "image";
  url: string;
  width: number;
  height: number;
  radius?: number;
  opacity?: number;
}

export interface UiRing extends UiPlacement {
  kind: "ring";
  width: number;
  height: number;
  thickness: number;
  share: number;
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

export type UiNode = UiBox | UiText | UiImage | UiRing | UiRows;

type BoxOptions = Omit<UiBox, "kind" | "axis" | "children">;
export type UiChildren = readonly (UiNode | null | false | "" | undefined)[];

const present = (children: UiChildren): UiNode[] => children.filter((child): child is UiNode => Boolean(child));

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

export const image = (url: string, size: number, options: Partial<Omit<UiImage, "kind" | "url">> = {}): UiImage => ({
  kind: "image",
  url,
  width: size,
  height: size,
  ...options,
});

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
