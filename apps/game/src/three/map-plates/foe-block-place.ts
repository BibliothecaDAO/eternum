export interface Spot {
  x: number;
  y: number;
}

export interface Piece {
  width: number;
  height: number;
}

export interface StandingUnit {
  foot: Spot;
  halfWidth: number;
  above: number;
  below: number;
}

export interface FoeBlockAsk {
  own: StandingUnit;
  foe: StandingUnit;
  line: Piece;
  key: Piece;
  tag: Piece;
  ownTag: Piece;
  others: readonly StandingUnit[];
  held?: number;
  room: { left: number; top: number; right: number; bottom: number };
}

export type FoeBlockWay = "above" | "beside" | "below";

export interface FoeBlockPlace {
  way: FoeBlockWay;
  choice: number;
  isClear: boolean;
  ownTagIsClear: boolean;
  line: Spot;
  key: Spot;
  tag: Spot;
  ownTag: Spot;
}

type Placed = Omit<FoeBlockPlace, "choice" | "isClear" | "ownTag" | "ownTagIsClear">;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const GAP = 4;
const POINT = 8;

const boxOf = ({ x, y }: Spot, { width, height }: Piece): Box => ({
  left: x,
  top: y,
  right: x + width,
  bottom: y + height,
});

const standsAt = ({ foot, halfWidth, above, below }: StandingUnit): Box => ({
  left: foot.x - halfWidth,
  top: foot.y - above,
  right: foot.x + halfWidth,
  bottom: foot.y + below,
});

const covers = (one: Box, other: Box): boolean =>
  one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;

const isInside = (box: Box, room: Box): boolean =>
  box.left >= room.left && box.right <= room.right && box.top >= room.top && box.bottom <= room.bottom;

const heldWithin = (left: number, width: number, room: Box): number =>
  Math.max(room.left, Math.min(room.right - width, left));

const centred = (x: number, { width }: Piece, room: Box): number => heldWithin(x - width / 2, width, room);

const stackedFrom = (top: number, ask: FoeBlockAsk, order: readonly ("line" | "key" | "tag")[]) => {
  const at = { line: top, key: top, tag: top };
  let y = top;
  for (const name of order) {
    at[name] = y;
    y += ask[name].height + GAP;
  }
  return at;
};

const tallOf = ({ line, key, tag }: FoeBlockAsk): number => line.height + key.height + tag.height + 2 * GAP;

const overFoe = (ask: FoeBlockAsk, way: "above" | "below"): Placed => {
  const { foe, line, key, tag, room } = ask;
  const stands = standsAt(foe);
  const at =
    way === "above"
      ? stackedFrom(stands.top - POINT - tallOf(ask), ask, ["line", "key", "tag"])
      : stackedFrom(stands.bottom + POINT, ask, ["tag", "key", "line"]);
  const spot = (piece: Piece, y: number): Spot => ({ x: centred(foe.foot.x, piece, room), y });
  return { way, line: spot(line, at.line), key: spot(key, at.key), tag: spot(tag, at.tag) };
};

const keyAtFoe = (ask: FoeBlockAsk, way: "above" | "below"): Placed & { isTogether: boolean } => {
  const { own, foe, line, key, tag, room } = ask;
  const stands = standsAt(foe);
  const tagTop = way === "above" ? stands.top - POINT - tag.height : stands.bottom + POINT;
  const keyTop = way === "above" ? tagTop - GAP - key.height : tagTop + tag.height + GAP;
  const keyAt = { x: centred(foe.foot.x, key, room), y: keyTop };
  const isToTheRight = own.foot.x > foe.foot.x;
  const lineX = isToTheRight ? keyAt.x + key.width + GAP : keyAt.x - GAP - line.width;
  const besideKey = { x: lineX, y: keyAt.y + (key.height - line.height) / 2 };
  const fitsBesideKey = lineX >= room.left && lineX + line.width <= room.right;
  return {
    way,
    isTogether: fitsBesideKey,
    line: fitsBesideKey
      ? besideKey
      : {
          x: centred(foe.foot.x, line, room),
          y: way === "above" ? stands.bottom + POINT : stands.top - POINT - line.height,
        },
    key: keyAt,
    tag: { x: centred(foe.foot.x, tag, room), y: tagTop },
  };
};

const coveredBy = (one: Box, other: Box): number =>
  Math.max(0, Math.min(one.right, other.right) - Math.max(one.left, other.left)) *
  Math.max(0, Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top));

const LINE_FIRST = ["line", "key", "tag"] as const;
const KEY_FIRST = ["key", "tag", "line"] as const;

