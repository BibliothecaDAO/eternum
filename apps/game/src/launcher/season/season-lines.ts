import { formatCount, type PrizePoolStanding } from "@bibliothecadao/types";

import { LORDS_PICTURE } from "@/three/constants/kit-pictures";
import { button, paneGroup, paneLine, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { POOL_SIGNS, wholeLords, wholePrizeOf } from "@/ui/features/frontier/achievements/prizes-screen";

import { playersOf, wornRaceParts } from "./race-parts";
import type { RaceAtRest, RaceDoors, SeasonFold } from "./season-race-screen";
import { resultInside } from "./season-result";
import type { PastSeasonRow } from "./season-screen";

interface Room {
  width: number;
  height: number;
  phone: boolean;
}

const BETWEEN_SEASONS = 14;
const BETWEEN_LINES = 6;
const INSIDE_FOLD = 68;
const PANE_AROUND = 60;
const LINE = 46;
const BOARD_AROUND = { tabs: 48, fold: 26, head: 20, title: 63 } as const;
const art = (meaning: IconMeaning): string => iconUrl(meaning, 128);

const poolLines = (pools: readonly PrizePoolStanding[]): UiBox[] =>
  pools.map(({ name, lords, share }) =>
    paneLine({
      key: name,
      lead: art(POOL_SIGNS[name]),
      title: words.prizes.pools[name],
      detail: share === null ? words.prizes.joins[name] : `${wholeLords(share)} ${words.prizes.ifEndedNow}`,
      end: [text(wholeLords(lords), TYPE.strong, TONE.gold, { lines: 1 })],
    }),
  );

const pastLines = (past: readonly PastSeasonRow[]): UiBox[] =>
  past.map(({ key, title, detail, winner, open }) =>
    paneLine({
      key,
      lead: art(winner && winner.aspect !== null ? aspectMeaning(winner.aspect) : "crown"),
      title,
      detail: [winner?.line, detail].filter((line): line is string => Boolean(line)),
      press: open,
    }),
  );

export const linesAtRest = (width: number): number =>
  sizeWithin(
    paneGroup(
      words.app.season,
      ["board", "prizes", "past"].map((key) =>
        paneLine({ key, lead: LORDS_PICTURE, title: words.prizes.title, detail: words.prizes.paid }),
      ),
    )!,
    width,
  ).height;

const marked = (attribute: string, value: string, body: UiChildren): UiBox =>
  column(body, { gap: BETWEEN_LINES, element: { tag: "div", attributes: { [attribute]: value } } });

export const seasonLines = (
  { race, place, pools, past, opened, next }: Omit<RaceAtRest, "past"> & { past: readonly PastSeasonRow[] },
  doors: RaceDoors,
  { width, height, phone }: Room,
): UiChildren => {
  const inside = width - INSIDE_FOLD;
  const fold = (name: SeasonFold, body: () => UiChildren) => ({
    open: opened === name,
    toggle: () => doors.toggle(name),
    body,
  });
  const { result } = race;
  const others = [result, pools, past.length > 0].filter(Boolean).length;
  const { tabs, fold: around, head, title } = BOARD_AROUND;
  const rowsRoom =
    height -
    PANE_AROUND -
    LINE * (phone ? 1 : 1 + others) -
    tabs -
    around -
    (race.board === 0 ? 0 : head) +
    (phone ? title : 0);
  const shown = race.cards.find(({ aspectId }) => aspectId === race.board);
  const finished = result?.state === "read" ? result.place : null;
  const isShown = (name: SeasonFold) => !phone || opened === null || opened === name;
  const players = race.cards.reduce<number | null>(
    (sum, { members }) => (sum === null || members === null ? null : sum + members),
    0,
  );
  const field =
    race.cards.length === 0 || players === null ? playersOf(race) : formatCount(players, words.count.player);
  const group = (lines: UiChildren) =>
    phone && opened !== null
      ? column(lines, { key: race.title, element: { tag: "section", label: race.title } })
      : paneGroup(race.title, lines);
  const parts = [
    doors.backToCurrent &&
      opened === null &&
      button(words.season.backTo(doors.backToCurrent.season), doors.backToCurrent.open, { iconUrl: art("crown") }),
    next &&
      isShown("result") &&
      opened === null &&
      paneGroup(next.title, [
        paneLine({
          key: "next",
          lead: art("hourglass"),
          title: next.line,
          ...(next.isRegistered
            ? { detail: words.preseason.registered, press: doors.openNext }
            : { end: [button(words.preseason.register, doors.openNext, { kind: "send", size: "small" })] }),
        }),
      ]),
    group([
      doors.joinFaction &&
        opened === null &&
        paneLine({
          key: "join",
          lead: art("realm"),
          title: words.season.join,
          end: [button(words.homeStep.found, doors.joinFaction, { kind: "send", size: "small" })],
        }),
      result &&
        isShown("result") &&
        paneLine({
          key: "result",
          lead: art("person"),
          title: words.recap.season,
          detail: finished ? words.seasonReward.yourPlace(finished.value, finished.label) : undefined,
          fold: fold("result", () => [marked("data-result", result.state, [resultInside(result)])]),
        }),
      isShown("board") &&
        paneLine({
          key: "board",
          lead: art("leaderboard"),
          title: race.cards.length > 0 ? words.season.gloryLeaderboard : words.standings,
          detail: place && !race.over && field ? words.seasonBoard.yourPlaceOf(place, field) : field,
          fold: fold("board", () => [
            marked(
              "data-roster",
              String(race.board),
              wornRaceParts().boardInside(
                race,
                { chooseBoard: doors.chooseBoard },
                {
                  phone,
                  light: true,
                  width: inside,
                  head: shown && wornRaceParts().aspectLine(shown),
                  height: rowsRoom,
                },
              ),
            ),
          ]),
        }),
      pools &&
        isShown("prizes") &&
        paneLine({
          key: "prizes",
          lead: LORDS_PICTURE,
          title: words.prizes.title,
          detail: words.prizes.paid,
          end: [text(`${wholePrizeOf(pools)}`, TYPE.strong, TONE.gold, { lines: 1 })],
          fold: fold("prizes", () => poolLines(pools)),
        }),
      past.length > 0 &&
        isShown("past") &&
        paneLine({
          key: "past",
          lead: art("book"),
          title: words.season.pastSeasons,
          fold: fold("past", () => [marked("data-past-seasons", "", pastLines(past))]),
        }),
    ]),
  ];
  return [column(parts, { gap: BETWEEN_SEASONS })];
};
