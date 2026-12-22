import { column, type UiBox, type UiColor } from "../ui-node";

interface UiHexagonOptions extends Pick<UiBox, "key"> {
  at: readonly [x: number, y: number];
  radius: number;
  fill: UiColor;
  line: UiColor;
  lineWidth: number;
  dash?: readonly [drawn: number, gap: number];
}

const ROOT_THREE = Math.sqrt(3);

export const hexagon = ({ key, at: [x, y], radius, fill, line, lineWidth, dash }: UiHexagonOptions): UiBox => {
  const width = radius * ROOT_THREE + lineWidth;
  const height = (width * 2) / ROOT_THREE;
  return column([], {
    key,
    width,
    height,
    offset: [x - width / 2, y - height / 2],
    paint: { fill, border: line, borderWidth: lineWidth, borderDash: dash, hexagon: true },
  });
};