const besideFoe = (ask: FoeBlockAsk, side: -1 | 1, order: typeof LINE_FIRST | typeof KEY_FIRST): Placed => {
  const { own, foe, line, key, tag, room } = ask;
  const stands = standsAt(foe);
  const army = standsAt(own);
  const tall = tallOf(ask);
  const free =
    order === LINE_FIRST
      ? room
      : { ...room, top: army.bottom <= foe.foot.y ? Math.max(room.top, army.bottom) : room.top };
  const middle = (stands.top + stands.bottom) / 2;
  const at = stackedFrom(Math.max(free.top, Math.min(free.bottom - tall, middle - tall / 2)), ask, order);
  const edge = side > 0 ? stands.right + POINT : stands.left - POINT;
  const spot = (piece: Piece, y: number): Spot => ({ x: side > 0 ? edge : edge - piece.width, y });
  const isWide = line.width > (side > 0 ? room.right - edge : edge - room.left);
  const held = side > 0 ? room.right - line.width : room.left;
  const clearOfFoe =
    order === LINE_FIRST ? Math.min(at.line, stands.top - GAP - line.height) : Math.max(at.line, stands.bottom + GAP);
  return {
    way: "beside",
    line: isWide ? { x: held, y: clearOfFoe } : spot(line, at.line),
    key: spot(key, at.key),
    tag: spot(tag, at.tag),
  };
};

const OWN_TAG_SLIDES = [0, 12, 24, 36, 48, 60] as const;

const ownTagBeside = (ask: FoeBlockAsk, block: Placed): { ownTag: Spot; ownTagIsClear: boolean } => {
  const { own, foe, ownTag, room } = ask;
  const army = standsAt(own);
  const away = foe.foot.x < own.foot.x ? 1 : -1;
  const taken = [
    ...(["line", "key", "tag"] as const).map((name) => boxOf(block[name], ask[name])),
    standsAt(foe),
    army,
  ];
  const under = army.bottom + 1;
  const over = army.top - 1 - ownTag.height;
  const spots = [under, over].flatMap((y) =>
    OWN_TAG_SLIDES.map((slide): Spot => ({ x: centred(own.foot.x + away * slide, ownTag, room), y })),
  );
  const clear = spots.find((spot) => {
    const box = boxOf(spot, ownTag);
    return isInside(box, room) && !taken.some((each) => covers(box, each));
  });
  return { ownTag: clear ?? spots[0]!, ownTagIsClear: clear !== undefined };
};

export const placeFoeBlock = (ask: FoeBlockAsk): FoeBlockPlace => {
  const units = [standsAt(ask.own), standsAt(ask.foe)];
  const isClear = (place: Placed): boolean =>
    (["line", "key", "tag"] as const)
      .map((name) => boxOf(place[name], ask[name]))
      .every((box) => isInside(box, ask.room) && !units.some((unit) => covers(box, unit)));
  const away = ask.foe.foot.x < ask.own.foot.x ? -1 : 1;
  const toward = away > 0 ? -1 : 1;
  const { isTogether, ...keyFirst } = keyAtFoe(ask, "above");
  const { isTogether: isTogetherBelow, ...keyUnder } = keyAtFoe(ask, "below");
  const over = overFoe(ask, "above");
  const ways = [
    ...(isTogether ? [keyFirst, over] : [over, keyFirst]),
    besideFoe(ask, away, LINE_FIRST),
    besideFoe(ask, away, KEY_FIRST),
    ...(isTogetherBelow ? [keyUnder, overFoe(ask, "below")] : [overFoe(ask, "below"), keyUnder]),
    besideFoe(ask, toward, KEY_FIRST),
    besideFoe(ask, toward, LINE_FIRST),
  ];
  const others = ask.others.map(standsAt);
  const coveredOthers = (place: Placed): number =>
    (["line", "key", "tag"] as const)
      .map((name) => boxOf(place[name], ask[name]))
      .reduce((sum, box) => sum + others.reduce((part, other) => part + coveredBy(box, other), 0), 0);
  const choices = ways.map((place, choice) => ({ place, choice })).filter(({ place }) => isClear(place));
  const best =
    choices.find(({ choice }) => choice === ask.held) ??
    choices.toSorted((one, other) => coveredOthers(one.place) - coveredOthers(other.place))[0];
  if (best) return { ...best.place, ...ownTagBeside(ask, best.place), choice: best.choice, isClear: true };
  const inRoom = ways.findIndex((place) => isInside(boxOf(place.key, ask.key), ask.room));
  const choice = inRoom < 0 ? ways.length - 1 : inRoom;
  const place = ways[choice]!;
  return { ...place, ...ownTagBeside(ask, place), choice, isClear: false };
};
