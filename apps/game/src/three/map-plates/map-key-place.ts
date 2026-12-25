import type { Spot } from "./foe-block-place";
import type { Rect, Size } from "./map-plate-layout";

interface Room {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const SIDES = ["right", "left", "above", "below"] as const;
type Side = (typeof SIDES)[number];
export type KeyWay = Side | "at-army";

interface KeyPlace extends Spot {
  way: KeyWay;
}

interface KeyGround {
  size: Size;
  taken: readonly Rect[];
  room: Room;
}

const GAP = 4;
const UNDER_FIRST = ["below", "right", "left", "above"] as const satisfies readonly Side[];

const isInside = ({ x, y }: Spot, { size, room }: KeyGround): boolean =>
  x >= room.left && x + size.width <= room.right && y >= room.top && y + size.height <= room.bottom;

const isClear = ({ x, y }: Spot, { size, taken }: KeyGround): boolean =>
  !taken.some(
    (other) =>
      x < other.x + other.width && other.x < x + size.width && y < other.y + other.height && other.y < y + size.height,
  );

const isInTheOpen = ({ y, height }: Rect, { room }: KeyGround): boolean => y < room.bottom && y + height > room.top;

const within = (least: number, wanted: number, most: number): number => Math.max(least, Math.min(most, wanted));

const spotAt = (side: Side, { x, y, width, height }: Rect, { size, room }: KeyGround): Spot => {
  const middle = within(room.top, y + (height - size.height) / 2, room.bottom - size.height);
  const centred = within(room.left, x + (width - size.width) / 2, room.right - size.width);
  const spots: Record<Side, Spot> = {
    right: { x: x + width + GAP, y: middle },
    left: { x: x - GAP - size.width, y: middle },
    above: { x: centred, y: y - GAP - size.height },
    below: { x: centred, y: y + height + GAP },
  };
  return spots[side];
};

const clearSide = (thing: Rect, ground: KeyGround, sides: readonly Side[]): KeyPlace | null => {
  if (!isInTheOpen(thing, ground)) return null;
  for (const way of sides) {
    const spot = spotAt(way, thing, ground);
    if (isInside(spot, ground) && isClear(spot, ground)) return { ...spot, way };
  }
  return null;
};

export const placeAtArmy = (army: Rect, ground: KeyGround): KeyPlace | null => clearSide(army, ground, UNDER_FIRST);

export const placeAtPlace = (
  place: Rect,
  ground: KeyGround,
  { held, army }: { held?: KeyWay; army?: Rect } = {},
): KeyPlace | null => {
  const heldSide = SIDES.filter((side) => side === held);
  const side = clearSide(place, ground, [...heldSide, ...SIDES]);
  if (side || !army) return side;
  const atArmy = placeAtArmy(army, { ...ground, taken: [...ground.taken, place] });
  return atArmy && { ...atArmy, way: "at-army" };
};
