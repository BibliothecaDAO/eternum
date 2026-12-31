import { formatAmount, orderAspect } from "@bibliothecadao/types";
import type { SiteKind } from "@bibliothecadao/eternum";

import { APP_LOOK } from "@/three/ui/ui-look";
import { heightWithin } from "@/three/ui/ui-layout";
import { litPicture, posterOf, type PosterSize } from "@/three/ui/poster";
import { column, image, row, type UiBox, type UiNode } from "@/three/ui/ui-node";
import {
  AGE_LOCKUP,
  aspectMeaning,
  type IconMeaning,
  type IconPixels,
  iconUrl,
  orderMeaning,
} from "@/ui/design-system/icon-meaning";
import { paintingFile } from "@/three/constants/paintings";
import { words } from "@/ui/design-system/kit/words";
import { dayTotalCells, type DayTotals } from "@/ui/features/frontier/log/day-totals";
import { dayBestMoment, type DayBest, type DayMark, rankMove } from "@/ui/features/frontier/rollover/day-share";
import { CARD_CUTS, type CardCut } from "@/utils/card-image";

export interface SharedDay {
  player: string;
  game: { chainId: string; gameId: number };
  day: number;
  totals: DayTotals;
  rank: { from: number; to: number } | null | undefined;
  trail: readonly DayMark[];
  best: DayBest;
  realm: { name: string; order: number | undefined };
}

export interface CardPlayer {
  name: string;
  portrait: string;
}

const { tone, aspect: aspectTone } = APP_LOOK;
const { poster, posterLine, rimmedPortrait } = posterOf(APP_LOOK);
const PLAIN_HERO = "214 168 87";

const HERO_GLOW: Record<SiteKind | "reveals", string> = {
  Camp: "127 191 90",
  Rift: "155 107 255",
  Ruin: PLAIN_HERO,
  Beasts: "217 136 74",
  VeilBoss: PLAIN_HERO,
  DeepShadow: PLAIN_HERO,
  reveals: "111 183 224",
};

interface CutMeasures {
  pad: number;
  topPad: number;
  footPad: number;
  gap: number;
  foot: number;
  footSize: number;
  lockup: number;
  art: number;
  headline: number;
  detail: number;
  paid: number;
  paidIcon: number;
  portrait: number;
  portraitGap: number;
  name: number;
  prize: number;
  prizeIcon: number;
  day: number;
  haulIcon: number;
  haulValue: number;
  haulLabel: number;
}

const MEASURES: Record<CardCut, CutMeasures> = {
  wide: {
    pad: 36,
    topPad: 32,
    footPad: 20,
    gap: 20,
    foot: 64,
    footSize: 19,
    lockup: 56,
    art: 300,
    headline: 50,
    detail: 21,
    paid: 24,
    paidIcon: 34,
    portrait: 128,
    portraitGap: 20,
    name: 26,
    prize: 19,
    prizeIcon: 30,
    day: 64,
    haulIcon: 72,
    haulValue: 30,
    haulLabel: 24,
  },
  tall: {
    pad: 56,
    topPad: 56,
    footPad: 30,
    gap: 28,
    foot: 110,
    footSize: 40,
    lockup: 96,
    art: 320,
    headline: 72,
    detail: 44,
    paid: 44,
    paidIcon: 44,
    portrait: 180,
    portraitGap: 32,
    name: 56,
    prize: 44,
    prizeIcon: 44,
    day: 92,
    haulIcon: 96,
    haulValue: 56,
    haulLabel: 44,
  },
};

const WIDE_SIDE_GAP = 32;
const WIDE_HERO_SHARE = 1.1 / 2.1;
const ORDER_MARK = 56;
const LOCKUP_SHAPE = 639 / 425;

