import { aspectName, aspects, type AspectId, formatExact } from "@bibliothecadao/types";

import { widestShape } from "@/three/ui/parts/list";
import { icon, kitOf } from "@/three/ui/ui-kit";
import type { UiLook } from "@/three/ui/ui-look";
import { column, row, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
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

const RANK_WIDTH = 36;
const isMedal = (rank: number): rank is 1 | 2 | 3 => rank >= 1 && rank <= 3;
const BOARD_ROWS = { phone: 12, desktop: 10 } as const;
const RACE_BAR = 7;
const CARD_EFFECT = 32;
const ROW_EFFECT = 24;
const ROW_EFFECT_GAP = 6;

interface RowEnd {
  effects: number;
  height: number;
}

const art = (meaning: IconMeaning): string => iconUrl(meaning, 128);

export const boardWords = (board: AspectId | 0, total: number, ownAspect: AspectId | null) => {
  if (board === 0) return { heading: words.season.globalRoster(total), empty: words.season.boardEmpty };
  const name = aspects.find(({ id }) => id === board)!.name;
  return {
    heading: board === ownAspect ? words.season.aspectRoster(total) : words.season.aspectPlayers(name, total),
    empty: words.season.aspectRosterEmpty(name),
  };
};

const placeOf = ({ height }: AspectCardData, cards: readonly AspectCardData[]): number =>
  1 + cards.filter((other) => other.height > height).length;

const aspectFacts = ({ aspectId, height, own }: AspectCardData): Record<string, string> => ({
  "data-aspect-id": String(aspectId),
  "data-height": String(height),
  ...(own && { "data-own": "" }),
});

export const racePartsOf = (look: UiLook) => {
  const { type: TYPE, tone: TONE } = look;
  const {
    badge,
    bar,
    button,
    emptyState,
    list,
    listRow,
    loadingRows,
    mark,
    name,
    notice,
    panel,
    read,
    rule,
    tabs,
    tip,
  } = kitOf(look);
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

  const aspectRows = (cards: readonly AspectCardData[]): UiBox => {
    const room = rowEndOf(cards);
    return panel({
      label: words.aspectPage.race,
      flush: true,
      body: cards
        .toSorted((one, other) => other.height - one.height)
        .map((card) => aspectRow(card, placeOf(card, cards), room)),
    });
  };

  const rowEndOf = (cards: readonly AspectCardData[]): RowEnd => {
    const marks = Math.max(0, ...cards.map(({ effects }) => effects?.length ?? 1));
    return {
      effects: Math.max(0, marks * (ROW_EFFECT + ROW_EFFECT_GAP) - ROW_EFFECT_GAP),
      height: widestShape(
        cards.map(({ height }) => formatExact(height)),
        TYPE.strong,
      ),
    };
  };

  const aspectRow = (card: AspectCardData, place: number, room: RowEnd): UiBox => {
    const { aspectId, height, finishHeight, own, effects } = card;
    const label = words.aspectPage.height(height, finishHeight);
    return listRow({
      key: `aspect-${aspectId}`,
      own,
      label: `${aspectName(aspectId)}, ${label}`,
      attributes: aspectFacts(card),
      lead: [rankMark(place), altarMark(card)],
      title: text(aspectName(aspectId), TYPE.strong, aspectTone(aspectId), { lines: 1 }),
      bar: { label, value: height, max: finishHeight, tint: aspectTone(aspectId) },
      end: [
        room.effects > 0 &&
          row(effects === null ? [loadingMark(ROW_EFFECT)] : effects.map((effect) => effectMark(effect, ROW_EFFECT)), {
            width: room.effects,
            gap: ROW_EFFECT_GAP,
            justify: "end",
          }),
        row([text(formatExact(height), TYPE.strong, TONE.ink)], { width: room.height, justify: "end" }),
      ],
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

  const gloryBoard = (race: RaceBoard, actions: RaceActions, phone: boolean): UiBox =>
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

  function rosterParts({ board, roster, note }: RaceBoard, actions: RaceActions, phone: boolean): UiNode[] {
    if (roster.state === "failed") return [failed(words.seasonError, roster.retry)];
    if (roster.state === "loading") return [loadingRows(words.homeStep.loading)];
    if (roster.rows.length === 0) return [emptyState(art("leaderboard"), roster.empty, actions.whenEmpty)];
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
      ...(own ? { name: words.you } : writtenPlayerName({ state: face.state, text: face.name })),
    });

  return { aspectTone, aspectIcon, failed, aspectCard, aspectRows, gloryBoard, rankMark };
};
