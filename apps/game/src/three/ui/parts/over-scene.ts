import type { UiLook } from "../ui-look";
import { colorOf, column, text, type UiBox, type UiColor, type UiText, type UiTextStyle, withAlpha } from "../ui-node";

const SHADE = { top: colorOf("#1b1420"), foot: colorOf("#120a06") };
const INK = colorOf("#120a06");
const PLUM = colorOf("#1d0f3d");
const LILAC = colorOf("#cdb4ff");
const TITLE = { phone: 44, desktop: 62 };
const NARROW = { width: 380, less: 4 };

export const overSceneOf = ({ type, tone }: UiLook) => {
  const shade = (width: number, height: number, from: "top" | "foot", power: number): UiBox => {
    const dark = withAlpha(SHADE[from], power);
    const clear = withAlpha(SHADE[from], 0);
    return column([], {
      width,
      height,
      silent: true,
      paint: from === "top" ? { fill: dark, fillTo: clear } : { fill: clear, fillTo: dark },
    });
  };

  const outlined = <Style extends object>(style: Style, color: UiColor = INK) => ({
    ...style,
    glow: [
      { color, radius: 2 },
      { color, radius: 5, y: 2 },
    ],
  });

  const placeTitle = (line: string, width: number): UiText => {
    const style: UiTextStyle =
      width < NARROW.width ? { ...type.title, size: type.title.size - NARROW.less } : type.title;
    return text(line, outlined(style), tone.gold, { lines: 1, shrink: true, element: { tag: "h1" } });
  };

  const bigTitle = (line: string, { phone, tint }: { phone: boolean; tint: "gold" | "lilac" }): UiText => {
    const size = phone ? TITLE.phone : TITLE.desktop;
    const style = { ...type.place, size, line: Math.round(size * 1.1), spacing: 2 };
    const [fill, edge] = tint === "gold" ? [tone.gold, INK] : [LILAC, PLUM];
    return text(line.toUpperCase(), outlined(style, edge), fill, { lines: 1, element: { tag: "h1" } });
  };

  return { shade, outlined, placeTitle, bigTitle };
};
