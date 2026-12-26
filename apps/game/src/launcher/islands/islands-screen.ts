import { sharedWords } from "@bibliothecadao/types";

import type { Island } from "@/three/launcher/island-ports";
import type { IslandsPlace } from "@/three/launcher/islands";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigButton, loadingRows, outlined, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { PLATE_LETTERS } from "@/three/ui/ui-look";
import { column, image, row, text, type UiBox, type UiChildren, type UiTextStyle } from "@/three/ui/ui-node";
import { AGE_EMBLEM } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failurePlate, type PlaceFailure } from "../place-failure";
import { type PlaceDoors, placeOnBar } from "../place-frame";
import type { Purse } from "../use-purse";
import { heightOfWholeRows } from "../whole-rows";

export interface IslandEntry {
  word: string;
  href?: string;
  press: () => void;
}

export interface IslandGame {
  key: string;
  name: string;
  state?: string;
  entry: IslandEntry | null;
}

export type IslandGames = Readonly<Record<Island, readonly IslandGame[]>>;

export interface IslandsFacts {
  games: IslandGames | null;
  picked: IslandGame | null;
  pick: (key: string) => void;
  failure: PlaceFailure | null;
  purse: Purse | null;
  ways: PlaceDoors;
}

type SignAt = IslandsPlace["signAt"];

export const ISLANDS = ["frontier", "blitz", "eternum"] as const satisfies readonly Island[];

const EDGE = 8;
const ROW_GAP = 6;
const HEADING_GAP = 8;
const ENTER_GAP = 10;
const EMBLEM = 28;
const LIST = {
  phone: {
    rowHeight: 54,
    rowsInSight: 3,
    rowsInShortRoom: 2,
    near: TYPE.place,
    far: TYPE.placeFar,
    letters: PLATE_LETTERS.phone,
  },
  desktop: {
    rowHeight: 60,
    width: 340,
    rowsInSight: 5,
    rowsInShortRoom: 5,
    near: TYPE.placeNear,
    far: TYPE.heading,
    letters: PLATE_LETTERS.desktop,
  },
} as const;
const SHORT_ROOM = 600;
const ROW_PAD = [0, 26, 0, 28] as const;
const BESIDE_ROWS = 12;
const RIM = 4;

const listAt = ({ phone }: PlaceScreen) => LIST[phone ? "phone" : "desktop"];
const listWidth = ({ phone, width }: PlaceScreen): number => (phone ? width - 2 * EDGE : LIST.desktop.width);

const gameRow = ({ key, name, state }: IslandGame, { picked, pick }: IslandsFacts, screen: PlaceScreen): UiBox => {
  const { rowHeight, letters } = listAt(screen);
  const isPicked = key === picked?.key;
  return panel({
    key,
    face: "button",
    height: rowHeight,
    justify: "center",
    pad: ROW_PAD,
    chosen: isPicked,
    press: () => pick(key),
    voice: "click",
    attributes: { "data-row": "", "aria-pressed": String(isPicked) },
    body: [
      text(name, letters.name, isPicked ? TONE.gold : TONE.ink, { lines: 1 }),
      state !== undefined && text(state, letters.line, TONE.muted, { lines: 1 }),
    ],
  });
};

const heading = (island: Island, letters: UiTextStyle): UiBox =>
  row(
    [
      image(AGE_EMBLEM[island], EMBLEM),
      text(sharedWords.gameModeNames[island], outlined(letters), TONE.ink, {
        lines: 1,
        element: { tag: "h2" },
      }),
    ],
    { key: `${island}-heading`, gap: HEADING_GAP, align: "center", pad: [0, 0, 0, EDGE] },
  );

interface ListLine {
  node: UiBox;
  isGame: boolean;
}

const linesInSight = (lines: readonly ListLine[], games: number): readonly UiBox[] => {
  const last = lines.filter(({ isGame }) => isGame)[games - 1];
  const inSight = last ? lines.slice(0, lines.indexOf(last) + 1) : lines;
  return inSight.map(({ node }) => node);
};

