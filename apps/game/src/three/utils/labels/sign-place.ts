import type { Rect, Size } from "../../map-plates/map-plate-layout";
import { FINGER_PRESS } from "../../ui/ui-look";
import { PAGE_INSET } from "./hud-clearance";

type Point = Pick<Rect, "x" | "y">;
export type SignPlace = Point & { points: "up" | "down" | "left" | "right" };

type Room = { width: number; top: number; bottom: number };
const hold = (start: number, lower: number, upper: number) =>
  Math.round(Math.max(lower + PAGE_INSET, Math.min(start, upper - PAGE_INSET)));

export function signRect(anchor: Point, place: SignPlace, size: Size, page: Room): Rect {
  return {
    x: hold(anchor.x + place.x - size.width / 2, 0, page.width - size.width),
    y: hold(anchor.y + place.y - size.height / 2, page.top, page.bottom - size.height),
    ...size,
  };
}

export function overlap(a: Rect, b: Rect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width) * Math.max(0, height);
}

export function placeSign(
  anchor: Point,
  lift: number,
  size: Size,
  page: Room,
  buildings: readonly Point[],
  hud: readonly Rect[],
): SignPlace & { clear: boolean } {
  const across = lift + (size.width - size.height) / 2;
  const choices: SignPlace[] = [
    { points: "down", x: 0, y: -lift },
    { points: "up", x: 0, y: lift },
    { points: "right", x: -across, y: 0 },
    { points: "left", x: across, y: 0 },
  ];
  const touches = [anchor, ...buildings].map(({ x, y }) => ({
    x: x - FINGER_PRESS / 2,
    y: y - FINGER_PRESS / 2,
    width: FINGER_PRESS,
    height: FINGER_PRESS,
  }));
  let best = choices[0]!;
  let fewest = Infinity;
  let least = Infinity;
  let hasClearSide = false;
  for (const choice of choices) {
    const sign = signRect(anchor, choice, size, page);
    const covered = buildings.filter(
      ({ x, y }) => x >= sign.x && x <= sign.x + sign.width && y >= sign.y && y <= sign.y + sign.height,
    ).length;
    const overHud = hud.reduce((sum, rect) => sum + overlap(sign, rect), 0);
    const clear = !covered && !overHud;
    if (hasClearSide && !clear) continue;
    const cost = touches.reduce((sum, rect) => sum + overlap(sign, rect), overHud);
    if (!cost) return { ...choice, clear };
    if ((clear && !hasClearSide) || covered < fewest || (covered === fewest && cost < least)) {
      hasClearSide = clear;
      fewest = covered;
      best = choice;
      least = cost;
    }
  }
  return { ...best, clear: hasClearSide };
}
