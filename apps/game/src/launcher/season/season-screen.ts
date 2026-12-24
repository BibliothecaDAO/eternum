import type { AspectId } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import type { TowerFoot } from "@/three/launcher/season";
import { loadingRows } from "@/three/ui/ui-kit";
import type { UiBox, UiChildren, UiStanding } from "@/three/ui/ui-node";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { AspectCardData } from "@/ui/features/frontier/aspect/aspect-status-model";
import type { GloryRow } from "@/shell/season-tab/glory-rows";

import { failurePlate } from "../place-failure";
import { inTheMiddle, type PlaceDoors, placeOnBar, type PlaceRoom } from "../place-frame";
import { PLACE_TITLES } from "../place-titles";
import { ISLANDS_PATH } from "../places-route";
import type { Purse } from "../use-purse";
import { boardAlone } from "./season-board-alone";
import { type RaceDoors, raceAtRest } from "./season-race-screen";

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
      name: string;
      aspect: AspectId | null;
      order: { orderId: number; orderName: string } | null;
      figures: readonly ResultFigure[];
      deeds: readonly ResultFigure[];
      share: () => void;
    };

export interface PastSeasonRow {
  key: string;
  title: string;
  detail?: string;
  picture: string;
  winner: { name: string; aspect: AspectId | null; medal: boolean } | null;
  open: () => void;
}

export interface SeasonRace {
  status: string;
  over: boolean;
  begins: boolean;
  seeSeason: (() => void) | null;
  outcome: { line: string; aspect: AspectId | null } | null;
  note: string | null;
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
  feet: readonly TowerFoot[];
  prize: string | null;
  purse: Purse | null;
  ways: PlaceDoors;
}

const onSeason = (facts: SeasonFacts, doors: RaceDoors, screen: PlaceScreen, room: PlaceRoom): UiChildren => {
  const { view, feet, prize, ways } = facts;
  if (view.state === "loading") return [inTheMiddle(loadingRows(words.homeStep.loading, "ring"), screen, room)];
  if (view.state === "failed") return [inTheMiddle(failurePlate({ line: view.line, retry: view.retry }), screen, room)];
  const { race } = view;
  if (race.cards.length === 0) return boardAlone(race, doors, screen, room);
  return raceAtRest({ race, feet, place: ways.doors.season.line ?? null, prize }, doors, screen, room);
};

export const seasonScreen = (facts: SeasonFacts, doors: RaceDoors, screen: PlaceScreen): UiBox => {
  const { purse, ways } = facts;
  return placeOnBar(
    {
      title: PLACE_TITLES.season,
      ways,
      purse,
      chosen: ways.doors.season.href,
      play: { word: words.app.play, href: ISLANDS_PATH, press: () => ways.follow(ISLANDS_PATH) },
      body: (room) => onSeason(facts, doors, screen, room),
    },
    screen,
  );
};
