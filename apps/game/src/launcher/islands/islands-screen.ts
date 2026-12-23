import { sharedWords } from "@bibliothecadao/types";

import type { Island } from "@/three/launcher/island-ports";
import type { IslandsPlace } from "@/three/launcher/islands";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigButton, button, card, listRow, panel } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, stack, type UiBox } from "@/three/ui/ui-node";
import { AGE_EMBLEM } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failurePlate, type PlaceFailure } from "../place-failure";
import { placeFrame } from "../place-frame";
import type { Purse } from "../use-purse";

export interface PlainSign {
  line: string;
  open: boolean;
}

export interface IslandGame {
  key: string;
  name: string;
  state: string;
  entry: Omit<IslandEntry, "note"> | null;
}

export type IslandSign = PlainSign | { games: readonly IslandGame[] };

export const CLOSED: PlainSign = { line: words.launcherIslands.closed, open: false };

export interface IslandEntry {
  word: string;
  note: string;
  href?: string;
  press: () => void;
}

export interface IslandsFacts {
  signs: Readonly<Record<Island, IslandSign>>;
  chosen: Island;
  choose: (island: Island) => void;
  enter: IslandEntry | null;
  failure: PlaceFailure | null;
  purse: Purse | null;
  open: (path: string) => void;
}

const FAR_TO_NEAR = ["eternum", "blitz", "frontier"] as const satisfies readonly Island[];
const FOOT = 24;
const EDGE = 8;
const HEAD = 64;
const GAMES_WIDTH = 368;
const ROWS_PAD = [0, 10, 14, 10] as const;

const gamesPlate = (island: Island, games: readonly IslandGame[], width: number, tallest: number): UiBox => {
  const first = games.find(({ entry }) => entry !== null);
  const rowOf = ({ key, name, state, entry }: IslandGame) => {
    const word = entry?.word ?? words.app.enter;
    return listRow({
      key,
      title: name,
      detail: state,
      controls: [
        button(word, entry?.press ?? null, {
          kind: key === first?.key ? "primary" : "secondary",
          href: entry?.href,
          disabled: entry === null,
          spoken: `${word}, ${name}`,
        }),
      ],
    });
  };
  const plate = (rows: UiBox) =>
    column(
      [
        panel({
          title: sharedWords.gameModeNames[island],
          iconUrl: AGE_EMBLEM[island],
          body: [column([rows], { pad: ROWS_PAD })],
          flush: true,
        }),
      ],
      {
        key: island,
        width: Math.min(GAMES_WIDTH, width - 2 * EDGE),
      },
    );
  const headHeight = sizeWithin(plate(column([])), width).height;
  return plate(column(games.map(rowOf), { gap: 8, scroll: { maxHeight: tallest - headHeight } }));
};

const plainSign = (island: Island, { line, open }: PlainSign, { chosen, choose }: IslandsFacts): UiBox => {
  const name = sharedWords.gameModeNames[island];
  return card({
    key: island,
    pictureAt: "plaque",
    pictureUrl: AGE_EMBLEM[island],
    title: name,
    line,
    label: open ? `${name}, ${line}` : undefined,
    state: open ? "plain" : "locked",
    chosen: open && chosen === island,
    press: open ? () => choose(island) : undefined,
  });
};

interface Standing {
  sign: UiBox;
  left: number;
  right: number;
  foot: number;
}

const islandSign = (
  island: Island,
  facts: IslandsFacts,
  screen: PlaceScreen,
  signAt: IslandsPlace["signAt"],
  lowest: number,
  behind: readonly Standing[],
): Standing => {
  const shown = facts.signs[island];
  const [x, y] = signAt(island, screen);
  const stand = (sign: UiBox): Standing => {
    const size = sizeWithin(sign, screen.width);
    const left = Math.min(Math.max(x - size.width / 2, EDGE), screen.width - size.width - EDGE);
    const top = Math.min(y - size.height / 2, lowest - size.height);
    return { sign: { ...sign, offset: [left, top] }, left, right: left + size.width, foot: top + size.height };
  };
  if (!("games" in shown)) return stand(plainSign(island, shown, facts));
  const { left, right } = stand(gamesPlate(island, shown.games, screen.width, screen.height));
  const above = behind.filter((other) => other.left < right && other.right > left).map(({ foot }) => foot);
  const highest = Math.max(HEAD, ...above) + EDGE;
  return stand(gamesPlate(island, shown.games, screen.width, lowest - highest));
};

export const islandsScreen = (facts: IslandsFacts, screen: PlaceScreen, signAt: IslandsPlace["signAt"]): UiBox => {
  const { width, height } = screen;
  const { enter, failure } = facts;
  const foot = column([failure && failurePlate(failure), enter && bigButton(enter, screen)], {
    gap: 12,
    align: "center",
  });
  const lowest = height - FOOT - sizeWithin(foot, width).height - EDGE;
  const standing = FAR_TO_NEAR.reduce<readonly Standing[]>(
    (behind, island) => [...behind, islandSign(island, facts, screen, signAt, lowest, behind)],
    [],
  );
  return placeFrame(
    {
      title: words.launcherHome.games,
      purse: facts.purse,
      open: facts.open,
      body: stack(
        [
          ...standing.map(({ sign }) => sign),
          stack([foot], { width, height, pad: [0, 0, FOOT, 0], align: "end", justify: "center" }),
        ],
        { width, height },
      ),
    },
    screen,
  );
};
