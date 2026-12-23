import { aspectName, formatExact } from "@bibliothecadao/types";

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

export interface RaceAtRest {
  race: SeasonRace;
  feet: readonly TowerFoot[];
  place: string | null;
  prize: string | null;
}

const GAP = 6;
const STATUS = { phone: { width: 250, height: 44 }, desktop: { width: 290, height: 44 } } as const;
const ASPECT = {
  phone: { height: 82, emblem: 26 },
  desktop: { width: 190, height: 60, emblem: 34, underFoot: 62 },
} as const;
const FOOT = { height: 56, width: 270 } as const;
const ARROW = 16;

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

const aspectPlate = (
  card: AspectCardData,
  isLit: boolean,
  width: number,
  screen: PlaceScreen,
  open: () => void,
): UiBox => {
  const { height, emblem } = ASPECT[layoutOf(screen)];
  const sign = image(iconUrl(aspectMeaning(card.aspectId), 128), emblem);
  const built = text(formatExact(card.height), TYPE.strong, TONE.gold, { lines: 1 });
  const name = text(aspectName(card.aspectId), TYPE.label, TONE.ink, { lines: 1 });
  return panel({
    face: screen.phone ? "block" : "button",
    width,
    height,
    align: "center",
    justify: "center",
    chosen: isLit,
    label: `${aspectName(card.aspectId)}, ${words.aspectPage.height(card.height, card.finishHeight)}`,
    press: open,
    voice: "click",
    attributes: {
      "data-aspect-id": String(card.aspectId),
      "data-height": String(card.height),
      ...(card.own && { "data-own": "" }),
    },
    body: screen.phone
      ? [column([sign, built, name], { align: "center", gap: 1 })]
      : [row([sign, column([name, built])], { gap: 10, align: "center" })],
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
          text(word, TYPE.label, TONE.ink, { lines: 1 }),
        ],
        { align: "center" },
      ),
    ],
  });

const finishedPlates = ({ race }: RaceAtRest, doors: RaceDoors, width: number): UiChildren => [
  race.result && footPlate(null, words.recap.season, width, doors.openResult),
  footPlate(null, words.season.gloryLeaderboard, width, () => doors.openBoard(0)),
];

const placePlate = ({ race, place }: RaceAtRest, doors: RaceDoors, width: number): UiBox => {
  if (race.seeSeason) return footPlate(null, words.seasonReward.seeSeason, width, race.seeSeason);
  const openBoard = () => doors.openBoard(0);
  if (place === null) return footPlate(null, words.season.gloryLeaderboard, width, openBoard);
  return footPlate(place, words.aspectPage.glory, width, openBoard);
};

const runningPlates = (rest: RaceAtRest, doors: RaceDoors, width: number): UiChildren => [
  placePlate(rest, doors, width),
  rest.prize !== null && footPlate(rest.prize, words.prizes.title, width, doors.openPrizes),
];

const footPlates = (rest: RaceAtRest, doors: RaceDoors, inside: number, phone: boolean): UiBox => {
  const width = phone ? (inside - GAP) / 2 : FOOT.width;
  return row(rest.race.outcome ? finishedPlates(rest, doors, width) : runningPlates(rest, doors, width), { gap: GAP });
};

export const raceAtRest = (
  rest: RaceAtRest,
  doors: RaceDoors,
  screen: PlaceScreen,
  { top, foot }: PlaceRoom,
): UiChildren => {
  const { race, feet } = rest;
  const { side } = placeMeasures(screen.phone);
  const inside = screen.width - side * 2;
  const footTop = foot - FOOT.height;
  const lowest = footTop - GAP - ASPECT[layoutOf(screen)].height;
  const isUnderTowers = !screen.phone && feet.length === race.cards.length;
  const width = isUnderTowers ? ASPECT.desktop.width : (inside - GAP * (race.cards.length - 1)) / race.cards.length;
  const plates = race.cards.map((card, index) => {
    const under = isUnderTowers ? feet.find(({ aspectId }) => aspectId === card.aspectId) : undefined;
    const offset = under
      ? ([under.x - width / 2, Math.min(under.y + ASPECT.desktop.underFoot, lowest)] as const)
      : ([side + index * (width + GAP), lowest] as const);
    return {
      ...aspectPlate(card, race.outcome ? race.outcome.aspect === card.aspectId : card.own, width, screen, () =>
        doors.openBoard(card.aspectId),
      ),
      offset,
    };
  });
  const atFoot = footPlates(rest, doors, inside, screen.phone);
  return [
    { ...seasonStatus(race, doors.openPast, screen), offset: [side, top] },
    race.outcome && {
      ...row([text(race.outcome.line, outlined(TYPE.heading), TONE.gold, { lines: 1 })]),
      offset: [side, top + STATUS.phone.height + GAP] as const,
    },
    ...plates,
    row([atFoot], { width: screen.width, justify: "center", offset: [0, footTop], silent: true }),
  ];
};