const gamesList = (games: IslandGames, facts: IslandsFacts, screen: PlaceScreen, room: number): UiBox => {
  const { rowsInSight, rowsInShortRoom, near } = listAt(screen);
  const width = listWidth(screen);
  const lines: ListLine[] = ISLANDS.filter((island) => games[island].length > 0).flatMap((island) => [
    { node: heading(island, near), isGame: false },
    ...games[island].map((game) => ({ node: gameRow(game, facts, screen), isGame: true })),
  ]);
  const inSight = linesInSight(lines, room < SHORT_ROOM ? rowsInShortRoom : rowsInSight);
  return column(
    lines.map(({ node }) => node),
    {
      width,
      gap: ROW_GAP,
      pad: [0, BESIDE_ROWS, RIM, RIM],
      scroll: {
        maxHeight:
          heightOfWholeRows(inSight, { width: width - BESIDE_ROWS - RIM, gap: ROW_GAP, room: room - RIM }) + RIM,
      },
    },
  );
};

const enterButton = ({ entry }: IslandGame, screen: PlaceScreen): UiBox =>
  bigButton(entry ?? { word: words.app.enter, press: null, disabled: true }, screen);

const gamesAndEnter = (
  games: IslandGames,
  picked: IslandGame,
  facts: IslandsFacts,
  screen: PlaceScreen,
  room: number,
): UiBox => {
  const enter = enterButton(picked, screen);
  const roomForList = room - sizeWithin(enter, screen.width).height - ENTER_GAP;
  return column([gamesList(games, facts, screen, roomForList), enter], { gap: ENTER_GAP, align: "center" });
};

const closedSign = (island: Island, { far, letters }: ReturnType<typeof listAt>): UiBox =>
  column(
    [
      text(sharedWords.gameModeNames[island], outlined(far), TONE.ink, { lines: 1 }),
      text(words.launcherIslands.closed, outlined(letters.state), TONE.muted, { lines: 1 }),
    ],
    { key: island, align: "center" },
  );

const within = (at: number, size: number, least: number, most: number): number =>
  Math.max(least, Math.min(at, most - size));

interface Room {
  width: number;
  top: number;
  foot: number;
}

const standAt = (node: UiBox, [x, y]: readonly [number, number], { width, top: highest, foot }: Room): UiBox => {
  const size = sizeWithin(node, width);
  const left = within(x - size.width / 2, size.width, EDGE, width - EDGE);
  const top = within(y - size.height / 2, size.height, highest, foot);
  return { ...node, offset: [left, top] };
};

const onTheIslands = (facts: IslandsFacts, screen: PlaceScreen, signAt: SignAt, room: Room): UiChildren => {
  const { games, picked, failure } = facts;
  const middle = [room.width / 2, (room.top + room.foot) / 2] as const;
  const failed = failure && column([failurePlate(failure)], { key: "failure", width: listWidth(screen) });
  if (games === null) return [standAt(failed ?? loadingRows(words.launcherHome.games, "ring"), middle, room)];
  const clear = failed ? { ...room, top: room.top + sizeWithin(failed, room.width).height + ROW_GAP } : room;
  const closed = ISLANDS.filter((island) => games[island].length === 0);
  const listSpot = screen.phone ? ([room.width / 2, room.foot] as const) : signAt("frontier", screen);
  return [
    ...closed.map((island) => standAt(closedSign(island, listAt(screen)), signAt(island, screen), clear)),
    picked && standAt(gamesAndEnter(games, picked, facts, screen, clear.foot - clear.top), listSpot, clear),
    failed && standAt(failed, [room.width / 2, room.top], room),
  ];
};

export const islandsScreen = (facts: IslandsFacts, screen: PlaceScreen, signAt: SignAt): UiBox =>
  placeOnBar(
    {
      ways: facts.ways,
      purse: facts.purse,
      body: (room) => onTheIslands(facts, screen, signAt, { ...room, width: screen.width }),
    },
    screen,
  );
