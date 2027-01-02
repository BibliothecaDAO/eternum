import { aspectName, formatExact, formatOrdinal, type PrizePoolStanding } from "@bibliothecadao/types";

import { racePace } from "@/shell/season-tab/race-pace";
import type { PlaceScreen } from "@/three/launcher/place";
import type { TowerFoot } from "@/three/launcher/season";
import type { TowersRoom } from "@/three/launcher/season-stand";
import { leaderIn } from "@/three/race/race-towers";
import { appLook, bigTitle, kitOf, landmarkHeight, panel } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl, aspectMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { AspectCardData } from "@/ui/features/frontier/aspect/aspect-status-model";

import { placeMeasures, type PlaceRoom } from "../place-frame";
import { launcherChatTop } from "../windows/chat-frame";
import { linesAtRest, seasonLines } from "./season-lines";
import type { SeasonEnd, SeasonRace } from "./season-screen";
import { namesSpread, towersApart, TOWERS_FRAME, towersLayout, towersSides } from "./towers-frame";

export type SeasonFold = "result" | "board" | "prizes" | "past";

export interface RaceDoors {
  chooseBoard: (aspect: SeasonRace["board"]) => void;
  openBoard: (aspect: SeasonRace["board"]) => void;
  toggle: (fold: SeasonFold) => void;
  openNext: () => void;
  joinFaction: (() => void) | null;
  backToCurrent: { season: string; open: () => void } | null;
}

export type FeetIn = (room: TowersRoom) => readonly TowerFoot[];

export interface RaceAtRest {
  race: SeasonRace;
  feetIn: FeetIn;
  place: string | null;
  pools: readonly PrizePoolStanding[] | null;
  next: { title: string; line: string; isRegistered: boolean } | null;
  past: Parameters<typeof seasonLines>[0]["past"];
  opened: SeasonFold | null;
  isChatOpen: boolean;
}

export interface RaceRoom extends PlaceRoom {
  middleOfHead: number;
}

interface PaneRoom extends PlaceRoom {
  middle: number;
  most: number;
}

const PANE = {
  desktop: { corner: 52 },
  phone: { open: 0.6, towers: 215, pad: [12, 12, 12, 12] },
} as const;
const { air: AIR, overTowers: OVER_TOWERS } = TOWERS_FRAME;

const headlineOf = (race: SeasonRace) => {
  const { status, outcome, begins, cards } = race;
  if (outcome)
    return {
      line: outcome.line,
      aspect: outcome.aspect,
      under: [[race.end?.ahead, race.ended ?? status].filter(Boolean).join(" · ")],
    };
  if (cards.length === 0) return { line: race.title, aspect: null, under: [status] };
  const goal = words.seasonBoard.firstTo(cards[0]!.finishHeight);
  const pace = racePace(cards, race.clock);
  if (begins) return { line: words.seasonBoard.begins, aspect: null, under: [goal, words.seasonBoard.raise, ...pace] };
  const leader = leaderIn(cards);
  if (!leader) return { line: status, aspect: null, under: [goal, ...pace] };
  return {
    line: words.seasonBoard.leads(aspectName(leader.aspectId)),
    aspect: leader.aspectId,
    under: [[race.day, goal].filter(Boolean).join(" · "), ...pace],
  };
};

const headline = (race: SeasonRace, width: number, phone: boolean): UiBox => {
  const { line, aspect, under } = headlineOf(race);
  return bigTitle(line, {
    over: "land",
    signUrl: aspect === null ? undefined : iconUrl(aspectMeaning(aspect), 128),
    under,
    width,
    phone,
    attributes: { "data-season-race": "", ...(race.outcome && { "data-outcome": race.outcome.line }) },
  });
};

const figureOf = (height: number, phone: boolean): string =>
  phone ? formatExact(height) : words.seasonBoard.progress(height);

