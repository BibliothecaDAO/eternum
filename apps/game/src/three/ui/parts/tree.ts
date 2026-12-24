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

interface TreeCard<Card = (width: number) => UiNode> {
  key: string;
  rank: string;
  lane: string;
  card: Card;
}

type LaidCard = TreeCard<UiNode>;

export interface TreeLink {
  from: string;
  to: string;
  state: LinkState;
}

export interface TreeOptions {
  width: number;
  ranks: readonly TreeRank[];
  lanes: readonly string[];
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

const SPACE = { between: 6, beside: 6, within: 10, edge: 6 } as const;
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

  const cellHeight = (cards: readonly LaidCard[], width: number, within: number): number =>
    sum(cards.map(({ card }) => heightWithin(card, width))) + within * Math.max(0, cards.length - 1);

  const cardsFrom = (
    cards: readonly LaidCard[],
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

  const cardWidthOf = ({ width, lanes }: TreeOptions): number =>
    (width - 2 * SPACE.edge - SPACE.beside * (lanes.length - 1)) / lanes.length;

  const standingOf = (options: TreeOptions, cards: readonly LaidCard[]): Standing => {
    const { width, ranks, lanes } = options;
    const { between, beside, within, edge } = SPACE;
    const cell = cardWidthOf(options);
    const places = new Map<string, Place>();
    const behind: UiNode[] = [];
    let y = 0;
    for (const { key, head, state } of ranks) {
      const mine = cards.filter(({ rank }) => rank === key);
      if (mine.length === 0) continue;
      const inLane = lanes.map((lane) => mine.filter((card) => card.lane === lane));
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

  return (options: TreeOptions): UiBox => {
    const laid = options.cards.map((each) => ({ ...each, card: each.card(cardWidthOf(options)) }));
    const { height, cards, behind } = standingOf(options, laid);
    const placeOf = (key: string): Place => {
      const place = cards.get(key);
      if (!place) throw new Error(`The tree has no card ${key}`);
      return place;
    };
    return stack(
      [
        ...behind,
        ...options.links.map(({ from, to, state }) => line(placeOf(from), placeOf(to), state)),
        ...laid.map(({ key, card }) => at(card, placeOf(key), key)),
      ],
      { width: options.width, height },
    );
  };
};
