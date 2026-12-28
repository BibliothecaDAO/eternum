import type { Spot } from "./foe-block-place";
import type { Rect, Size } from "./map-plate-layout";

interface KeyGround {
  size: Size;
  taken: readonly Rect[];
  room: { left: number; top: number; right: number; bottom: number };
}

const GAP = 4;

const within = (least: number, wanted: number, most: number): number => Math.max(least, Math.min(most, wanted));

const shared = (from: number, to: number, otherFrom: number, otherTo: number): number =>
  Math.max(0, Math.min(to, otherTo) - Math.max(from, otherFrom));

const covered = ({ x, y }: Spot, { width, height }: Size, others: readonly Rect[]): number =>
  others.reduce(
    (sum, other) =>
      sum +
      shared(x, x + width, other.x, other.x + other.width) * shared(y, y + height, other.y, other.y + other.height),
    0,
  );

export const placeAtArmy = (army: Rect, { size, taken, room }: KeyGround): Spot | null => {
  const isInTheOpen =
    army.y < room.bottom && army.y + army.height > room.top && army.x < room.right && army.x + army.width > room.left;
  if (!isInTheOpen) return null;
  const middle = army.y + (army.height - size.height) / 2;
  const centre = army.x + (army.width - size.width) / 2;
  const underFirst: readonly Spot[] = [
    { x: centre, y: army.y + army.height + GAP },
    { x: army.x + army.width + GAP, y: middle },
    { x: army.x - GAP - size.width, y: middle },
    { x: centre, y: army.y - GAP - size.height },
  ];
  const [best] = underFirst
    .map(({ x, y }) => ({
      x: within(room.left, x, room.right - size.width),
      y: within(room.top, y, room.bottom - size.height),
    }))
    .map((spot) => ({ spot, covers: covered(spot, size, [army, ...taken]) }))
    .toSorted((one, other) => one.covers - other.covers);
  return best!.spot;
};
