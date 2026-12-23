import { aspectName, aspects, type AspectId, formatCount, formatExact } from "@bibliothecadao/types";

import { icon, kitOf } from "@/three/ui/ui-kit";
import type { UiLook } from "@/three/ui/ui-look";
import { column, row, text, type UiBox, type UiColor, type UiInsets, type UiNode, unseen } from "@/three/ui/ui-node";
import { aspectMeaning, type IconMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { writtenPlayerName } from "@/ui/design-system/kit/written-player-name";
import { type AspectCardData, shareOf } from "@/ui/features/frontier/aspect/aspect-status-model";
import type { BoonFace } from "@/ui/features/frontier/day/boon-face";

import type { RosterRow, SeasonRace } from "./season-screen";

export type RaceBoard = Pick<SeasonRace, "cards" | "board" | "roster" | "note">;

interface RaceActions {
  chooseBoard: (aspect: AspectId | 0) => void;
  whenEmpty?: UiBox;
}

interface BoardRoom {
  phone: boolean;
  height?: number;
  head?: UiBox;
}

const RANK_WIDTH = 36;
const LEAST_RANK_ROOM = 26;
const LIST_ROW = 42;
const OWN_ROW = 50;
const BOARD_GAP = 12;
const LIST_SIDES: UiInsets = [0, 16, 0, 5];
const OWN_ROW_SIDES: UiInsets = [4, 14, 4, 0];
const FEWEST_ROWS = 3;
const isMedal = (rank: number): rank is 1 | 2 | 3 => rank >= 1 && rank <= 3;
const BOARD_ROWS = { phone: 12, desktop: 10 } as const;
const CARD_SIDES: UiInsets = [6, 10, 14, 10];
const RACE_BAR = 7;
const CARD_EFFECT = 32;
const ROW_EFFECT = 24;
const ROW_EFFECT_GAP = 6;

const art = (meaning: IconMeaning): string => iconUrl(meaning, 128);

const rowsInSight = (phone: boolean, height: number | undefined): number =>
  height === undefined ? BOARD_ROWS[phone ? "phone" : "desktop"] : Math.max(FEWEST_ROWS, Math.floor(height / LIST_ROW));

const rankRoomOf = (rows: readonly RosterRow[]): number =>
  Math.max(LEAST_RANK_ROOM, 2 + 9 * String(Math.max(...rows.map(({ rank }) => rank))).length);

export const emptyBoardWords = (board: AspectId | 0): string =>
  board === 0 ? words.season.boardEmpty : words.season.aspectRosterEmpty(aspectName(board));

const placeOf = ({ height }: AspectCardData, cards: readonly AspectCardData[]): number =>
  1 + cards.filter((other) => other.height > height).length;

const aspectFacts = ({ aspectId, height, own }: AspectCardData): Record<string, string> => ({
  "data-aspect-id": String(aspectId),
  "data-height": String(height),
  ...(own && { "data-own": "" }),
});

export const racePartsOf = (look: UiLook) => {
  const { type: TYPE, tone: TONE } = look;
  const { badge, bar, button, emptyState, list, listRow, loadingRows, mark, name, notice, panel, read, tabs, tip } =
    kitOf(look);
  const aspectTone = (aspect: AspectId): UiColor => look.aspect[aspect];
  const aspectIcon = (aspect: AspectId, size: number): UiNode => icon(art(aspectMeaning(aspect)), size);

  const failed = (line: string, retry: () => void): UiBox =>
    notice({ tint: "bad", line, action: button(words.tryAgain, retry), urgent: true });

  const aspectCard = (card: AspectCardData): UiBox => {
    const tone = aspectTone(card.aspectId);
    return {
      ...panel({
        label: `${aspectName(card.aspectId)}, ${words.aspectPage.height(card.height, card.finishHeight)}`,
        chosen: card.own,
        attributes: aspectFacts(card),
        body: [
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
                  row(
                    card.effects === null
                      ? [loadingMark(CARD_EFFECT)]
                      : card.effects.map((effect) => effectMark(effect, CARD_EFFECT)),
                    { gap: 6 },
                  ),
                ],
                { justify: "between", align: "center", height: 32 },
              ),
            ],
            { gap: 8 },
          ),
        ],
      }),
      key: `aspect-${card.aspectId}`,
      grow: 1,
    };
  };

  const aspectHead = (card: AspectCardData): UiBox => {
    const { aspectId, height, finishHeight, altar, effects } = card;
    const label = words.aspectPage.height(height, finishHeight);
    return column(
      [
        row(
          [
            altarMark(card),
            text(aspectName(aspectId), TYPE.heading, aspectTone(aspectId), { grow: 1, lines: 1 }),
            text(label, TYPE.strong, TONE.ink),
          ],
          { gap: 8, align: "center" },
        ),
        bar({ label, value: height, max: finishHeight, tint: aspectTone(aspectId), height: RACE_BAR }),
        row(
          [
            ...membersOf(card),
            altar &&
              text(words.seasonBoard.altarLine(altar.charge, altar.threshold), TYPE.label, TONE.ink, {
                grow: 1,
                lines: 1,
              }),
            ...(effects === null ? [loadingMark(ROW_EFFECT)] : effects.map((effect) => effectMark(effect, ROW_EFFECT))),
          ],
          { gap: 8, align: "center" },
        ),
      ],
      {
        gap: 8,
        element: { tag: "section", label: aspectName(aspectId), attributes: { "data-aspect-head": String(aspectId) } },
      },
    );
  };

  const aspectRows = (cards: readonly AspectCardData[]): UiBox => {
    const ranked = cards.toSorted((one, other) => other.height - one.height);
    const heights = ranked.map(({ height }) => formatExact(height));
    const effects = Math.max(0, ...ranked.map((card) => card.effects?.length ?? 1));
    return panel({
      label: words.aspectPage.race,
      flush: true,
      body: ranked.map((card) => aspectRow(card, placeOf(card, cards), effects, heights)),
    });
  };

  const rowEffects = ({ effects }: AspectCardData, most: number): UiNode =>
    row(effects === null ? [loadingMark(ROW_EFFECT)] : effects.map((effect) => effectMark(effect, ROW_EFFECT)), {
      width: most * (ROW_EFFECT + ROW_EFFECT_GAP) - ROW_EFFECT_GAP,
      gap: ROW_EFFECT_GAP,
      justify: "end",
    });

  const aspectRow = (card: AspectCardData, place: number, mostEffects: number, heights: readonly string[]): UiBox => {
    const { aspectId, height, finishHeight, own } = card;
    const label = words.aspectPage.height(height, finishHeight);
    return listRow({
      key: `aspect-${aspectId}`,
      own,
      label: `${aspectName(aspectId)}, ${label}`,
      attributes: aspectFacts(card),
      lead: [rankMark(place), altarMark(card)],
      title: text(aspectName(aspectId), TYPE.strong, aspectTone(aspectId), { lines: 1 }),
      bar: { label, value: height, max: finishHeight, tint: aspectTone(aspectId) },
      end: mostEffects > 0 ? [rowEffects(card, mostEffects)] : undefined,
      amount: { value: formatExact(height), column: heights },
    });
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
      ring: { share: shareOf(charge, threshold), tint: aspectTone(aspectId) },
      opensTip: true,
      tip: tip({ title: words.seasonBoard.altar, aside: words.seasonBoard.altarCharge(charge, threshold) }),
    });
  };

  const loadingMark = (size: 24 | 32): UiBox =>
    row([mark({ size, iconUrl: art("hourglass"), label: words.seasonBoard.effectsLoading, state: "faint" })], {
      element: {
        tag: "span",
        label: words.seasonBoard.effectsLoading,
        attributes: { role: "status", "aria-busy": "true" },
      },
    });

  const effectMark = ({ effect, name, icon: meaning }: BoonFace, size: 24 | 32): UiBox =>
    mark({
      size,
      iconUrl: art(meaning),
      label: name,
      tint: effect === "bane" ? "bad" : "gold",
      state: "lit",
      opensTip: true,
      tip: tip({ title: name }),
    });

  const boardTabs = (race: RaceBoard, actions: RaceActions, phone: boolean): UiBox =>
    tabs<AspectId | 0>({
      face: "under",
      phone,
      label: words.season.gloryLeaderboard,
      choices: [
        { key: 0, label: words.season.allPlayers, iconUrl: art("crown") },
        ...aspects.map(({ id, name }) => ({ key: id, label: name, iconUrl: art(aspectMeaning(id)) })),
      ],
      chosen: race.board,
      choose: actions.chooseBoard,
    });

  const gloryBoard = (race: RaceBoard, actions: RaceActions, room: BoardRoom): UiBox =>
    panel({
      title: race.cards.length > 0 ? words.season.gloryLeaderboard : words.standings,
      iconUrl: art("leaderboard"),
      flush: true,
      attributes: { "data-roster": String(race.board) },
      body: [column(boardInside(race, actions, room), { gap: BOARD_GAP, pad: CARD_SIDES })],
    });

  const boardInside = (race: RaceBoard, actions: RaceActions, room: BoardRoom): UiNode[] => {
    const { roster, note, cards } = race;
    return [
      room.head ??
        (roster.state === "ready" &&
          text(formatCount(roster.players, words.count.player), TYPE.label, TONE.muted, { lines: 1 })),
      note !== null && read(note),
      cards.length > 0 && boardTabs(race, actions, room.phone),
      ...rosterParts(race, actions, room),
    ].filter((part): part is UiBox => Boolean(part));
  };

  function rosterParts({ board, roster }: RaceBoard, actions: RaceActions, { phone, height }: BoardRoom): UiNode[] {
    if (roster.state === "failed") return [failed(words.seasonError, roster.retry)];
    if (roster.state === "loading") return [loadingRows(words.homeStep.loading)];
    if (roster.rows.length === 0) return [emptyState(art("leaderboard"), roster.empty, actions.whenEmpty)];
    const rankRoom = rankRoomOf(roster.rows);
    const own = roster.rows.find((entry) => entry.own);
    const forList = height === undefined || !own ? height : height - OWN_ROW - BOARD_GAP;
    return [
      column(
        [
          list({
            key: `board-${board}`,
            bare: true,
            rowHeight: LIST_ROW,
            entries: roster.rows,
            isOwn: (entry) => entry.own,
            figuresOf: ({ figures }) =>
              figures.map(({ icon: meaning, ...figure }) => ({
                ...figure,
                strong: true,
                iconUrl: figures.length > 1 ? art(meaning) : undefined,
              })),
            rowOf: (entry) => ({
              key: entry.key,
              lead: [rankCell(entry.rank, rankRoom)],
              title: playerName(entry),
              press: entry.open,
            }),
            visibleRows: rowsInSight(phone, forList),
          }),
        ],
        { pad: LIST_SIDES },
      ),
      ...(own ? [ownRow(own, rankRoom)] : []),
    ];
  }

  const ownRow = (entry: RosterRow, rankRoom: number): UiBox =>
    panel({
      face: "button",
      height: OWN_ROW,
      pad: OWN_ROW_SIDES,
      attributes: { "data-own-row": "" },
      body: [
        {
          ...listRow({
            key: "own-row",
            bare: true,
            lead: [rankCell(entry.rank, rankRoom)],
            title: playerName(entry),
            end: entry.figures.map(({ value, label }) =>
              row([text(value, TYPE.strong, TONE.gold), unseen(label, TYPE.label)]),
            ),
            press: entry.open,
          }),
          height: LIST_ROW,
        },
      ],
    });

  const rankCell = (rank: number, width: number): UiBox =>
    row([text(String(rank), TYPE.labelStrong, isMedal(rank) ? TONE.gold : TONE.muted, { lines: 1 })], {
      width,
      justify: "end",
    });

  const rankMark = (rank: number, { size = 24 }: { size?: 20 | 24 } = {}): UiBox => {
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

  const playerName = ({ face, own, sealed, gloryTier, order }: RosterRow): UiBox =>
    name({
      grow: 1,
      own,
      tint: own ? "good" : "ink",
      portraitUrl: face.portraitUrl,
      seal: sealed ? { iconUrl: art("final-seal"), label: words.shop.sealHolder } : undefined,
      glory: gloryTier,
      crest: order
        ? { iconUrl: iconUrl(orderMeaning(order.orderId)), name: order.orderName, wordless: true }
        : undefined,
      ...writtenPlayerName({ state: face.state, text: face.name }),
    });

  return {
    aspectTone,
    aspectIcon,
    failed,
    aspectCard,
    aspectHead,
    aspectRows,
    gloryBoard,
    boardInside,
    rankMark,
  };
};
