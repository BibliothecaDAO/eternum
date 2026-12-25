import type { StandingUnit, Spot } from "./foe-block-place";
import type { Rect, Size } from "./map-plate-layout";

interface Room {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const KEY_WAYS = ["right", "left", "above", "below"] as const;
export type KeyWay = (typeof KEY_WAYS)[number];

export interface KeyPlace extends Spot {
  way: KeyWay;
}

const GAP = 4;

const isInside = ({ x, y }: Spot, { width, height }: Size, room: Room): boolean =>
  x >= room.left && x + width <= room.right && y >= room.top && y + height <= room.bottom;

const covered = ({ x, y }: Spot, { width, height }: Size, other: Rect): number =>
  Math.max(0, Math.min(x + width, other.x + other.width) - Math.max(x, other.x)) *
  Math.max(0, Math.min(y + height, other.y + other.height) - Math.max(y, other.y));

const coveredOf = (spot: Spot, size: Size, taken: readonly Rect[]): number =>
  taken.reduce((sum, other) => sum + covered(spot, size, other), 0);

export const placeUnder = (unit: Rect, size: Size, taken: readonly Rect[], room: Room): KeyPlace | null => {
  const spot = { x: unit.x + (unit.width - size.width) / 2, y: unit.y + unit.height + GAP };
  return isInside(spot, size, room) && coveredOf(spot, size, taken) === 0 ? { ...spot, way: "below" } : null;
};

export const placeAround = (
  { foot, halfWidth, above, below }: StandingUnit,
  size: Size,
  taken: readonly Rect[],
  room: Room,
  held?: KeyWay,
): KeyPlace | null => {
  const middle = foot.y + (below - above) / 2 - size.height / 2;
  const centred = Math.max(room.left, Math.min(room.right - size.width, foot.x - size.width / 2));
  const spots: Record<KeyWay, Spot> = {
    right: { x: foot.x + halfWidth + GAP, y: middle },
    left: { x: foot.x - halfWidth - GAP - size.width, y: middle },
    above: { x: centred, y: foot.y - above - GAP - size.height },
    below: { x: centred, y: foot.y + below + GAP },
  };
  const places = KEY_WAYS.filter((way) => isInside(spots[way], size, room)).map((way) => ({
    way,
    spot: spots[way],
    covers: coveredOf(spots[way], size, taken),
  }));
  const best =
    places.find(({ way, covers }) => way === held && covers === 0) ??
    places.toSorted((one, other) => one.covers - other.covers)[0];
  return best ? { ...best.spot, way: best.way } : null;
};
