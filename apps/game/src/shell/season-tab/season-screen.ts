import { aspectName, aspects, type AspectId, formatCount, formatExact } from "@bibliothecadao/types";

import type { TowerFoot } from "@/three/season/season-stage";
import {
  button,
  chip,
  emptyState,
  entryRow,
  failure,
  icon,
  iconButton,
  list,
  loadingRows,
  medal,
  panel,
  portrait,
  RADIUS,
  read,
  rule,
  tabs,
  textLink,
  tip,
  TONE,
  TYPE,
  withAlpha,
} from "@/three/ui/ui-kit";
import { blend, colorOf, column, row, stack, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { ASPECT_HEX } from "@/tokens";
import { aspectMeaning, type IconMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import {
  type AspectCardData,
  type AspectTriumphChip,
  completedStagesOf,
  isStatusLoading,
  TRIUMPH_ICONS,
  triumphTimingLine,
  type TriumphStatus,
} from "@/ui/features/frontier/aspect/aspect-status-model";

import { FOOTER_COLUMNS } from "../frame/footer-links";
import type { GloryRow } from "./glory-rows";

export interface PlayerFace {
  name: string;
  state: "named" | "waiting" | "unavailable";
  portraitUrl: string | null;
}

export interface RosterRow extends GloryRow {
  aspect: AspectId;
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
  stage: number;
  stages: number;
  enter: (() => void) | null;
}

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
  players: number;
  newsUnread: boolean;
  goal: number;
  cards: readonly AspectCardData[];
  board: AspectId | 0;
  roster: RosterState;
  standing: StandingState | null;
}

export type SeasonView =
  | { state: "failed"; line: string; retry: () => void }
  | { state: "loading" }
  | { state: "none"; past: readonly PastSeasonRow[] }
  | { state: "race"; race: SeasonRace; past: readonly PastSeasonRow[] };

interface ScreenSize {
  width: number;
  height: number;
  phone: boolean;
}

const PAGE_MAX_WIDTH = 1680;
const BOARD_ROWS = { phone: 12, desktop: 10 } as const;
const CARDS_TOP_SHARE = { phone: 0.66, desktop: 0.69 } as const;
const HEADER_HEIGHT = { phone: 230, desktop: 180 } as const;
const FOOT_SIZE = 32;
const GOOD_RING = withAlpha(TONE.good, 0.85);

const aspectTone = (aspect: AspectId): UiColor => colorOf(ASPECT_HEX[aspect]);
const art = (meaning: IconMeaning): string => iconUrl(meaning, 128);
const aspectIcon = (aspect: AspectId, size: number): UiNode => icon(art(aspectMeaning(aspect)), size);

export function seasonScreen(
  view: SeasonView,
  feet: readonly TowerFoot[],
  actions: SeasonActions,
  size: ScreenSize,
): UiNode {
  const side = Math.max(size.phone ? 16 : 40, (size.width - PAGE_MAX_WIDTH) / 2);
  const page = column([...pageParts(view, actions, size), footerLinks(actions)], {
    key: "page",
    width: size.width,
    height: size.height,
    gap: size.phone ? 16 : 24,
    pad: [size.phone ? 4 : 28, side, 32, side],
    scroll: {},
    element: { tag: "div", attributes: { "data-season-page": view.state } },
  });
  return stack([view.state === "race" && towerFeet(feet), page], { width: size.width, height: size.height });
}

const towerFeet = (feet: readonly TowerFoot[]): UiBox =>
  stack(
    feet.map(({ aspectId, x, y }) =>
      row([aspectIcon(aspectId, 22)], {
        width: FOOT_SIZE,
        height: FOOT_SIZE,
        offset: [x - FOOT_SIZE / 2, y - FOOT_SIZE / 2],
        align: "center",
        justify: "center",
        paint: {
          fill: withAlpha(TONE.surface, 0.9),
          border: TONE.lineStrong,
          borderWidth: 1,
          radius: FOOT_SIZE / 2,
        },
      }),
    ),
    { key: "feet", silent: true },
  );

function pageParts(view: SeasonView, actions: SeasonActions, size: ScreenSize): UiNode[] {
  const title = text(words.app.season, TYPE.title, TONE.ink, { element: { tag: "h1" } });
  if (view.state === "failed")
    return [title, panel({ body: [failure(view.line, words.tryAgain, view.retry)], flush: true })];
  if (view.state === "loading") return [title, panel({ body: [loadingRows(words.homeStep.loading, 5)], flush: true })];
  if (view.state === "none")
    return [
      title,
      panel({ body: [emptyState(art("leaderboard"), words.season.boardEmpty, playButton(actions))] }),
      ...pastSeasons(view.past),
    ];
  const { race, past } = view;
  const board = gloryBoard(race, actions, size);
  const aside = [yourStanding(race.standing, actions, size), ...pastSeasons(past)];
  return [
    column([title, raceHeader(race, actions, size)], {
      gap: size.phone ? 8 : 24,
      height: Math.max(
        HEADER_HEIGHT[size.phone ? "phone" : "desktop"],
        size.height * CARDS_TOP_SHARE[size.phone ? "phone" : "desktop"],
      ),
      element: { tag: "section", label: race.gameName, attributes: { "data-season-race": "" } },
    }),
    size.phone
      ? column(race.cards.map(aspectCard), { gap: 8 })
      : row(race.cards.map(aspectCard), { gap: 12, align: "stretch" }),
    ...(size.phone
      ? [board, ...aside]
      : [row([{ ...board, grow: 1.65 }, column(aside, { gap: 24, grow: 1 })], { gap: 24, align: "start" })]),
  ];
}

const footerLinks = ({ open }: SeasonActions): UiBox =>
  column(
    FOOTER_COLUMNS.map(({ title, links }) =>
      row(
        links.map(({ word, to }) => textLink(word, () => open(to))),
        { key: title, gap: 8, wrap: true, justify: "center", element: { tag: "section", label: title } },
      ),
    ),
    { key: "footer" },
  );

const playButton = ({ play }: SeasonActions): UiBox =>
  button(words.app.play, play, { kind: "primary", iconUrl: art("play") });

const raceHeader = (race: SeasonRace, actions: SeasonActions, size: ScreenSize): UiBox => {
  const goal = chip(words.seasonBoard.goal(race.goal), { iconUrl: art("crown") });
  const facts = [
    chip(race.status, { iconUrl: art(race.over ? "calendar" : "hourglass"), tone: race.over ? undefined : TONE.gold }),
    chip(formatCount(race.players, words.count.player), { iconUrl: art("people") }),
    !race.over && iconButton(words.app.whatsNew, art("book"), actions.readNews, race.newsUnread),
  ];
  const name = text(race.gameName, TYPE.heading, TONE.ink, { element: { tag: "h2" } });
  if (size.phone) return column([name, row([...facts, goal], { gap: 8, wrap: true, align: "center" })], { gap: 6 });
  return row([name, column([row(facts, { gap: 8, align: "center" }), goal], { gap: 12, align: "end" })], {
    justify: "between",
    align: "start",
  });
};

const aspectCard = (card: AspectCardData): UiBox => {
  const tone = aspectTone(card.aspectId);
  const completed = completedStagesOf(card.height, card.finishHeight, card.stages);
  return column(
    [
      row(
        [
          row([altarRing(card), text(aspectName(card.aspectId).toUpperCase(), { ...TYPE.heading, size: 18 }, tone)], {
            gap: 6,
            align: "center",
          }),
          text(formatExact(card.height), { ...TYPE.strong, size: 15 }, TONE.ink),
        ],
        { justify: "between", align: "center" },
      ),
      row(
        Array.from({ length: card.stages }, (_, index) => stagePip(card, index, completed, tone)),
        {
          gap: 4,
          element: {
            tag: "div",
            label: words.aspectPage.stage(card.stage, card.stages),
            attributes: { role: "group", "data-stage-triumphs": "" },
          },
        },
      ),
      row(
        [
          row(membersOf(card), { gap: 4, align: "center" }),
          row([...card.badges.map(badge), isStatusLoading(card) && loadingBadge()], { gap: 4 }),
        ],
        {
          justify: "between",
          align: "center",
          height: 28,
        },
      ),
    ],
    {
      key: `aspect-${card.aspectId}`,
      grow: 1,
      gap: 8,
      pad: [12, 14, 10, 14],
      paint: {
        fill: withAlpha(blend(TONE.raised, tone, 0.1), 0.97),
        fillTo: withAlpha(TONE.surface, 0.97),
        border: card.own ? TONE.gold : withAlpha(tone, 0.42),
        borderWidth: card.own ? 2 : 1,
        radius: RADIUS.panel,
      },
      element: {
        tag: "article",
        label: `${aspectName(card.aspectId)}, ${words.aspectPage.height(card.height, card.finishHeight)}`,
        attributes: {
          "data-aspect-id": String(card.aspectId),
          "data-stage": String(completed),
          "data-height": String(card.height),
          ...(card.own ? { "data-own": "" } : {}),
        },
      },
    },
  );
};

const membersOf = ({ members }: AspectCardData): UiNode[] =>
  members === null
    ? []
    : [icon(art("people"), 16), text(formatExact(members), { ...TYPE.label, weight: "500" }, TONE.ink)];

const altarRing = ({ aspectId, altar }: AspectCardData): UiNode => {
  if (!altar) return aspectIcon(aspectId, 26);
  const share = altar.threshold > 0 ? Math.min(1, Math.max(0, altar.charge / altar.threshold)) : 0;
  return stack(
    [
      {
        kind: "ring",
        width: 32,
        height: 32,
        thickness: 3,
        share,
        color: aspectTone(aspectId),
        track: withAlpha(TONE.dark, 0.9),
      },
      aspectIcon(aspectId, 24),
    ],
    {
      width: 32,
      height: 32,
      align: "center",
      justify: "center",
      element: {
        tag: "button",
        label: words.seasonBoard.altarLine(altar.charge, altar.threshold),
        attributes: { "data-altar": "" },
        press: noPress,
        tip: tip({
          title: words.seasonBoard.altar,
          aside: words.seasonBoard.altarCharge(altar.charge, altar.threshold),
        }),
      },
    },
  );
};

const noPress = () => {};

const MARKER_TONES: Partial<Record<TriumphStatus, UiColor>> = { active: GOOD_RING, scheduled: TONE.gold };

const stagePip = (card: AspectCardData, index: number, completed: number, tone: UiColor): UiBox => {
  const triumph: AspectTriumphChip | undefined = card.triumphs[index];
  const done = index < completed;
  const lit = done || triumph?.status === "past";
  const ring = (triumph && MARKER_TONES[triumph.status]) ?? (lit ? withAlpha(tone, 0.72) : TONE.lineStrong);
  const bright = lit || triumph?.status === "active" || triumph?.status === "scheduled";
  const title = triumph ? triumph.name : words.aspectPage.race;
  const height = words.season.stageAtHeight(triumph ? triumph.height : card.finishHeight);
  const timing = triumph ? triumphTimingLine(triumph) : null;
  return column(
    [
      row(
        [
          row([icon(art(triumph ? TRIUMPH_ICONS[triumph.stage] : "crown"), 14, bright ? 1 : 0.6)], {
            width: 24,
            height: 24,
            align: "center",
            justify: "center",
            paint: { fill: withAlpha(ring, bright ? 0.2 : 0.12), border: ring, borderWidth: 1, radius: 12 },
            hover: { border: TONE.gold },
            element: {
              tag: "button",
              label: [title, height, triumph?.rule, timing].filter(Boolean).join(" · "),
              attributes: { "data-triumph": triumph?.status ?? "race", ...(done ? { "data-reached": "" } : {}) },
              press: noPress,
              tip: tip({
                title,
                aside: height,
                rule: triumph?.rule,
                timing,
                timingTone: triumph?.status === "active" ? TONE.good : TONE.gold,
              }),
            },
          }),
        ],
        { justify: "center" },
      ),
      column([], {
        height: 4,
        paint: { fill: done ? tone : withAlpha(index === completed ? tone : TONE.lineStrong, 0.48), radius: 2 },
      }),
    ],
    { grow: 1, gap: 4, align: "stretch" },
  );
};

const loadingBadge = (): UiBox =>
  row([], {
    width: 28,
    height: 28,
    paint: { fill: withAlpha(TONE.line, 0.4), border: withAlpha(TONE.line, 0.65), borderWidth: 1.5, radius: 14 },
    element: { tag: "span", label: words.triumph.statusLoading, attributes: { role: "status", "aria-busy": "true" } },
  });

const badge = ({ kind, label, detail, icon: meaning }: AspectCardData["badges"][number]): UiBox => {
  const tone = kind === "bane" ? TONE.bad : TONE.gold;
  return row([icon(art(meaning), 18, kind === "scheduled" ? 0.6 : 1)], {
    width: 28,
    height: 28,
    align: "center",
    justify: "center",
    paint: {
      fill: withAlpha(tone, 0.2),
      border: withAlpha(tone, kind === "scheduled" ? 0.5 : 1),
      borderWidth: 1.5,
      radius: 14,
    },
    element: {
      tag: "button",
      label,
      attributes: { "data-badge-kind": kind },
      press: noPress,
      tip: tip({ title: label, rule: detail }),
    },
  });
};

const gloryBoard = (race: SeasonRace, actions: SeasonActions, { phone }: ScreenSize): UiBox =>
  panel({
    title: words.season.gloryLeaderboard,
    iconUrl: art("leaderboard"),
    flush: true,
    attributes: { "data-roster": String(race.board) },
    body: [
      column(
        [
          tabs<AspectId | 0>(
            words.season.gloryLeaderboard,
            [
              { key: 0, label: words.season.allPlayers },
              ...aspects.map(({ id, name }) => ({
                key: id,
                label: name,
                iconUrl: art(aspectMeaning(id)),
                tone: aspectTone(id),
              })),
            ],
            race.board,
            actions.chooseBoard,
          ),
        ],
        { pad: [8, phone ? 8 : 16, 8, phone ? 8 : 16] },
      ),
      rule(),
      ...rosterParts(race, actions, phone),
    ],
  });

function rosterParts({ board, roster }: SeasonRace, actions: SeasonActions, phone: boolean): UiNode[] {
  if (roster.state === "failed") return [failure(words.seasonError, words.tryAgain, roster.retry)];
  if (roster.state === "loading") return [loadingRows(words.homeStep.loading)];
  if (roster.rows.length === 0) return [emptyState(art("leaderboard"), roster.empty, playButton(actions))];
  return [
    row([text(roster.heading, TYPE.label, TONE.muted)], { pad: [8, 16, 8, 16] }),
    list({
      key: `board-${board}`,
      entries: roster.rows,
      valueOf: ({ glory }) => glory,
      rowOf: (entry) => ({
        key: entry.key,
        own: entry.own,
        lead: [medal(entry.rank, art("crown")), aspectIcon(entry.aspect, 20)],
        name: playerName(entry, phone),
        figure: { iconUrl: art("victory"), value: entry.glory, label: words.aspectPage.glory },
        press: entry.open,
      }),
      visibleRows: BOARD_ROWS[phone ? "phone" : "desktop"],
      boxed: !phone,
    }),
  ];
}

const playerName = ({ face, own, aspect, sealed, order }: RosterRow, phone: boolean): UiBox =>
  row(
    [
      portrait(own || face.state === "named" ? face.portraitUrl : null, own),
      nameText(face, own, aspect),
      sealed && {
        ...icon(art("final-seal"), 16),
        element: { tag: "span", label: words.shop.sealHolder, attributes: { role: "img", "data-seal-holder": "" } },
      },
      order &&
        row(
          [
            icon(iconUrl(orderMeaning(order.orderId)), 15),
            phone
              ? text(order.orderName, TYPE.label, [0, 0, 0, 0], { width: 0 })
              : text(order.orderName, TYPE.label, TONE.muted),
          ],
          { gap: 4, align: "center" },
        ),
    ],
    { gap: 8, align: "center", grow: 1 },
  );

const nameText = (face: PlayerFace, own: boolean, aspect: AspectId): UiNode => {
  if (!own && face.state === "waiting")
    return column([], {
      width: 56,
      height: 12,
      paint: { fill: TONE.raised, radius: 6 },
      element: { tag: "span", label: words.nameWaiting, attributes: { role: "img", "aria-busy": "true" } },
    });
  const known = own || face.state === "named";
  return text(own ? words.you : face.name, TYPE.strong, known ? aspectTone(aspect) : TONE.muted, {
    shrink: true,
    lines: 1,
    element: known ? undefined : { tag: "span", attributes: { title: words.nameUnavailable } },
  });
};

const yourStanding = (standing: StandingState | null, actions: SeasonActions, { phone }: ScreenSize): UiBox => {
  const lineUp = phone ? column : row;
  const share = phone ? undefined : 1;
  const frame = { title: words.season.yourStanding, iconUrl: art("realm"), attributes: { "data-standing": "" } };
  if (!standing)
    return panel({ ...frame, body: [column([read(words.season.noRealmYet), playButton(actions)], { gap: 12 })] });
  const { name, aspect, order, height, finishHeight, stage, stages, enter } = standing;
  return panel({
    ...frame,
    body: [
      column(
        [
          row(
            [
              aspectIcon(aspect, 46),
              column(
                [
                  text(name, TYPE.heading, TONE.ink, { lines: 1 }),
                  row(
                    [
                      text(aspectName(aspect), TYPE.label, aspectTone(aspect)),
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
          ),
          row(
            [
              figure(formatExact(height), words.aspectPage.height(height, finishHeight), TONE.ink),
              figure(`${stage}/${stages}`, words.aspectPage.stage(stage, stages), TONE.gold),
            ],
            { gap: 12, align: "stretch" },
          ),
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

const figure = (value: string, label: string, tone: UiColor): UiBox =>
  column([text(value, { ...TYPE.strong, size: 22 }, tone), text(label, TYPE.label, TONE.muted)], {
    grow: 1,
    gap: 2,
    pad: [12, 12, 12, 12],
    paint: { fill: TONE.well, border: TONE.line, borderWidth: 1, radius: RADIUS.control },
  });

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
            entryRow({
              key,
              picture,
              title,
              detail,
              press: open,
              trail: winner
                ? [
                    winner.medal && medal(1, art("crown"), 20),
                    !winner.medal && winner.aspect !== null && aspectIcon(winner.aspect, 20),
                    text(winner.name, TYPE.strong, winner.aspect === null ? TONE.muted : aspectTone(winner.aspect)),
                  ]
                : undefined,
            }),
          ),
        }),
      ];
