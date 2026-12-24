import { aspectName } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import type { TowerFoot } from "@/three/launcher/season";
import type { TowersRoom } from "@/three/launcher/season-stand";
import { outlined, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { PLATE_LETTERS } from "@/three/ui/ui-look";
import { column, image, row, text, type UiBox, type UiChildren, type UiTextStyle } from "@/three/ui/ui-node";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { AspectCardData } from "@/ui/features/frontier/aspect/aspect-status-model";

import { placeMeasures, type PlaceRoom } from "../place-frame";
import type { SeasonRace } from "./season-screen";

export interface RaceDoors {
  openBoard: (aspect: SeasonRace["board"]) => void;
  openPast: (() => void) | null;
  openPrizes: () => void;
  openResult: () => void;
}

export type FeetIn = (room: TowersRoom | null) => readonly TowerFoot[];

interface RaceAtRest {
  race: SeasonRace;
  feetIn: FeetIn;
  place: string | null;
  prize: string | null;
}

const GAP = 6;
const STATUS = { width: 250, height: 44 } as const;
const STATUS_OVER = { ...STATUS, width: 300 } as const;
const ASPECT = {
  phone: { emblem: 30, gap: 10, inRow: 2, height: 54 },
  desktop: { emblem: 38, gap: 10, inRow: 4, height: 62 },
} as const;
const UNDER_FOOT = { phone: 10, shortPhone: 3, desktop: 28 } as const;
const SHORT_ROOM = 500;
const NARROW_PLATE = { under: 172, emblem: 24, gap: 6 } as const;
const NARROW_PLATE_LONG = { emblem: 22, gap: 4 } as const;
const LONG_PROGRESS = 100_000;
const ASPECT_PLATE_WIDTH = 226;
const FOOT = { height: 56, width: 270 } as const;
const ARROW = 16;
const WINNER = 34;
const BESIDE_STATUS = 16;
const STATUS_WITH_WINNER = 50;
const STATUS_WITH_START = 62;
const START_LINES_WIDTH = 470;

const layoutOf = ({ phone }: PlaceScreen) => (phone ? "phone" : "desktop");

const underFootIn = ({ phone }: PlaceScreen, { top, foot }: PlaceRoom): number => {
  if (!phone) return UNDER_FOOT.desktop;
  return foot - top < SHORT_ROOM ? UNDER_FOOT.shortPhone : UNDER_FOOT.phone;
};

const howToWin = ({ cards }: SeasonRace) =>
  [words.seasonBoard.firstTo(cards[0]!.finishHeight), words.seasonBoard.raise] as const;

const startLines = (race: SeasonRace): UiBox => {
  return column(
    [
      text(words.seasonBoard.begins, outlined(TYPE.heading), TONE.gold, { lines: 1, align: "center" }),
      ...howToWin(race).map((line) => text(line, outlined(TYPE.strong), TONE.ink, { lines: 1, align: "center" })),
    ],
    {
      width: START_LINES_WIDTH,
      align: "center",
      gap: 4,
      element: { tag: "div", attributes: { "data-race-begins": "" } },
    },
  );
};

interface StatusFace {
  said: readonly { line: string; letters: UiTextStyle; tone: typeof TONE.ink; fact: string }[];
  status: UiTextStyle;
  width: number;
  height: number;
}

const statusFaceOf = (race: SeasonRace, screen: PlaceScreen): StatusFace => {
  const { name, line: small, state } = PLATE_LETTERS.phone;
  if (screen.phone && race.begins) {
    const [goal, how] = howToWin(race);
    return {
      said: [
        { line: goal, letters: small, tone: TONE.gold, fact: "data-race-begins" },
        { line: how, letters: small, tone: TONE.ink, fact: "data-race-begins" },
      ],
      status: name,
      width: screen.width - placeMeasures(true).side * 2,
      height: STATUS_WITH_START,
    };
  }
  if (screen.phone && race.outcome)
    return {
      said: [{ line: race.outcome.line, letters: state, tone: TONE.gold, fact: "data-outcome" }],
      status: TYPE.strong,
      width: STATUS_OVER.width,
      height: STATUS_WITH_WINNER,
    };
  return { said: [], status: TYPE.strong, ...(race.over ? STATUS_OVER : STATUS) };
};

const seasonStatus = (race: SeasonRace, openPast: RaceDoors["openPast"], screen: PlaceScreen): UiBox => {
  const facts = { "data-season-race": "" };
  const { said, status, width, height } = statusFaceOf(race, screen);
  const lines = (letters: (style: UiTextStyle) => UiTextStyle) =>
    column(
      [
        text(race.status, letters(status), TONE.ink, { lines: 1 }),
        ...said.map(({ line, letters: style, tone, fact }) =>
          row([text(line, letters(style), tone, { lines: 1 })], {
            element: { tag: "div", attributes: { [fact]: "" } },
          }),
        ),
      ],
      { align: openPast === null ? "start" : "center" },
    );
  if (openPast === null) return row([lines(outlined)], { element: { tag: "div", attributes: facts } });
  return panel({
    width,
    height,
    face: "button",
    justify: "center",
    align: "center",
    label: [race.status, ...said.map(({ line }) => line), words.season.pastSeasons].join(", "),
    press: openPast,
    voice: "click",
    attributes: facts,
    body: [
      row([lines((style) => style), image(iconUrl("chevron-down"), ARROW)], {
        gap: 8,
        align: "center",
      }),
    ],
  });
};

const outcomeLine = ({ line, aspect }: NonNullable<SeasonRace["outcome"]>, width: number): UiBox =>
  row(
    [
      aspect !== null && image(iconUrl(aspectMeaning(aspect), 128), WINNER),
      text(line, outlined(TYPE.heading), TONE.gold, { lines: 2, shrink: true }),
    ],
    { width, gap: 8, align: "center", element: { tag: "div", attributes: { "data-outcome": "" } } },
  );

const winnerLine = (
  outcome: NonNullable<SeasonRace["outcome"]>,
  { side, inside, top }: { side: number; inside: number; top: number },
): UiBox => {
  const { width, height } = STATUS_OVER;
  const beside = width + BESIDE_STATUS;
  return { ...outcomeLine(outcome, inside - beside), height, offset: [side + beside, top] };
};

interface PlateRoom {
  width: number;
  isLong: boolean;
  screen: PlaceScreen;
}

const aspectPlate = (card: AspectCardData, { width, isLong, screen }: PlateRoom, open: () => void): UiBox => {
  const layout = ASPECT[layoutOf(screen)];
  const narrow = isLong ? NARROW_PLATE_LONG : NARROW_PLATE;
  const { emblem, gap } = width < NARROW_PLATE.under ? narrow : layout;
  const sign = image(iconUrl(aspectMeaning(card.aspectId), 128), emblem);
  const called = aspectName(card.aspectId);
  const phoneProgress = isLong ? PLATE_LETTERS.phone.line : PLATE_LETTERS.phone.state;
  const progressType = screen.phone ? phoneProgress : TYPE.strong;
  const ink = card.own ? TONE.good : TONE.ink;
  const name = text(card.own ? `${called} · ${words.app.you}` : called, PLATE_LETTERS[layoutOf(screen)].state, ink, {
    lines: 1,
  });
  return panel({
    face: "button",
    width,
    height: layout.height,
    align: "center",
    justify: "center",
    label: `${called}, ${words.aspectPage.height(card.height, card.finishHeight)}`,
    press: open,
    voice: "click",
    attributes: {
      "data-aspect-id": String(card.aspectId),
      "data-height": String(card.height),
      ...(card.own && { "data-own": "" }),
    },
    body: [
      row(
        [sign, column([name, text(words.seasonBoard.progress(card.height), progressType, TONE.gold, { lines: 1 })])],
        { gap, align: "center" },
      ),
    ],
  });
};

interface FootRoom {
  width: number;
  phone: boolean;
}

const footPlate = (figure: string | null, word: string, { width, phone }: FootRoom, press: () => void): UiBox =>
  panel({
    face: "button",
    width,
    height: FOOT.height,
    align: "center",
    justify: "center",
    label: [figure, word].filter(Boolean).join(" "),
    press,
    voice: "click",
    body: [
      column(
        [
          figure !== null && text(figure, PLATE_LETTERS.desktop.name, TONE.gold, { lines: 1 }),
          text(word, figure === null ? TYPE.strong : PLATE_LETTERS[phone ? "phone" : "desktop"].line, TONE.ink, {
            lines: 1,
          }),
        ],
        { align: "center" },
      ),
    ],
  });

const finishedPlates = ({ race }: RaceAtRest, doors: RaceDoors, room: FootRoom): UiChildren => [
  race.result && footPlate(null, words.recap.season, room, doors.openResult),
  footPlate(null, words.season.gloryLeaderboard, room, () => doors.openBoard(0)),
];

const placePlate = ({ race, place }: RaceAtRest, doors: RaceDoors, room: FootRoom): UiBox =>
  race.seeSeason
    ? footPlate(null, words.seasonReward.seeSeason, room, race.seeSeason)
    : footPlate(room.phone ? place : null, words.season.gloryLeaderboard, room, () => doors.openBoard(0));

const runningPlates = (rest: RaceAtRest, doors: RaceDoors, room: FootRoom): UiChildren => [
  placePlate(rest, doors, room),
  rest.prize !== null && footPlate(rest.prize, words.prizes.title, room, doors.openPrizes),
];

const footPlates = (rest: RaceAtRest, doors: RaceDoors, inside: number, phone: boolean): UiBox => {
  const room = { width: phone ? (inside - GAP) / 2 : FOOT.width, phone };
  const { outcome, seeSeason } = rest.race;
  const plates = outcome && !seeSeason ? finishedPlates(rest, doors, room) : runningPlates(rest, doors, room);
  return row(plates, { gap: GAP });
};

const aspectPlates = (
  { race }: RaceAtRest,
  feet: readonly TowerFoot[],
  doors: RaceDoors,
  screen: PlaceScreen,
  { side, inside, lowest, underFoot }: { side: number; inside: number; lowest: number; underFoot: number },
): UiBox[] => {
  const { inRow, height } = ASPECT[layoutOf(screen)];
  const isUnderTowers = feet.length === race.cards.length;
  const share = (inside - GAP * (inRow - 1)) / inRow;
  const width = isUnderTowers && !screen.phone ? ASPECT_PLATE_WIDTH : share;
  const isLong = race.cards.some(({ height: progress }) => progress >= LONG_PROGRESS);
  const lastRow = Math.ceil(race.cards.length / inRow) - 1;
  const inColumn = (column: number) => side + column * (width + GAP);
  const underTower = ({ x, y }: TowerFoot) =>
    [screen.phone ? inColumn(x < screen.width / 2 ? 0 : 1) : x - width / 2, Math.min(y + underFoot, lowest)] as const;
  const atTheFoot = (index: number) =>
    [inColumn(index % inRow), lowest - (lastRow - Math.floor(index / inRow)) * (height + GAP)] as const;
  return race.cards.map((card, index) => {
    const foot = isUnderTowers && feet.find(({ aspectId }) => aspectId === card.aspectId);
    return {
      ...aspectPlate(card, { width, isLong, screen }, () => doors.openBoard(card.aspectId)),
      offset: foot ? underTower(foot) : atTheFoot(index),
    };
  });
};

export const raceAtRest = (rest: RaceAtRest, doors: RaceDoors, screen: PlaceScreen, room: PlaceRoom): UiChildren => {
  const { race } = rest;
  const { top, foot } = room;
  const { side } = placeMeasures(screen.phone);
  const inside = screen.width - side * 2;
  const footTop = foot - FOOT.height;
  const lowest = footTop - GAP - ASPECT[layoutOf(screen)].height;
  const atFoot = footPlates(rest, doors, inside, screen.phone);
  const status = seasonStatus(race, doors.openPast, screen);
  const { height } = ASPECT[layoutOf(screen)];
  const underFoot = underFootIn(screen, room);
  const feet = rest.feetIn(
    screen.phone
      ? {
          head: top + sizeWithin(status, inside).height,
          foot: lowest - underFoot,
          betweenRows: underFoot + height,
        }
      : null,
  );
  return [
    { ...status, offset: [side, top] },
    !screen.phone && race.begins && { ...startLines(race), offset: [(screen.width - START_LINES_WIDTH) / 2, top] },
    !screen.phone && race.outcome && winnerLine(race.outcome, { side, inside, top }),
    ...aspectPlates(rest, feet, doors, screen, { side, inside, lowest, underFoot }),
    row([atFoot], { width: screen.width, justify: "center", offset: [0, footTop] }),
  ];
};
