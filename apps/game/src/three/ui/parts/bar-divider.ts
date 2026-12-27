import { stack, type UiBox, type UiColor, withAlpha } from "../ui-node";
const LINE = { width: 1.5, strength: 0.6 } as const;
export const barDivider = (goldTone: UiColor, x: number, middle: number, halfHeight: number): UiBox => {
  const half = (key: string, y: number, fill: UiColor, fillTo: UiColor) =>
    stack([], { key, width: LINE.width, height: halfHeight, offset: [0, y], paint: { fill, fillTo } });
  const [gold, clear] = [withAlpha(goldTone, LINE.strength), withAlpha(goldTone, 0)];
  return stack([half("rising", 0, clear, gold), half("falling", halfHeight, gold, clear)], {
    key: `line-${x}`,
    width: LINE.width,
    height: halfHeight * 2,
    offset: [x - LINE.width / 2, middle - halfHeight],
    untouched: true,
  });
};