const towerName = (
  card: AspectCardData,
  cards: readonly AspectCardData[],
  width: number,
  phone: boolean,
  open: () => void,
): UiBox => {
  const { aspectId, height, finishHeight, own } = card;
  const called = aspectName(aspectId);
  return kitOf(appLook()).mapLabel.landmark({
    signUrl: iconUrl(aspectMeaning(aspectId), 128),
    mine: own ? words.app.you : undefined,
    word: called,
    figure: figureOf(height, phone),
    column: cards.map((each) => figureOf(each.height, phone)),
    aspect: aspectId,
    width,
    phone,
    label: `${called}, ${words.aspectPage.height(height, finishHeight)}`,
    press: open,
    attributes: {
      "data-aspect-id": String(aspectId),
      "data-height": String(height),
      ...(own && { "data-own": "" }),
    },
  });
};

const roomOnPhone = (
  { width: page, height }: PlaceScreen,
  { top, foot }: PlaceRoom,
  opened: SeasonFold | null,
  isOver: boolean,
): PaneRoom => ({
  top,
  foot,
  middle: height / 2,
  most: Math.min(
    Math.round((foot - top) * PANE.phone.open),
    foot - top - PANE.phone.towers,
    opened === null && !isOver
      ? linesAtRest(page - (placeMeasures(true).side + PANE.phone.pad[1]) * 2) + PANE.phone.pad[0] * 2
      : Infinity,
  ),
});

const roomOverChat = (screen: PlaceScreen, room: PlaceRoom, isChatOpen: boolean, titleFoot: number): PaneRoom => {
  const top = Math.max(placeMeasures(false).top + PANE.desktop.corner, titleFoot) + AIR;
  const foot = Math.min(room.foot, launcherChatTop(screen, isChatOpen) - AIR);
  const middle = screen.height / 2;
  return {
    top,
    foot,
    middle,
    most: isChatOpen || titleFoot > 0 ? foot - top : 2 * Math.min(middle - top, foot - middle),
  };
};

const headlineWidth = ({ width, phone }: PlaceScreen, middleOfHead: number): number =>
  phone ? width - 2 * (placeMeasures(phone).side + TOWERS_FRAME.phone.side) : middleOfHead;

const headlineRoom = (screen: PlaceScreen, lines: 1 | 2): number => {
  const { phone } = screen;
  const width = headlineWidth(screen, screen.width);
  const under = lines === 1 ? [words.app.season] : [words.app.season, words.seasonBoard.raise];
  return sizeWithin(bigTitle(words.app.season, { over: "land", under, width, phone }), width).height;
};

const headFoot = (phone: boolean): number => placeMeasures(phone).top + placeMeasures(phone).headHeight;

export const headlineTop = (screen: PlaceScreen): number => {
  const { top, headHeight } = placeMeasures(screen.phone);
  return screen.phone ? headFoot(true) + OVER_TOWERS : top + (headHeight - headlineRoom(screen, 1)) / 2;
};

const towersRoom = (screen: PlaceScreen, room: PlaceRoom, paneHeight: number, titleHeight: number): TowersRoom => {
  const { phone } = screen;
  const foot = phone ? room.foot - paneHeight - AIR : room.foot - TOWERS_FRAME.desktop.foot;
  return {
    head: headlineTop(screen) + Math.max(titleHeight, headlineRoom(screen, 2)) + OVER_TOWERS,
    foot: foot - landmarkHeight(phone) - TOWERS_FRAME[towersLayout(screen)].nameUnder,
    ...towersSides(screen),
  };
};

export const towersRoomUnread = (screen: PlaceScreen, room: PlaceRoom, opened: SeasonFold | null): TowersRoom =>
  towersRoom(screen, room, roomOnPhone(screen, room, opened, false).most, 0);

type Named = { key: number; draw: (across: number) => UiBox };

const playerName = ({ key, name, sites }: SeasonEnd["stood"][number], width: number, phone: boolean): UiBox =>
  kitOf(appLook()).mapLabel.landmark({
    rank: formatOrdinal(key),
    word: name,
    figure: phone ? formatExact(sites) : words.seasonBoard.sites(sites),
    column: [],
    aspect: null,
    width,
    phone,
    label: `${formatOrdinal(key)}, ${name}, ${words.seasonBoard.sites(sites)}`,
    press: null,
  });

const PODIUM = [2, 1, 3];

