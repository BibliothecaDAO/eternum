import type { UiLook } from "../ui-look";
import { heightWithin } from "../ui-layout";
import { column, image, stack, type UiBox, type UiColor, type UiNode, type UiPaint, withAlpha } from "../ui-node";
import { cssOf, drawnUrl } from "./drawn";

type LinkState = "done" | "ready" | "locked";

interface TreeRank {
  key: string;
  head: UiNode;
  state?: "own" | "locked";
}

interface TreeLane {
  key: string;
  head: UiNode;
}

interface TreeCard {
  key: string;
  rank: string;
  lane: string;
  card: UiNode;
}

export interface TreeLink {
  from: string;
  to: string;
  state: LinkState;
}

export interface TreeOptions {
  direction: "down" | "across";
  width: number;
  ranks: readonly TreeRank[];
  lanes: readonly TreeLane[];
  lanesHead?: UiNode;
  cards: readonly TreeCard[];
  links: readonly TreeLink[];
}

interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Standing {
  height: number;
  cards: ReadonlyMap<string, Place>;
  behind: readonly UiNode[];
}

const SPACE = {
  down: { between: 6, beside: 6, within: 10, edge: 6 },
  across: { between: 32, beside: 0, within: 10, edge: 10 },
} as const;
const LANE_HEAD = 148;
const RANK_GAP = 8;
const LINK_ROOM = 6;
const DOT = 4;
const LINKS = {
  done: { width: 2.5, dash: "none", dot: true, opacity: 1 },
  ready: { width: 2.5, dash: "6 5", dot: true, opacity: 1 },
  locked: { width: 1.75, dash: "5 5", dot: false, opacity: 0.6 },
} as const satisfies Record<LinkState, { width: number; dash: string; dot: boolean; opacity: number }>;

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

const at = (node: UiNode, { x, y, width, height }: Place, key?: string): UiBox =>
  column([node], { key, width, height, offset: [x, y], align: "stretch" });

