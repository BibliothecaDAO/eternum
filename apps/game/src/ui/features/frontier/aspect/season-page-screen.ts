import type { AspectId } from "@bibliothecadao/types";

import { racePartsOf, type RaceBoard } from "@/launcher/season/race-parts";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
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
  result: { winner: string | null } | null;
  unnamed: UnnamedPlayers | null;
  goToDeep: GoToDeep | undefined;
}

export type SeasonPageView = { state: "loading" } | { state: "failed" } | { state: "none" } | SeasonRacePage;

interface SeasonPageActions {
  close: () => void;
  chooseBoard: (aspect: AspectId | 0) => void;
  news: { unread: boolean; show: () => void };
}

const WIDE_PAGE = 720;
const ROOM_FOR_CRESTS = 375;
const LOADING_ROWS = 6;
const MOST_UNNAMED_ROWS = 3;

export const seasonPage = (view: SeasonPageView, actions: SeasonPageActions, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  const { frame } = kitOf(look);
  const wide = width >= WIDE_PAGE;
  const foot = view.state === "race" && view.goToDeep ? deepFoot(view.goToDeep, space) : undefined;
  return frame({
    title: wide ? words.seasonBoard.title : words.seasonBoard.phoneTitle,
    iconUrl: iconUrl("crown"),
    closing: { label: words.close, iconUrl: iconUrl("close"), close: actions.close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", "data-season-board": view.state },
    body: view.state === "race" ? raceBody(view, actions, wide, space) : [standIn(view.state, space)],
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

const raceBody = (view: SeasonRacePage, actions: SeasonPageActions, wide: boolean, space: FrameSpace): UiNode[] => {
  const { aspectCard, aspectRows, gloryBoard } = racePartsOf(space.look);
  const race = column(
    [
      view.result && resultLine(view.result, space),
      wide
        ? column(view.cards.map(aspectCard), { gap: 8, element: { tag: "section", label: words.aspectPage.race } })
        : aspectRows(view.cards),
      newsButton(actions, space),
    ],
    { gap: 12, grow: wide ? 1 : undefined },
  );
  const board = column(
    [gloryBoard(crestsWithin(view, space), actions, { phone: !wide }), ...unnamedRows(view, space)],
    {
      gap: 8,
      grow: wide ? 1.4 : undefined,
    },
  );
  return [wide ? row([race, board], { gap: 16, align: "start" }) : column([race, board], { gap: 12 })];
};

const crestsWithin = (view: SeasonRacePage, { width }: FrameSpace): SeasonRacePage => {
  const { roster } = view;
  if (width >= ROOM_FOR_CRESTS || roster.state !== "ready") return view;
  return { ...view, roster: { ...roster, rows: roster.rows.map((row) => ({ ...row, order: null })) } };
};

const resultLine = ({ winner }: { winner: string | null }, { look }: FrameSpace): UiBox =>
  kitOf(look).notice({
    tint: winner === null ? "muted" : "gold",
    line: winner === null ? words.aspectPage.noFinisher : words.aspectPage.won(winner),
  });

const newsButton = ({ news }: SeasonPageActions, { look }: FrameSpace): UiBox => {
  const { badge, button } = kitOf(look);
  return button(words.app.whatsNew, news.show, {
    spoken: words.app.whatsNew,
    iconUrl: iconUrl("book"),
    end: news.unread ? badge({}) : undefined,
  });
};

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
