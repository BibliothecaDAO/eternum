import { racePace, type RaceClock } from "@/shell/season-tab/race-pace";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { type AspectId, aspectName } from "@bibliothecadao/types";

import { racePartsOf, type RaceBoard } from "@/launcher/season/race-parts";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import { leaderIn } from "@/three/race/race-towers";
import { kitOf } from "@/three/ui/ui-kit";
import { column, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { words } from "@/ui/design-system/kit/words";

import { verbFoot } from "../verb-foot";

export type GoToDeep = { go: () => void } | { refused: Refusal };

export interface UnnamedPlayers {
  count: number;
  names: "loading" | { retry: () => void };
}

interface SeasonRacePage extends RaceBoard {
  state: "race";
  clock?: RaceClock;
  result: { winner: string | null } | null;
  unnamed: UnnamedPlayers | null;
  goToDeep: GoToDeep | undefined;
}

export type SeasonPageView = { state: "loading" } | { state: "failed" } | { state: "none" } | SeasonRacePage;

interface SeasonPageActions {
  tabs?: UiBox;
  close: () => void;
  chooseBoard: (aspect: AspectId | 0) => void;
}

const UNDER_RACE = 24;
const LOADING_ROWS = 6;
const MOST_UNNAMED_ROWS = 3;

export const seasonPage = (view: SeasonPageView, actions: SeasonPageActions, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  const { frame } = kitOf(look);
  const leader = view.state === "race" && !view.result ? leaderIn(view.cards) : null;
  const foot = view.state === "race" && view.goToDeep ? deepFoot(view.goToDeep, space) : undefined;
  return frame({
    title: words.seasonBoard.phoneTitle,
    heading: words.seasonWord,
    iconUrl: iconUrl("season"),
    fullHeight: true,
    status: leader ? kitOf(look).chip(words.seasonBoard.leads(aspectName(leader.aspectId))) : undefined,
    closing: { label: words.close, close: actions.close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", "data-season-board": view.state },
    body: [actions.tabs, ...(view.state === "race" ? raceBody(view, actions, space) : [standIn(view.state, space)])],
    note: foot?.note,
    actions: foot?.actions,
  });
};

const standIn = (state: "loading" | "failed" | "none", { look }: FrameSpace): UiNode => {
  const { loadingRows, notice } = kitOf(look);
  if (state === "loading") return loadingRows(words.homeStep.loading, LOADING_ROWS);
  return state === "failed"
    ? notice({ tint: "bad", line: words.seasonError, urgent: true })
    : notice({ tint: "muted", line: words.seasonBoard.noRace });
};

const raceBody = (view: SeasonRacePage, actions: SeasonPageActions, space: FrameSpace): UiNode[] => {
  const { aspectRows, boardOnSheet } = racePartsOf(space.look);
  const pace = view.result ? [] : racePace(view.cards, view.clock);
  const race = column(
    [
      view.result && resultLine(view.result, space),
      ...pace.map((line) => text(line, space.look.type.labelStrong, space.look.tone.gold)),
      aspectRows(view.cards),
    ],
    { gap: 12 },
  );
  const width = space.width - 2 * space.look.skin.window.inside;
  const board = column([boardOnSheet(view, actions, { phone: true, width }), ...unnamedRows(view, space)], {
    gap: 8,
    width,
  });
  return [column([race, board], { gap: UNDER_RACE })];
};

const resultLine = ({ winner }: { winner: string | null }, { look }: FrameSpace): UiBox =>
  kitOf(look).notice({
    tint: winner === null ? "muted" : "gold",
    line: winner === null ? words.aspectPage.noFinisher : words.aspectPage.won(winner),
  });

const unnamedRows = ({ unnamed }: SeasonRacePage, { look }: FrameSpace): UiNode[] => {
  if (!unnamed) return [];
  if (unnamed.names === "loading")
    return [kitOf(look).loadingRows(words.homeStep.loading, Math.min(unnamed.count, MOST_UNNAMED_ROWS))];
  return [racePartsOf(look).failed(words.seasonError, unnamed.names.retry)];
};

const deepFoot = (goToDeep: GoToDeep, { look }: FrameSpace) => {
  const { note, actions } = verbFoot(
    {
      word: words.aspectPage.goToDeep,
      prices: [],
      refusal: "refused" in goToDeep ? goToDeep.refused : undefined,
      busy: undefined,
      press: "go" in goToDeep ? goToDeep.go : () => undefined,
    },
    look,
  );
  return { note: "refused" in goToDeep ? note : undefined, actions };
};
