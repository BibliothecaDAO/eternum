export interface UiBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const drawnPixels = ({ width, height, ratio }: { width: number; height: number; ratio: number }) => ({
  right: Math.floor(width * ratio),
  bottom: Math.floor(height * ratio),
});

const MOST_AREAS = 4;
const ONE_MORE_DRAWING = 4_000;

export function areasOf(changed: readonly UiBounds[]): UiBounds[] {
  const areas: UiBounds[] = [];
  for (const bounds of changed) {
    const joined = areas.findIndex((area) => isCheaperTogether(area, bounds));
    if (joined === -1) areas.push(bounds);
    else areas[joined] = around(areas[joined]!, bounds);
  }
  return areas.length > MOST_AREAS ? [areas.reduce(around)] : areas;
}

const isCheaperTogether = (one: UiBounds, other: UiBounds) =>
  surfaceOf(around(one, other)) <= surfaceOf(one) + surfaceOf(other) + ONE_MORE_DRAWING;

const surfaceOf = ({ left, top, right, bottom }: UiBounds) => (right - left) * (bottom - top);

const around = (one: UiBounds, other: UiBounds): UiBounds => ({
  left: Math.min(one.left, other.left),
  top: Math.min(one.top, other.top),
  right: Math.max(one.right, other.right),
  bottom: Math.max(one.bottom, other.bottom),
});
