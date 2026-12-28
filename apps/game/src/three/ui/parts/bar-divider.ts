import { stack, type UiBox, type UiColor, withAlpha } from "../ui-node";

export const barDivider = (goldTone: UiColor, x: number, middle: number, halfHeight: number): UiBox =>
  stack([], {
    key: `line-${x}`,
    width: 1,
    height: halfHeight * 2,
    offset: [x - 0.5, middle - halfHeight],
    paint: { fill: withAlpha(goldTone, 0.3) },
    untouched: true,
  });
