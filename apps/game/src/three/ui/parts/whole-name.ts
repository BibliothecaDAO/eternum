import { titled, type UiLook } from "../ui-look";
import { column, text, type UiBox, type UiColor, type UiElement, type UiTextStyle } from "../ui-node";
import { textWidth } from "../ui-type";

export interface WholeNameOptions {
  name: string;
  room: number;
  most: number;
  air?: number;
  tint: UiColor;
  titled?: boolean;
  onOneLine?: boolean;
  element?: UiElement;
}

export const LEAST = 12;
const LINE_SHARE = 1.3;

const sized = (style: UiTextStyle, size: number) => ({ ...style, size, line: Math.round(size * LINE_SHARE) });

export const smallestNameWidth = ({ type }: UiLook, name: string): number =>
  Math.ceil(textWidth(name, sized(type.strong, LEAST)));

export const wholeNameOf =
  ({ type }: UiLook) =>
  ({
    name,
    room,
    most,
    air = 0,
    tint,
    titled: isTitled = false,
    onOneLine = false,
    element,
  }: WholeNameOptions): UiBox => {
    const downFrom = (style: UiTextStyle) =>
      Array.from({ length: most - LEAST + 1 }, (_, less) => sized(style, most - less));
    const fitting = [...(isTitled ? downFrom(titled(type.strong)) : []), ...downFrom(type.strong)].find(
      (style) => textWidth(name, style) <= room - air,
    );
    const lines = fitting || onOneLine ? [name] : inTwo(name);
    const widest = Math.max(...lines.map((line) => textWidth(line, sized(type.strong, LEAST))));
    const inTheRoom = onOneLine ? LEAST : Math.min(LEAST, (LEAST * room) / (widest + 1));
    const style = fitting ?? sized(type.strong, inTheRoom);
    return column(
      lines.map((line) => text(line, style, tint, { lines: 1, shrink: true, writtenByPlayer: true })),
      { width: room, pad: onOneLine ? [0, air, 0, 0] : undefined, element },
    );
  };

const inTwo = (name: string): string[] => {
  const middle = name.length / 2;
  const breaks = Array.from(name.matchAll(/[ _-]/g), ({ index }) => index + 1);
  const nearest = breaks.toSorted((one, other) => Math.abs(one - middle) - Math.abs(other - middle))[0];
  const cut = nearest ?? Math.ceil(middle);
  return [name.slice(0, cut).trimEnd(), name.slice(cut)];
};
