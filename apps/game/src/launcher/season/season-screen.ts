import { aspectName, aspects, type AspectId, formatCount, formatExact } from "@bibliothecadao/types";

import type { TowerFoot } from "@/three/launcher/season";
import {
  badge,
  bar,
  button,
  chip,
  emptyState,
  figure,
  icon,
  list,
  listRow,
  loadingRows,
  mark,
  notice,
  name,
  outlined,
  panel,
  plate,
  read,
  rule,
  tabs,
  tip,
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { APP_LOOK } from "@/three/ui/ui-look";
import { aspectMeaning, type IconMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { type AspectCardData, isStatusLoading } from "@/ui/features/frontier/aspect/aspect-status-model";

import { placeFrame } from "../place-frame";
import type { Purse } from "../use-purse";
import { FOOTER_COLUMNS } from "@/shell/frame/footer-links";
import type { GloryRow } from "@/shell/season-tab/glory-rows";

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
  figures: readonly (ResultFigure & { icon: IconMeaning })[];
  face: PlayerFace;
  open?: () => void;
}

export type RosterState =
  | { state: "failed"; retry: () => void }
  | { state: "loading" }
  | { state: "ready"; heading: string; empty: string; rows: readonly RosterRow[] };

export interface StandingState {
  name: string;
  aspect: AspectId;
  order: { orderId: number; orderName: string } | null;
  height: number;
  finishHeight: number;
  enter: (() => void) | null;
}

export type ResultState =
  | { state: "loading" }
  | { state: "failed"; error: unknown; retry: () => void }
  | {
      state: "read";
      name: string;
      aspect: AspectId | null;
      order: { orderId: number; orderName: string } | null;
      figures: readonly ResultFigure[];
      deeds: readonly ResultFigure[];
      share: () => void;
      withdrawHref: string | null;
    };

export interface PastSeasonRow {
  key: string;
  title: string;
  detail?: string;
  picture: string;
  winner: { name: string; aspect: AspectId | null; medal: boolean } | null;
  open: () => void;
}

interface SeasonActions {
  play: () => void;
  invite: () => void;
  open: (path: string) => void;
  readNews: () => void;
  chooseBoard: (aspect: AspectId | 0) => void;
}

export interface SeasonRace {
  gameName: string;
  status: string;
  over: boolean;
  seeSeason: (() => void) | null;
  outcome: { line: string; aspect: AspectId | null } | null;
  note: string | null;
  players: number;
  newsUnread: boolean;
  goal: number | null;
  cards: readonly AspectCardData[];
  board: AspectId | 0;
  roster: RosterState;
  standing: StandingState | null;
  result: ResultState | null;
}

export type SeasonView =
  | { state: "failed"; line: string; retry: () => void }
  | { state: "loading" }
  | { state: "missing" }
  | { state: "none"; past: readonly PastSeasonRow[] }
  | { state: "race"; race: SeasonRace; past: readonly PastSeasonRow[] };

interface ScreenSize {
  width: number;
  height: number;
  phone: boolean;
}

const PAGE_MAX_WIDTH = 1680;
const BOARD_ROWS = { phone: 12, desktop: 10 } as const;
const CARDS_TOP_SHARE = { phone: 0.64, desktop: 0.77 } as const;
const HEADER_HEIGHT = { phone: 230, desktop: 180 } as const;
const FOOT_SIZE = { phone: 32, desktop: 46 } as const;
const RACE_BAR = 7;
const HEAD_ROOM = 72;
const SECTION_GAP = { phone: 16, desktop: 24 } as const;

const aspectTone = (aspect: AspectId): UiColor => APP_LOOK.aspect[aspect];
const art = (meaning: IconMeaning): string => iconUrl(meaning, 128);
const aspectIcon = (aspect: AspectId, size: number): UiNode => icon(art(aspectMeaning(aspect)), size);

export function seasonScreen(
  view: SeasonView,
  feet: readonly TowerFoot[],
  actions: SeasonActions,
  purse: Purse | null,
  size: ScreenSize,
): UiBox {
  const side = Math.max(size.phone ? 16 : 24, (size.width - PAGE_MAX_WIDTH) / 2);
  const page = column([...pageParts(view, actions, size), footerLinks(actions)], {
    key: "page",
    width: size.width,
    height: size.height - HEAD_ROOM,
    gap: SECTION_GAP[size.phone ? "phone" : "desktop"],
    pad: [0, side, 32, side],
    scroll: {},
    element: { tag: "div", attributes: { "data-season-page": view.state } },
  });
  const body = stack(
    [view.state === "race" && towerFeet(feet, view.race.cards, size), column([page], { pad: [HEAD_ROOM, 0, 0, 0] })],
    {
      width: size.width,
      height: size.height,
    },
  );
  return placeFrame({ title: words.app.season, purse, open: actions.open, body }, size);
}

const towerFeet = (feet: readonly TowerFoot[], cards: readonly AspectCardData[], { phone }: ScreenSize): UiBox => {
  const size = FOOT_SIZE[phone ? "phone" : "desktop"];
  const own = cards.find((card) => card.own)?.aspectId;
  return stack(
    feet.map(({ aspectId, x, y }) => ({
      ...mark({
        size,
        iconUrl: art(aspectMeaning(aspectId)),
        label: aspectName(aspectId),
        tint: aspectId === own ? "gold" : aspectTone(aspectId),
        state: aspectId === own ? "waiting" : "lit",
      }),
      offset: [x - size / 2, y - size / 2] as const,
    })),
    { key: "feet", silent: true },
  );
};

function pageParts(view: SeasonView, actions: SeasonActions, size: ScreenSize): UiNode[] {
  if (view.state === "failed") return [panel({ body: [failed(view.line, view.retry)], flush: true })];
  if (view.state === "loading") return [panel({ body: [loadingRows(words.homeStep.loading, 5)], flush: true })];
  if (view.state === "missing")
    return [
      panel({
        title: words.appState.nothingHere,
        body: [emptyState(art("warning"), words.appState.nothingHereLine, playButton(actions))],
      }),
    ];
  if (view.state === "none")
    return [
      panel({ body: [emptyState(art("leaderboard"), words.season.boardEmpty, playButton(actions))] }),
      ...pastSeasons(view.past),
    ];
  const { race, past } = view;
  const layout = size.phone ? "phone" : "desktop";
  const board = gloryBoard(race, actions, size);
  const finished = race.cards.length === 0 || race.outcome !== null;
  const aside = [
    race.result && yourResult(race.result, actions),
    !finished && yourStanding(race.standing, actions, size),
    ...pastSeasons(past),
  ].filter((part) => part !== null && part !== false);
  const towers = race.cards.length > 0;
  return [
    column([raceHeader(race, actions)], {
      height: towers
        ? Math.max(HEADER_HEIGHT[layout], size.height * CARDS_TOP_SHARE[layout] - HEAD_ROOM - SECTION_GAP[layout])
        : undefined,
      element: { tag: "section", label: race.gameName, attributes: { "data-season-race": "" } },
    }),
    ...(!towers
      ? []
      : size.phone
        ? [column(race.cards.map(aspectCard), { gap: 8 })]
        : [row(race.cards.map(aspectCard), { gap: 12, align: "stretch" })]),
    ...(size.phone
      ? finished
        ? [...aside, board]
        : [board, ...aside]
      : aside.length === 0
        ? [board]
        : [row([{ ...board, grow: 1.65 }, column(aside, { gap: 24, grow: 1 })], { gap: 24, align: "start" })]),
  ];
}

const failed = (line: string, retry: () => void): UiBox =>
  notice({ tint: "bad", line, action: button(words.tryAgain, retry), urgent: true });

const footerLinks = ({ open }: SeasonActions): UiBox =>
  column(
    FOOTER_COLUMNS.map(({ title, links }) =>
      row(
        links.map(({ word, to }) => button(word, () => open(to), { kind: "quiet", size: "small", href: to })),
        { key: title, gap: 8, wrap: true, justify: "center", element: { tag: "section", label: title } },
      ),
    ),
    { key: "footer" },
  );

const playButton = ({ play }: SeasonActions): UiBox =>
  button(words.app.play, play, { kind: "primary", iconUrl: art("play") });

const raceHeader = (race: SeasonRace, actions: SeasonActions): UiBox =>
  column(
    [
      text(race.gameName, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
      row(
        [
          chip(race.status, {
            iconUrl: art(race.over ? "calendar" : "hourglass"),
            tint: race.over ? undefined : "gold",
          }),
          chip(formatCount(race.players, words.count.player), { iconUrl: art("people") }),
        ],
        { gap: 8, wrap: true, align: "center" },
      ),
      race.goal !== null && chip(words.seasonBoard.goal(race.goal), { iconUrl: art("crown") }),
      race.outcome &&
        text(
          race.outcome.line,
          outlined(TYPE.heading),
          race.outcome.aspect ? aspectTone(race.outcome.aspect) : TONE.ink,
        ),
      race.seeSeason && button(words.seasonReward.seeSeason, race.seeSeason, { kind: "primary" }),
      !race.over &&
        button(words.app.whatsNew, actions.readNews, {
          iconUrl: art("book"),
          end: race.newsUnread ? badge({}) : undefined,
        }),
    ],
    { gap: 8, align: "start" },
  );

const aspectCard = (card: AspectCardData): UiBox => {
  const tone = aspectTone(card.aspectId);
  return plate(
    column(
      [
        row(
          [
            altarMark(card),
            text(aspectName(card.aspectId), TYPE.heading, tone, { shrink: true, lines: 1 }),
            card.own && badge({ word: words.app.you, tint: "good", size: "large" }),
            column([], { grow: 1 }),
            text(formatExact(card.height), TYPE.strong, TONE.ink),
          ],
          { gap: 8, align: "center" },
        ),
        bar({
          label: words.aspectPage.height(card.height, card.finishHeight),
          value: card.height,
          max: card.finishHeight,
          tint: tone,
          height: RACE_BAR,
        }),
        row(
          [
            row(membersOf(card), { gap: 6, align: "center" }),
            row([...card.badges.map(effectMark), isStatusLoading(card) && loadingMark()], { gap: 6 }),
          ],
          { justify: "between", align: "center", height: 32 },
        ),
      ],
      {
        key: `aspect-${card.aspectId}`,
        grow: 1,
        gap: 8,
        pad: [12, 16, 12, 16],
        element: {
          tag: "article",
          label: `${aspectName(card.aspectId)}, ${words.aspectPage.height(card.height, card.finishHeight)}`,
          attributes: {
            "data-aspect-id": String(card.aspectId),
            "data-height": String(card.height),
            ...(card.own && { "data-own": "" }),
          },
        },
      },
    ),
    { chosen: card.own },
  );
};

const membersOf = ({ members }: AspectCardData): UiNode[] =>
  members === null ? [] : [icon(art("people"), 16), text(formatExact(members), TYPE.label, TONE.ink)];

const altarMark = ({ aspectId, altar }: AspectCardData): UiNode => {
  const face = { size: 32, iconUrl: art(aspectMeaning(aspectId)) } as const;
  if (!altar) return mark({ ...face, label: aspectName(aspectId) });
  const { charge, threshold } = altar;
  return mark({
    ...face,
    label: words.seasonBoard.altarLine(charge, threshold),
    ring: { share: threshold > 0 ? charge / threshold : 0, tint: aspectTone(aspectId) },
    press: noPress,
    tip: tip({ title: words.seasonBoard.altar, aside: words.seasonBoard.altarCharge(charge, threshold) }),
  });
};

const noPress = () => {};

const loadingMark = (): UiBox =>
  row([mark({ size: 32, iconUrl: art("hourglass"), label: words.triumph.statusLoading, state: "faint" })], {
    element: { tag: "span", label: words.triumph.statusLoading, attributes: { role: "status", "aria-busy": "true" } },
  });

const effectMark = ({ kind, label, detail, icon: meaning }: AspectCardData["badges"][number]): UiBox =>
  mark({
    size: 32,
    iconUrl: art(meaning),
    label,
    tint: kind === "bane" ? "bad" : "gold",
    state: kind === "scheduled" ? "faint" : "lit",
    press: noPress,
    tip: tip({ title: label, rule: detail }),
  });

const boardTabs = (race: SeasonRace, actions: SeasonActions, phone: boolean): UiBox =>
  column(
    [
      tabs<AspectId | 0>({
        label: words.season.gloryLeaderboard,
        choices: [
          { key: 0, label: words.season.allPlayers },
          ...aspects.map(({ id, name }) => ({
            key: id,
            label: name,
            iconUrl: art(aspectMeaning(id)),
            tint: aspectTone(id),
          })),
        ],
        chosen: race.board,
        choose: actions.chooseBoard,
      }),
    ],
    { pad: [8, phone ? 8 : 16, 8, phone ? 8 : 16] },
  );

const gloryBoard = (race: SeasonRace, actions: SeasonActions, { phone }: ScreenSize): UiBox =>
  panel({
    title: race.cards.length > 0 ? words.season.gloryLeaderboard : words.standings,
    iconUrl: art("leaderboard"),
    flush: true,
    attributes: { "data-roster": String(race.board) },
    body: [
      ...(race.cards.length > 0 ? [boardTabs(race, actions, phone), rule()] : []),
      ...rosterParts(race, actions, phone),
    ],
  });

function rosterParts({ board, roster, note }: SeasonRace, actions: SeasonActions, phone: boolean): UiNode[] {
  if (roster.state === "failed") return [failed(words.seasonError, roster.retry)];
  if (roster.state === "loading") return [loadingRows(words.homeStep.loading)];
  if (roster.rows.length === 0) return [emptyState(art("leaderboard"), roster.empty, playButton(actions))];
  return [
    column([text(roster.heading, TYPE.label, TONE.muted), note !== null && read(note)], {
      gap: 4,
      pad: [8, 16, 8, 16],
    }),
    list({
      key: `board-${board}`,
      entries: roster.rows,
      isOwn: ({ own }) => own,
      figuresOf: ({ figures }) => figures.map(({ icon: meaning, ...rest }) => ({ iconUrl: art(meaning), ...rest })),
      rowOf: (entry) => ({
        key: entry.key,
        lead: [rankMark(entry.rank), entry.aspect !== null && aspectIcon(entry.aspect, 20)],
        title: playerName(entry, phone),
        press: entry.open,
      }),
      visibleRows: BOARD_ROWS[phone ? "phone" : "desktop"],
      boxed: !phone,
    }),
  ];
}

const RANK_WIDTH = 36;
const isMedal = (rank: number): rank is 1 | 2 | 3 => rank >= 1 && rank <= 3;

const rankMark = (rank: number, size: 20 | 24 = 24): UiBox => {
  const shown = isMedal(rank)
    ? mark({
        size,
        sign: String(rank),
        label: String(rank),
        medal: rank,
        crownUrl: rank === 1 ? art("crown") : undefined,
      })
    : text(String(rank), TYPE.strong, TONE.muted);
  return row([shown], { width: RANK_WIDTH, justify: "center" });
};

const playerName = ({ face, own, aspect, sealed, order }: RosterRow, phone: boolean): UiBox =>
  name({
    grow: 1,
    own,
    tint: aspect === null ? TONE.ink : aspectTone(aspect),
    portraitUrl: face.portraitUrl,
    seal: sealed ? { iconUrl: art("final-seal"), label: words.shop.sealHolder } : undefined,
    crest: order
      ? { iconUrl: iconUrl(orderMeaning(order.orderId)), name: order.orderName, wordless: phone }
      : undefined,
    ...writtenName(face, own),
  });

const writtenName = ({ name: written, state }: PlayerFace, own: boolean) => {
  if (own) return { name: words.you };
  if (state === "named") return { name: written };
  return { name: written, state, stateLabel: state === "waiting" ? words.nameWaiting : words.nameUnavailable };
};

const yourStanding = (standing: StandingState | null, actions: SeasonActions, { phone }: ScreenSize): UiBox => {
  const lineUp = phone ? column : row;
  const share = phone ? undefined : 1;
  const frame = { title: words.season.yourStanding, iconUrl: art("realm"), attributes: { "data-standing": "" } };
  if (!standing)
    return panel({ ...frame, body: [column([read(words.season.noRealmYet), playButton(actions)], { gap: 12 })] });
  const { name, aspect, order, height, finishHeight, enter } = standing;
  return panel({
    ...frame,
    body: [
      column(
        [
          realmHead({ name, aspect, order }),
          figure({
            value: words.seasonBoard.progress(height),
            caption: words.aspectPage.height(height, finishHeight),
            align: "start",
            well: true,
          }),
          lineUp(
            [
              enter && button(words.app.enterRealm, enter, { kind: "primary", iconUrl: art("play"), grow: share }),
              button(words.referrals.invite, actions.invite, { iconUrl: art("people"), grow: share }),
            ],
            { gap: 8 },
          ),
        ],
        { gap: 16 },
      ),
    ],
  });
};

const realmHead = ({
  name: realm,
  aspect,
  order,
}: Pick<StandingState, "name" | "order"> & { aspect: AspectId | null }) =>
  row(
    [
      aspect !== null && aspectIcon(aspect, 46),
      column(
        [
          text(realm, TYPE.heading, TONE.ink, { lines: 1 }),
          row(
            [
              aspect !== null && text(aspectName(aspect), TYPE.label, aspectTone(aspect)),
              order && icon(iconUrl(orderMeaning(order.orderId)), 16),
              order && text(order.orderName, TYPE.label, TONE.muted),
            ],
            { gap: 6, wrap: true, align: "center" },
          ),
        ],
        { grow: 1 },
      ),
    ],
    { gap: 12, align: "center" },
  );

const DEEDS_A_ROW = 2;

const yourResult = (result: ResultState, { open }: SeasonActions): UiBox => {
  const frame = { title: words.recap.season, iconUrl: art("crown"), attributes: { "data-result": result.state } };
  if (result.state === "loading") return panel({ ...frame, body: [loadingRows(words.homeStep.loading, 3)] });
  if (result.state === "failed") return panel({ ...frame, body: [failed(failureLine("results"), result.retry)] });
  const { figures, deeds, share, withdrawHref } = result;
  const deedRows = Array.from({ length: Math.ceil(deeds.length / DEEDS_A_ROW) }, (_, index) =>
    deeds.slice(index * DEEDS_A_ROW, (index + 1) * DEEDS_A_ROW),
  );
  return panel({
    ...frame,
    body: [
      column(
        [
          realmHead(result),
          row(
            figures.map(({ value, label }) => figure({ key: label, value, caption: label, well: true, grow: 1 })),
            { gap: 8, align: "stretch" },
          ),
          ...deedRows.map((deedRow) =>
            row(
              deedRow.map(({ icon: meaning, value, label }) =>
                figure({
                  key: label,
                  value,
                  caption: label,
                  iconUrl: meaning && art(meaning),
                  layout: "beside",
                  align: "start",
                  grow: 1,
                }),
              ),
              { gap: 8 },
            ),
          ),
          button(words.share.share, share, { kind: "primary", iconUrl: art("share") }),
          withdrawHref !== null &&
            button(words.withdraw, () => open(withdrawHref), { href: withdrawHref, iconUrl: art("lords") }),
        ],
        { gap: 12 },
      ),
    ],
  });
};

const pastSeasons = (past: readonly PastSeasonRow[]): UiBox[] =>
  past.length === 0
    ? []
    : [
        panel({
          title: words.season.pastSeasons,
          iconUrl: art("calendar"),
          flush: true,
          attributes: { "data-past-seasons": "" },
          body: past.map(({ key, title, detail, picture, winner, open }) =>
            listRow({
              key,
              pictureUrl: picture,
              title,
              detail,
              press: open,
              end: winner
                ? [
                    winner.medal && rankMark(1, 20),
                    !winner.medal && winner.aspect !== null && aspectIcon(winner.aspect, 20),
                    text(winner.name, TYPE.strong, winner.aspect === null ? TONE.muted : aspectTone(winner.aspect)),
                  ]
                : undefined,
            }),
          ),
        }),
      ];
