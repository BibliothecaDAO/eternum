import { TONE, TYPE } from "@/three/ui/ui-kit";
import { colorOf, column, text, type UiBox, type UiColor, type UiText, withAlpha } from "@/three/ui/ui-node";

const SHADE = { top: colorOf("#1b1420"), foot: colorOf("#120a06") };
const INK = colorOf("#120a06");
const PLUM = colorOf("#1d0f3d");
const LILAC = colorOf("#cdb4ff");
const TITLE = { phone: 44, desktop: 62 };

export const shade = (width: number, height: number, from: "top" | "foot", power: number): UiBox => {
  const dark = withAlpha(SHADE[from], power);
  const clear = withAlpha(SHADE[from], 0);
  return column([], {
    width,
    height,
    silent: true,
    paint: from === "top" ? { fill: dark, fillTo: clear } : { fill: clear, fillTo: dark },
  });
};

export const outlined = <Style extends object>(style: Style, color: UiColor = INK) => ({
  ...style,
  glow: [
    { color, radius: 2 },
    { color, radius: 5, y: 2 },
  ],
});

export const bigTitle = (line: string, { phone, tint }: { phone: boolean; tint: "gold" | "lilac" }): UiText => {
  const size = phone ? TITLE.phone : TITLE.desktop;
  const style = { ...TYPE.place, size, line: Math.round(size * 1.1), spacing: 2 };
  const [fill, edge] = tint === "gold" ? [TONE.gold, INK] : [LILAC, PLUM];
  return text(line.toUpperCase(), outlined(style, edge), fill, { lines: 1, element: { tag: "h1" } });
};