export const dayCard = (shared: SharedDay, player: CardPlayer, cut: CardCut): UiBox => {
  const measures = MEASURES[cut];
  const size = CARD_CUTS[cut];
  const page = { width: size.width - measures.pad * 2, height: bodyHeightOf(measures, size.height) };
  const body = cut === "wide" ? wideBody(shared, player, page) : tallBody(shared, player, page);
  return poster(
    size,
    { painting: paintingFile("frontier-mist"), glow: HERO_GLOW[heroKind(shared.best)], ...SHADING[cut](size) },
    pageOf([body, foot(measures, page.width)], measures),
  );
};

const heroKind = (best: DayBest) => (best.kind === "clear" ? best.site : best.kind);

const bodyHeightOf = ({ topPad, footPad, gap, foot }: CutMeasures, height: number): number =>
  height - topPad - footPad - gap - foot;

const pageOf = (parts: UiNode[], { topPad, pad, footPad, gap }: CutMeasures): UiBox =>
  column(parts, { pad: [topPad, pad, footPad, pad], gap });

const wideBody = (shared: SharedDay, player: CardPlayer, { width, height }: PosterSize): UiBox => {
  const heroWidth = Math.round((width - WIDE_SIDE_GAP) * WIDE_HERO_SHARE);
  const sideWidth = width - WIDE_SIDE_GAP - heroWidth;
  return row(
    [
      hero(shared.best, MEASURES.wide, { width: heroWidth, height }),
      column([who(shared, player, MEASURES.wide, sideWidth), wideHaul(shared.totals, sideWidth)], {
        width: sideWidth,
        height,
        gap: MEASURES.wide.gap,
        justify: "center",
      }),
    ],
    { gap: WIDE_SIDE_GAP },
  );
};

const tallBody = (shared: SharedDay, player: CardPlayer, { width, height }: PosterSize): UiBox => {
  const { gap } = MEASURES.tall;
  const side = column([who(shared, player, MEASURES.tall, width), tallHaul(shared.totals, width)], { width, gap: 20 });
  const heroHeight = height - gap - heightWithin(side, width);
  return column([hero(shared.best, MEASURES.tall, { width, height: heroHeight }), side], { gap });
};

const SHADING = {
  wide: ({ width, height }: PosterSize) => ({
    light: { x: width * 0.27, y: height * 0.42, radius: 330, strength: 0.28 },
    shades: [
      { left: width * 0.4, top: 0, width: width * 0.22, height, from: 0, to: 0.72, across: true },
      { left: width * 0.62, top: 0, width: width * 0.38, height, from: 0.72, to: 0.72 },
      { left: 0, top: height * 0.62, width, height: height * 0.38, from: 0, to: 0.9 },
    ],
  }),
  tall: ({ width, height }: PosterSize) => ({
    light: { x: width * 0.5, y: height * 0.28, radius: 440, strength: 0.3 },
    shades: [
      { left: 0, top: height * 0.32, width, height: height * 0.2, from: 0, to: 0.82 },
      { left: 0, top: height * 0.52, width, height: height * 0.48, from: 0.82, to: 0.94 },
    ],
  }),
} satisfies Record<CardCut, unknown>;

const hero = (best: DayBest, measures: CutMeasures, { width, height }: PosterSize): UiBox => {
  const { icon, title, detail, paid } = dayBestMoment(best);
  const told = column(
    [
      posterLine(title, "headline", measures.headline),
      detail && posterLine(detail, "plain", measures.detail, tone.muted),
      paid && prize(paid.icon, `${paid.value} ${paid.name}`, measures.paid, measures.paidIcon),
    ],
    { gap: 8, align: "center" },
  );
  const art = Math.min(measures.art, Math.floor(height - 8 - heightWithin(told, width)));
  return column([litPicture(iconUrl(icon, 256), art, HERO_GLOW[heroKind(best)]), told], {
    width,
    height,
    gap: 8,
    align: "center",
    justify: "center",
  });
};

