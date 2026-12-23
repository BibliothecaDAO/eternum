import { aspectName } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import type { TowerFoot } from "@/three/launcher/season";
import { outlined, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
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

interface RaceAtRest {
  race: SeasonRace;
  feet: readonly TowerFoot[];
  place: string | null;
  prize: string | null;
}

const GAP = 6;
const STATUS = { phone: { width: 250, height: 44 }, desktop: { width: 290, height: 44 } } as const;
const ASPECT = {
  phone: { emblem: 30, gap: 10, underFoot: 10, inRow: 2 },
  desktop: { emblem: 38, gap: 10, underFoot: 28, inRow: 4 },
} as const;
const NARROW_PLATE = { under: 172, emblem: 24, gap: 6 } as const;
const ASPECT_PLATE = { width: 226, height: 62 } as const;
const FOOT = { height: 56, width: 270 } as const;
const ARROW = 16;
const WINNER = 34;
const BESIDE_STATUS = 16;

const layoutOf = ({ phone }: PlaceScreen) => (phone ? "phone" : "desktop");

const seasonStatus = (race: SeasonRace, openPast: RaceDoors["openPast"], screen: PlaceScreen): UiBox => {
  const facts = { "data-season-race": "" };
  if (openPast === null)
    return row([text(race.status, outlined(TYPE.strong), TONE.ink, { lines: 1 })], {
      element: { tag: "div", attributes: facts },
    });
  return panel({
    ...STATUS[layoutOf(screen)],
    face: "button",
    justify: "center",
    align: "center",
    label: `${race.status}, ${words.season.pastSeasons}`,
    press: openPast,
    voice: "click",
    attributes: facts,
    body: [
      row([text(race.status, TYPE.strong, TONE.ink, { lines: 1 }), image(iconUrl("chevron-down"), ARROW)], {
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
  { phone }: PlaceScreen,
  { side, inside, top }: { side: number; inside: number; top: number },
): UiBox => {
  const { width, height } = STATUS[phone ? "phone" : "desktop"];
  if (phone) return { ...outcomeLine(outcome, inside), offset: [side, top + height + GAP] };
  const beside = width + BESIDE_STATUS;
  return { ...outcomeLine(outcome, inside - beside), height, offset: [side + beside, top] };
};

const aspectPlate = (card: AspectCardData, width: number, screen: PlaceScreen, open: () => void): UiBox => {
  const { emblem, gap } = width < NARROW_PLATE.under ? NARROW_PLATE : ASPECT[layoutOf(screen)];
  const sign = image(iconUrl(aspectMeaning(card.aspectId), 128), emblem);
  const called = aspectName(card.aspectId);
  const progressType = screen.phone ? TYPE.labelStrong : TYPE.strong;
  const ink = card.own ? TONE.good : TONE.ink;
  const name = text(card.own ? `${called} · ${words.app.you}` : called, TYPE.label, ink, { lines: 1 });
  return panel({
    face: "button",
    width,
    height: ASPECT_PLATE.height,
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

const footPlate = (figure: string | null, word: string, width: number, press: () => void): UiBox =>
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
          figure !== null && text(figure, TYPE.strong, TONE.gold, { lines: 1 }),
          text(word, figure === null ? TYPE.strong : TYPE.plateLine, TONE.ink, { lines: 1 }),
        ],
        { align: "center" },
      ),
    ],
  });

const finishedPlates = ({ race }: RaceAtRest, doors: RaceDoors, width: number): UiChildren => [
  race.result && footPlate(null, words.recap.season, width, doors.openResult),
  footPlate(null, words.season.gloryLeaderboard, width, () => doors.openBoard(0)),
];

const placePlate = ({ race, place }: RaceAtRest, doors: RaceDoors, width: number, phone: boolean): UiBox =>
  race.seeSeason
    ? footPlate(null, words.seasonReward.seeSeason, width, race.seeSeason)
    : footPlate(phone ? place : null, words.season.gloryLeaderboard, width, () => doors.openBoard(0));

const runningPlates = (rest: RaceAtRest, doors: RaceDoors, width: number, phone: boolean): UiChildren => [
  placePlate(rest, doors, width, phone),
  rest.prize !== null && footPlate(rest.prize, words.prizes.title, width, doors.openPrizes),
];

const footPlates = (rest: RaceAtRest, doors: RaceDoors, inside: number, phone: boolean): UiBox => {
  const width = phone ? (inside - GAP) / 2 : FOOT.width;
  const { outcome, seeSeason } = rest.race;
  const plates = outcome && !seeSeason ? finishedPlates(rest, doors, width) : runningPlates(rest, doors, width, phone);
  return row(plates, { gap: GAP });
};

const aspectPlates = (
  { race, feet }: RaceAtRest,
  doors: RaceDoors,
  screen: PlaceScreen,
  { side, inside, lowest }: { side: number; inside: number; lowest: number },
): UiBox[] => {
  const { underFoot, inRow } = ASPECT[layoutOf(screen)];
  const isUnderTowers = feet.length === race.cards.length;
  const share = (inside - GAP * (inRow - 1)) / inRow;
  const width = isUnderTowers && !screen.phone ? ASPECT_PLATE.width : share;
  const lastRow = Math.ceil(race.cards.length / inRow) - 1;
  const inColumn = (column: number) => side + column * (width + GAP);
  const underTower = ({ x, y }: TowerFoot) =>
    [screen.phone ? inColumn(x < screen.width / 2 ? 0 : 1) : x - width / 2, Math.min(y + underFoot, lowest)] as const;
  const atTheFoot = (index: number) =>
    [inColumn(index % inRow), lowest - (lastRow - Math.floor(index / inRow)) * (ASPECT_PLATE.height + GAP)] as const;
  return race.cards.map((card, index) => {
    const foot = isUnderTowers && feet.find(({ aspectId }) => aspectId === card.aspectId);
    return {
      ...aspectPlate(card, width, screen, () => doors.openBoard(card.aspectId)),
      offset: foot ? underTower(foot) : atTheFoot(index),
    };
  });
};

export const raceAtRest = (
  rest: RaceAtRest,
  doors: RaceDoors,
  screen: PlaceScreen,
  { top, foot }: PlaceRoom,
): UiChildren => {
  const { race } = rest;
  const { side } = placeMeasures(screen.phone);
  const inside = screen.width - side * 2;
  const footTop = foot - FOOT.height;
  const lowest = footTop - GAP - ASPECT_PLATE.height;
  const atFoot = footPlates(rest, doors, inside, screen.phone);
  return [
    { ...seasonStatus(race, doors.openPast, screen), offset: [side, top] },
    race.outcome && winnerLine(race.outcome, screen, { side, inside, top }),
    ...aspectPlates(rest, doors, screen, { side, inside, lowest }),
    row([atFoot], { width: screen.width, justify: "center", offset: [0, footTop] }),
  ];
};
