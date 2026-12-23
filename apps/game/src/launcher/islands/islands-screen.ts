import { sharedWords } from "@bibliothecadao/types";

import type { Island } from "@/three/launcher/island-ports";
import type { IslandsPlace } from "@/three/launcher/islands";
import type { PlaceScreen } from "@/three/launcher/place";
import { spinner } from "@/three/ui/parts/spinner";
import { bigButton, outlined, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { AGE_EMBLEM } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failurePlate, type PlaceFailure } from "../place-failure";
import { placeFrame } from "../place-frame";
import type { Purse } from "../use-purse";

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
  open: (path: string) => void;
}

type SignAt = IslandsPlace["signAt"];

export const ISLANDS = ["frontier", "blitz", "eternum"] as const satisfies readonly Island[];

const EDGE = 8;
const FOOT = 24;
const HEAD = 72;
const ROW_GAP = 6;
const HEADING_GAP = 8;
const EMBLEM = 28;
const RING = 32;
const LIST = {
  phone: { rowHeight: 54, rowsInSight: 2.5 },
  desktop: { rowHeight: 60, width: 340 },
} as const;

const gameRow = ({ key, name, state }: IslandGame, { picked, pick }: IslandsFacts, height: number): UiBox => {
  const isPicked = key === picked?.key;
  return panel({
    key,
    face: "button",
    height,
    justify: "center",
    pad: [0, 16, 0, 16],
    chosen: isPicked,
    press: () => pick(key),
    voice: "click",
    attributes: { "data-row": "", "aria-pressed": String(isPicked) },
    body: [
      text(name, TYPE.strong, isPicked ? TONE.gold : TONE.ink, { lines: 1 }),
      state !== undefined && text(state, TYPE.label, TONE.muted, { lines: 1 }),
    ],
  });
};

const heading = (island: Island): UiBox =>
  row(
    [
      image(AGE_EMBLEM[island], EMBLEM),
      text(sharedWords.gameModeNames[island], outlined(TYPE.title), TONE.ink, { lines: 1, element: { tag: "h2" } }),
    ],
    { key: `${island}-heading`, gap: HEADING_GAP, align: "center", pad: [0, 0, 0, EDGE] },
  );

const gamesList = (games: IslandGames, facts: IslandsFacts, screen: PlaceScreen, room: number): UiBox => {
  const { rowHeight } = LIST[screen.phone ? "phone" : "desktop"];
  const inSight = screen.phone
    ? LIST.phone.rowsInSight * rowHeight + Math.floor(LIST.phone.rowsInSight) * ROW_GAP + EMBLEM + HEADING_GAP
    : room;
  const lines = ISLANDS.filter((island) => games[island].length > 0).flatMap((island) => [
    heading(island),
    ...games[island].map((game) => gameRow(game, facts, rowHeight)),
  ]);
  return column(lines, {
    width: screen.phone ? screen.width - 2 * EDGE : LIST.desktop.width,
    gap: ROW_GAP,
    scroll: { maxHeight: Math.min(inSight, room) },
  });
};

const closedSign = (island: Island): UiBox =>
  column(
    [
      text(sharedWords.gameModeNames[island], outlined(TYPE.heading), TONE.muted, { lines: 1 }),
      text(words.launcherIslands.closed, outlined(TYPE.label), TONE.muted, { lines: 1 }),
    ],
    { key: island, align: "center" },
  );

const within = (at: number, size: number, least: number, most: number): number =>
  Math.max(least, Math.min(at, most - size));

const standAt = (node: UiBox, [x, y]: readonly [number, number], { width }: PlaceScreen, lowest: number): UiBox => {
  const size = sizeWithin(node, width);
  const left = within(x - size.width / 2, size.width, EDGE, width - EDGE);
  const top = within(y - size.height / 2, size.height, HEAD, lowest);
  return { ...node, offset: [left, top] };
};

const listOnFrontier = (games: IslandGames, facts: IslandsFacts, screen: PlaceScreen, signAt: SignAt, lowest: number) =>
  standAt(
    gamesList(games, facts, screen, lowest - HEAD),
    screen.phone ? [screen.width / 2, lowest] : signAt("frontier", screen),
    screen,
    lowest,
  );

const entryButton = ({ word, href, press }: IslandEntry, screen: PlaceScreen): UiBox =>
  bigButton({ word, href, press }, screen);

const notYet = (screen: PlaceScreen): UiBox =>
  bigButton({ word: words.app.enter, press: null, disabled: true }, screen);

const waitingRing = (): UiBox =>
  column([spinner(TONE.ink, RING)], {
    element: { tag: "div", label: words.launcherHome.games, attributes: { role: "status" } },
  });

const isAnyOpen = (games: IslandGames): boolean => ISLANDS.some((island) => games[island].length > 0);

export const islandsScreen = (facts: IslandsFacts, screen: PlaceScreen, signAt: SignAt): UiBox => {
  const { width, height } = screen;
  const { games, picked, failure } = facts;
  const foot = column(
    [
      failure && failurePlate(failure),
      games === null && failure === null && waitingRing(),
      picked && (picked.entry ? entryButton(picked.entry, screen) : notYet(screen)),
    ],
    { gap: 12, align: "center" },
  );
  const lowest = height - FOOT - sizeWithin(foot, width).height - EDGE;
  const onTheIslands = games && [
    ...ISLANDS.filter((island) => games[island].length === 0).map((island) =>
      standAt(closedSign(island), signAt(island, screen), screen, lowest),
    ),
    isAnyOpen(games) && listOnFrontier(games, facts, screen, signAt, lowest),
  ];
  return placeFrame(
    {
      title: words.launcherHome.games,
      purse: facts.purse,
      open: facts.open,
      body: stack(
        [
          ...(onTheIslands ?? []),
          stack([foot], { width, height, pad: [0, 0, FOOT, 0], align: "end", justify: "center" }),
        ],
        { width, height },
      ),
    },
    screen,
  );
};