const who = ({ realm, day, rank }: SharedDay, shown: CardPlayer, measures: CutMeasures, width: number) => {
  const { portrait, portraitGap, name, detail, prize: prizeSize, prizeIcon } = measures;
  const told = width - portrait - portraitGap;
  const aspect = realm.order === undefined ? null : orderAspect(realm.order);
  return row(
    [
      rimmedPortrait(
        shown.portrait,
        portrait,
        realm.order === undefined ? null : { url: iconUrl(orderMark(realm.order), 128), size: ORDER_MARK },
      ),
      column(
        [
          posterLine(shown.name, "name", name, aspect === null ? tone.ink : aspectTone[aspect]),
          posterLine(realm.name, "plain", detail, tone.muted),
          posterLine(`${words.day} ${day}`, "great", measures.day, tone.gold),
          rank &&
            prize(
              "victory",
              [`#${formatAmount(rank.to)}`, rankMove(rank), words.dayShare.rank].filter(Boolean).join(" "),
              prizeSize,
              prizeIcon,
            ),
        ],
        { width: told, gap: 2, align: "start" },
      ),
    ],
    { width, gap: portraitGap, align: "center" },
  );
};

const orderMark = (order: number): IconMeaning => {
  const aspect = orderAspect(order);
  return aspect === null ? orderMeaning(order) : aspectMeaning(aspect);
};

const wonCells = (totals: DayTotals) => dayTotalCells(totals).filter(({ total }) => (totals[total] ?? 0) > 0);

const HAUL_GAP = 10;

const wideHaul = (totals: DayTotals, width: number): UiBox => {
  const { haulIcon, haulValue, haulLabel } = MEASURES.wide;
  const cells = wonCells(totals);
  return inRows(cells, cells.length === 3 ? 3 : 2, width, ({ icon, value, name }, cellWidth) =>
    column(
      [
        image(iconUrl(icon, iconPixelsFor(haulIcon)), haulIcon),
        posterLine(value, "strong", haulValue),
        posterLine(name, "plain", haulLabel, tone.muted),
      ],
      { width: cellWidth, gap: 2, pad: [4, 0, 4, 0], align: "center" },
    ),
  );
};

const tallHaul = (totals: DayTotals, width: number): UiBox => {
  const { haulIcon, haulValue, haulLabel } = MEASURES.tall;
  return inRows(wonCells(totals), 2, width, ({ icon, value, name }, cellWidth) => {
    const told = cellWidth - haulIcon - 16;
    return row(
      [
        image(iconUrl(icon, iconPixelsFor(haulIcon)), haulIcon),
        column([posterLine(value, "strong", haulValue), posterLine(name, "plain", haulLabel, tone.muted)], {
          width: told,
          align: "start",
        }),
      ],
      { width: cellWidth, gap: 16, pad: [6, 0, 6, 0], align: "center" },
    );
  });
};

type HaulCell = ReturnType<typeof dayTotalCells>[number];

const inRows = (
  cells: HaulCell[],
  most: number,
  width: number,
  tile: (cell: HaulCell, width: number) => UiBox,
): UiBox => {
  const rows = Array.from({ length: Math.ceil(cells.length / most) }, (_, at) =>
    cells.slice(at * most, (at + 1) * most),
  );
  return column(
    rows.map((inRow) => {
      const cellWidth = (width - HAUL_GAP * (inRow.length - 1)) / inRow.length;
      return row(
        inRow.map((cell) => tile(cell, cellWidth)),
        { gap: HAUL_GAP },
      );
    }),
    { gap: HAUL_GAP },
  );
};

const foot = ({ foot: height, footSize, lockup }: CutMeasures, width: number): UiBox => {
  const said = (value: string) => posterLine(value, "foot", footSize);
  return row(
    [
      image(AGE_LOCKUP.frontier, Math.round(lockup * LOCKUP_SHAPE), { height: lockup }),
      said(words.dayShare.playFree),
      said(window.location.host),
    ],
    { width, height, align: "center", justify: "between", gap: 16 },
  );
};

const prize = (icon: IconMeaning, told: string, size: number, iconSize: number): UiBox =>
  row([image(iconUrl(icon, iconPixelsFor(iconSize)), iconSize), posterLine(told, "strong", size, tone.gold)], {
    gap: 6,
    align: "center",
  });

const iconPixelsFor = (size: number): IconPixels => (size > 64 ? 128 : 64);