export const treeOf = ({ tone, radius }: UiLook) => {
  const inks: Readonly<Record<LinkState, UiColor>> = { done: tone.gold, ready: tone.good, locked: tone.lineStrong };

  const groundOf = (state: TreeRank["state"]): UiPaint => ({
    fill: state === "own" ? withAlpha(tone.gold, 0.05) : withAlpha(tone.well, state === "locked" ? 0.55 : 0),
    border: state === "own" ? withAlpha(tone.gold, 0.28) : tone.divider,
    borderWidth: 1,
    radius: radius.control,
  });

  const line = (from: Place, to: Place, state: LinkState): UiNode => {
    const beside = to.x >= from.x + from.width;
    const start = beside
      ? [from.x + from.width, from.y + from.height / 2]
      : [from.x + from.width / 2, from.y + from.height];
    const end = beside ? [to.x, to.y + to.height / 2] : [to.x + to.width / 2, to.y];
    const left = Math.min(start[0]!, end[0]!) - LINK_ROOM;
    const top = Math.min(start[1]!, end[1]!) - LINK_ROOM;
    const width = Math.abs(end[0]! - start[0]!) + 2 * LINK_ROOM;
    const height = Math.abs(end[1]! - start[1]!) + 2 * LINK_ROOM;
    const [x1, y1, x2, y2] = [start[0]! - left, start[1]! - top, end[0]! - left, end[1]! - top];
    const [midX, midY] = [(x1 + x2) / 2, (y1 + y2) / 2];
    const bend = beside ? `${midX} ${y1}, ${midX} ${y2}` : `${x1} ${midY}, ${x2} ${midY}`;
    const { width: thick, dash, dot, opacity } = LINKS[state];
    const ink = cssOf(inks[state]);
    const path = `<path d='M ${x1} ${y1} C ${bend}, ${x2} ${y2}' fill='none' stroke='${ink}' stroke-width='${thick}' stroke-linecap='round' stroke-dasharray='${dash}'/>`;
    const middle = dot ? `<circle cx='${midX}' cy='${midY}' r='${DOT}' fill='${ink}'/>` : "";
    return { ...image(drawnUrl(width, height, path + middle), width, { height, opacity }), offset: [left, top] };
  };

  const cellHeight = (cards: readonly TreeCard[], width: number, within: number): number =>
    sum(cards.map(({ card }) => heightWithin(card, width))) + within * Math.max(0, cards.length - 1);

  const cardsFrom = (
    cards: readonly TreeCard[],
    { x, y, width }: Omit<Place, "height">,
    within: number,
  ): [string, Place][] => {
    let next = y;
    return cards.map(({ key, card }) => {
      const height = heightWithin(card, width);
      const place = { x, y: next, width, height };
      next += height + within;
      return [key, place];
    });
  };

  const ranksDown = ({ width, ranks, lanes, cards }: TreeOptions): Standing => {
    const { between, beside, within, edge } = SPACE.down;
    const cell = (width - 2 * edge - beside * (lanes.length - 1)) / lanes.length;
    const places = new Map<string, Place>();
    const behind: UiNode[] = [];
    let y = 0;
    for (const { key, head, state } of ranks) {
      const mine = cards.filter(({ rank }) => rank === key);
      if (mine.length === 0) continue;
      const inLane = lanes.map((lane) => mine.filter((card) => card.lane === lane.key));
      const headHeight = heightWithin(head, width - 2 * edge);
      const top = y + edge + headHeight + between;
      const tallest = Math.max(...inLane.map((held) => cellHeight(held, cell, within)));
      const height = top + tallest + edge - y;
      behind.push(at(column([], { grow: 1, paint: groundOf(state) }), { x: 0, y, width, height }));
      behind.push(at(head, { x: edge, y: y + edge, width: width - 2 * edge, height: headHeight }));
      inLane.forEach((held, index) => {
        const x = edge + index * (cell + beside);
        for (const [card, place] of cardsFrom(held, { x, y: top, width: cell }, within)) places.set(card, place);
      });
      y += height + RANK_GAP;
    }
    return { height: Math.max(0, y - RANK_GAP), cards: places, behind };
  };

  const ranksAcross = ({ width, ranks, lanes, lanesHead, cards }: TreeOptions): Standing => {
    const { between, within, edge } = SPACE.across;
    const across = (width - LANE_HEAD) / ranks.length;
    const cell = across - between;
    const headHeight = Math.max(...ranks.map(({ head }) => heightWithin(head, cell)));
    const places = new Map<string, Place>();
    const heads: UiNode[] = ranks.map(({ head }, index) =>
      at(head, { x: LANE_HEAD + index * across + between / 2, y: 0, width: cell, height: headHeight }),
    );
    if (lanesHead) heads.push(at(lanesHead, { x: 0, y: 0, width: LANE_HEAD, height: headHeight }));
    let y = headHeight;
    for (const { key, head } of lanes) {
      const mine = cards.filter(({ lane }) => lane === key);
      if (mine.length === 0) continue;
      const inRank = ranks.map((rank) => mine.filter((card) => card.rank === rank.key));
      const headTall = heightWithin(head, LANE_HEAD);
      const tallest = Math.max(headTall, ...inRank.map((held) => cellHeight(held, cell, within)));
      const height = tallest + 2 * edge;
      heads.push(at(head, { x: 0, y: y + (height - headTall) / 2, width: LANE_HEAD, height: headTall }));
      inRank.forEach((held, index) => {
        const x = LANE_HEAD + index * across + between / 2;
        const top = y + (height - cellHeight(held, cell, within)) / 2;
        for (const [card, place] of cardsFrom(held, { x, y: top, width: cell }, within)) places.set(card, place);
      });
      y += height;
    }
    const grounds = ranks.map(({ state }, index) =>
      at(column([], { grow: 1, paint: groundOf(state) }), {
        x: LANE_HEAD + index * across,
        y: 0,
        width: across,
        height: y,
      }),
    );
    return { height: y, cards: places, behind: [...grounds, ...heads] };
  };

  return (options: TreeOptions): UiBox => {
    const { height, cards, behind } = options.direction === "down" ? ranksDown(options) : ranksAcross(options);
    const placeOf = (key: string): Place => {
      const place = cards.get(key);
      if (!place) throw new Error(`The tree has no card ${key}`);
      return place;
    };
    return stack(
      [
        ...behind,
        ...options.links.map(({ from, to, state }) => line(placeOf(from), placeOf(to), state)),
        ...options.cards.map(({ key, card }) => at(card, placeOf(key), key)),
      ],
      { width: options.width, height },
    );
  };
};
