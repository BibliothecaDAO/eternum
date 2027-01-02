import type { AspectId } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import { loadingRows } from "@/three/ui/ui-kit";
import { stack, type UiBox, type UiChildren, type UiStanding } from "@/three/ui/ui-node";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { AspectCardData } from "@/ui/features/frontier/aspect/aspect-status-model";
import type { RaceClock } from "@/shell/season-tab/race-pace";
import type { GloryRow } from "@/shell/season-tab/glory-rows";

import { failurePlate } from "../place-failure";
import { inTheMiddle, loadedUnseen, type PlaceDoors, placeOnBar } from "../place-frame";
import type { Purse } from "../use-purse";
import {
  type FeetIn,
  type RaceAtRest,
  type RaceDoors,
  raceAtRest,
  type RaceRoom,
  type SeasonFold,
  towersRoomUnread,
} from "./season-race-screen";

export interface PlayerFace {
  name: string;
  state: "named" | "waiting" | "unavailable";
  portraitUrl: string | null;
}

export interface ResultFigure {
  icon?: IconMeaning;
  value: string;
  label: string;
}

export interface RosterRow extends Omit<GloryRow, "glory" | "aspect"> {
  aspect: AspectId | null;
  figure: ResultFigure;
  prize?: string;
  face: PlayerFace;
  open?: () => void;
}

export type RosterState =
  | { state: "failed"; retry: () => void }
  | { state: "loading" }
  | { state: "ready"; players: number; empty: string; rows: readonly RosterRow[] };

export type ResultState =
  | { state: "loading" }
  | { state: "failed"; retry: () => void }
  | {
      state: "read";
      aspect: AspectId | null;
      order: { orderId: number; orderName: string } | null;
      place: ResultFigure | null;
      figures: readonly ResultFigure[];
      deeds: readonly ResultFigure[];
      share: () => void;
    };

export interface PastSeasonRow {
  key: string;
  title: string;
  detail?: string;
  winner: { line: string; aspect: AspectId | null } | null;
  open: () => void;
}

export interface PaidPart {
  key: string;
  icon: IconMeaning;
  title: string;
  detail?: string;
  lords: number;
}

export interface SeasonEnd {
  ahead: string | null;
  best: readonly RosterRow[];
  ranked: string;
  paid: { lords: number; players: number; parts: readonly PaidPart[] } | null;
  stood: readonly { key: number; name: string; sites: number; share: number }[];
}

export interface SeasonRace {
  clock?: RaceClock;
  end?: SeasonEnd;
  ended?: string;
  title: string;
  day: string;
  status: string;
  over: boolean;
  begins: boolean;
  outcome: { line: string; aspect: AspectId | null } | null;
  cards: readonly AspectCardData[];
  board: AspectId | 0;
  stands?: UiStanding;
  roster: RosterState;
  result: ResultState | null;
}

export type SeasonView =
  | { state: "failed"; line: string; retry: () => void }
  | { state: "loading" }
  | { state: "race"; race: SeasonRace; past: readonly PastSeasonRow[] };

interface SeasonFacts {
  view: SeasonView;
  feetIn: FeetIn;
  pools: RaceAtRest["pools"];
  opened: RaceAtRest["opened"];
  isChatOpen: RaceAtRest["isChatOpen"];
  next: RaceAtRest["next"];
  purse: Purse | null;
  ways: PlaceDoors;
  hasLanded: boolean;
}

const onSeason = (facts: SeasonFacts, doors: RaceDoors, screen: PlaceScreen, room: RaceRoom): UiChildren => {
  const { view, feetIn, pools, opened, isChatOpen, next, ways } = facts;
  if (view.state !== "race") feetIn(towersRoomUnread(screen, room, opened));
  if (view.state === "loading") return [inTheMiddle(loadingRows(words.homeStep.loading, "ring"), screen, room)];
  if (view.state === "failed") return [inTheMiddle(failurePlate({ line: view.line, retry: view.retry }), screen, room)];
  const { race } = view;
  const rest = { race, feetIn, place: ways.rank, pools, past: view.past, opened, isChatOpen, next };
  return raceAtRest(rest, doors, screen, room);
};

const FOLDS: readonly SeasonFold[] = ["result", "board", "prizes", "past"];

const foldsInAdvance = (facts: SeasonFacts, doors: RaceDoors, screen: PlaceScreen, room: RaceRoom): UiBox =>
  loadedUnseen(FOLDS.flatMap((opened) => onSeason({ ...facts, opened, feetIn: () => [] }, doors, screen, room)));

const openedIn = ({ view, pools, opened }: SeasonFacts): SeasonFold | null => {
  if (view.state !== "race" || opened === null) return opened;
  const { result, end } = view.race;
  const stands = {
    result: result !== null,
    board: true,
    prizes: pools !== null || Boolean(end?.paid),
    past: view.past.length > 0,
  };
  return stands[opened] ? opened : null;
};

export const seasonScreen = (asked: SeasonFacts, doors: RaceDoors, screen: PlaceScreen): UiBox => {
  const facts = { ...asked, opened: openedIn(asked) };
  const { purse, ways } = facts;
  return placeOnBar(
    {
      ways,
      purse,
      chosen: ways.doors.season.href,
      body: (onBar, middleOfHead) => {
        const room = { ...onBar, middleOfHead };
        const drawn = onSeason(facts, doors, screen, room);
        return facts.hasLanded
          ? [
              stack(drawn, { width: screen.width, height: screen.height, comesWhole: `season ${facts.opened}` }),
              facts.opened === null && foldsInAdvance(facts, doors, screen, room),
            ]
          : [loadedUnseen(drawn)];
      },
    },
    screen,
  );
};