const namesUnder = (race: SeasonRace, phone: boolean, doors: RaceDoors): readonly Named[] =>
  race.end && race.end.stood.length > 0
    ? PODIUM.flatMap((key) => race.end!.stood.filter((each) => each.key === key)).map((each) => ({
        key: each.key,
        draw: (across) => playerName(each, across, phone),
      }))
    : race.cards.map((card) => ({
        key: card.aspectId,
        draw: (across) => towerName(card, race.cards, across, phone, () => doors.openBoard(card.aspectId)),
      }));

export const raceAtRest = (rest: RaceAtRest, doors: RaceDoors, screen: PlaceScreen, room: RaceRoom): UiChildren => {
  const { race } = rest;
  const { phone, width } = screen;
  const { side } = placeMeasures(phone);
  const { nameUnder } = TOWERS_FRAME[towersLayout(screen)];
  const paneWidth = phone ? width - side * 2 : TOWERS_FRAME.desktop.pane;
  const titleWidth = headlineWidth(screen, room.middleOfHead);
  const head = headline(race, titleWidth, phone);
  const headHeight = sizeWithin(head, titleWidth).height;
  const { pad } = phone ? PANE.phone : TOWERS_FRAME.desktop;
  const paneWithin = (most: number, inner?: number) => {
    const lines = seasonLines(rest, doors, {
      width: paneWidth,
      height: most,
      inner,

      phone,
    });
    return panel({
      face: "pane",
      section: true,
      label: words.app.season,
      width: paneWidth,
      maxHeight: most,
      pad,
      body: [column(lines, { scroll: {} })],
    });
  };
  const wholePane = (most: number) => sizeWithin({ ...paneWithin(most), maxHeight: undefined }, paneWidth).height;
  const phoneRoom = roomOnPhone(screen, room, rest.opened, race.over);
  const staysPut = !race.over && (rest.opened === null || rest.opened === "board");
  const towers = towersRoom(
    screen,
    room,
    staysPut ? phoneRoom.most : Math.min(phoneRoom.most, wholePane(phoneRoom.most)),
    headHeight,
  );
  const { left, right, foot } = towers;
  const feet = rest.feetIn(towers);
  const towersTop = feet.length > 0 ? Math.min(...feet.map(({ top }) => top)) : towers.head;
  const headY = phone ? (headFoot(phone) + towersTop - headHeight) / 2 : headlineTop(screen);
  const headRight = (width + sizeWithin({ ...head, width: undefined }, titleWidth).width) / 2;
  const reachesPane = feet.length > 0 && headRight > width - side - paneWidth - AIR;
  const paneRoom = phone
    ? phoneRoom
    : roomOverChat(screen, room, rest.isChatOpen, reachesPane ? headY + headHeight : 0);
  const namesFoot = (feet.length > 0 ? Math.max(...feet.map(({ y }) => y)) : foot) + nameUnder + landmarkHeight(phone);
  const underNames = phone && rest.opened === null ? Math.floor(room.foot - AIR - namesFoot) : 0;
  const paneMost = Math.max(paneRoom.most, underNames);
  const wholeHeight = wholePane(paneRoom.most);
  const paneHeight = Math.min(paneMost, wholeHeight);
  const givesWay = rest.isChatOpen && wholeHeight > paneMost;
  const named = namesUnder(race, phone, doors);
  const apart = towersApart(feet) ?? (right - left) / Math.max(1, named.length);
  const names = namesSpread(apart, named.length, phone);
  return [
    { ...head, offset: [(width - titleWidth) / 2, headY] },
    ...named.map(({ key, draw }, index) => {
      const at = feet.find(({ aspectId }) => aspectId === key) ?? { x: left + (index + 0.5) * apart, y: foot };
      return {
        ...draw(names.width),
        offset: [names.leftOf(at.x, index), at.y + nameUnder] as const,
      };
    }),
    !givesWay && {
      ...paneWithin(paneMost, paneMost - pad[0] - pad[2]),
      offset: phone
        ? [side, room.foot - paneHeight]
        : [
            width - side - paneWidth,
            Math.max(paneRoom.top, Math.min(paneRoom.middle - paneHeight / 2, paneRoom.foot - paneHeight)),
          ],
    },
  ];
};
