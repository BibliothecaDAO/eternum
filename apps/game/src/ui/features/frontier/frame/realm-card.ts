import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import type { GloryTier } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

import { art, HUD_PART, storeColor } from "./frame-marks";
import { type Landing, withLanding } from "./landings";
import type { StoreFigure } from "./store-figures";

const CARD_TALLEST = 640;
const WORDS_PAD = 10;
const COLUMN_CELL_HEIGHT = 76;
const BLOCK_HEIGHT = 60;

export interface CardCell {
  key: string;
  icon: IconMeaning;
  value?: string;
  valueColor?: UiColor;
  caption?: { text: string; color: UiColor };
  label: string;
  flyTarget?: string;
  landing?: Landing;
  open?: boolean;
  press?: () => void;
  attributes: Readonly<Record<string, string>>;
}

export interface RankUpView {
  name: string;
  need?: { amount: string; icon?: IconMeaning };
  lockedLine: string;
  busy?: string;
  upgrade?: () => void;
}

export interface RealmCardView {
  name: string;
  sealed: boolean;
  gloryTier?: GloryTier;
  crest: { icon: IconMeaning; color: UiColor };
  aspect?: { icon: IconMeaning; name: string; tip?: string };
  rank: string;
  stores: readonly CardCell[];
  troops: readonly CardCell[];
  bag: readonly CardCell[];
  storeCard?: UiNode;
  rankUp?: RankUpView;
  close?: () => void;
}

export const storeCell = (
  look: HudLook,
  figure: StoreFigure,
  { fallback, open, press }: { fallback?: string; open: boolean; press?: () => void },
): CardCell => ({
  key: figure.kind,
  icon: figure.icon,
  value: figure.value,
  valueColor: storeColor(look, figure.tone),
  caption: figure.rate
    ? figure.cut
      ? { text: `${figure.rate} ${figure.cut.mark}`, color: look.tone.bane }
      : { text: figure.rate, color: look.tone.good }
    : fallback === undefined
      ? undefined
      : { text: fallback, color: look.tone.muted },
  label: figure.rate && figure.cut ? `${figure.line} · ${figure.cut.line}` : figure.line,
  landing: figure.landing,
  flyTarget: figure.flyTarget,
  open,
  press,
  attributes: { "data-store": figure.kind },
});

export const realmCardInside = (look: HudLook, width: number): number => {
  const [, right, , left] = look.window.bodyPad;
  return width - left - right;
};

export const realmCard = (look: HudLook, view: RealmCardView, width: number): UiBox => {
  const inner = realmCardInside(look, width);
  const rows = [
    { key: "stores", cells: view.stores, label: undefined },
    { key: "troops", cells: view.troops, label: undefined },
    { key: "bag", cells: view.bag, label: words.realmCard.bag },
  ].filter(({ cells }) => cells.length > 0);
  return kitOf(look).frame({
    title: view.name,
    label: words.realm,
    cue: view.sealed ? [art("final-seal", 20)] : undefined,
    closing: view.close && { label: words.close, iconUrl: iconUrl("close"), close: view.close },
    width,
    maxHeight: CARD_TALLEST,
    attributes: HUD_PART,
    body: [
      standingLine(look, view),
      column(
        rows.map((cells) => cellRow(look, cells, inner)),
        { element: { tag: "div", label: words.realmCard.stores, attributes: { role: "group" } } },
      ),
      view.storeCard,
      view.rankUp && nextRank(look, view.rankUp),
    ],
  });
};

const crestMark = (
  look: HudLook,
  { crest, aspect, name }: Pick<RealmCardView, "crest" | "aspect" | "name">,
  size: 32 | 46,
): UiBox =>
  kitOf(look).mark({
    shape: "shield",
    size,
    iconUrl: iconUrl(crest.icon),
    tint: crest.color,
    label: aspect?.name ?? name,
    tip: aspect?.tip,
  });

const standingOf = ({ aspect, rank }: Pick<RealmCardView, "aspect" | "rank">): string =>
  aspect ? `${aspect.name} · ${rank}` : rank;

const standingLine = (look: HudLook, view: RealmCardView): UiBox =>
  row([crestMark(look, view, 32), text(standingOf(view), look.type.strong, look.tone.ink, { lines: 1 })], {
    gap: 10,
    align: "center",
  });

const realmName = (
  look: HudLook,
  { name, gloryTier, sealed }: Pick<RealmCardView, "name" | "gloryTier" | "sealed">,
): UiBox =>
  row([kitOf(look).name({ name, size: "place", tint: "gold", glory: gloryTier }), sealed && art("final-seal", 20)], {
    gap: 4,
    align: "center",
  });

const stockCells = ({ stores, troops }: Pick<RealmCardView, "stores" | "troops">): readonly CardCell[] => [
  ...stores,
  ...troops.filter(({ value }) => value !== "0"),
];

export const stockBlock = (
  look: HudLook,
  { crest, name, sealed, gloryTier, aspect, rank, ...view }: RealmCardView,
  { open, press }: { open: boolean; press: () => void },
): UiBox =>
  kitOf(look).panel({
    face: "button",
    pointed: true,
    chosen: open,
    press,
    label: name,
    height: BLOCK_HEIGHT,
    pad: [0, 24, 0, 16],
    align: "center",
    justify: "center",
    attributes: { ...HUD_PART, "aria-expanded": String(open), "data-frame-realm": "" },
    body: [
      row(
        [
          crestMark(look, { crest, name, aspect }, 46),
          column(
            [
              realmName(look, { name, gloryTier, sealed }),
              text(standingOf({ aspect, rank }), look.type.label, look.tone.muted, { lines: 1 }),
            ],
            { gap: 1 },
          ),
          kitOf(look).rule({ height: 32, tint: "lineStrong" }),
          ...stockCells(view).map((cell) => stockFigure(look, cell)),
        ],
        { gap: 12, align: "center" },
      ),
    ],
  });

const stockFigure = (
  look: HudLook,
  { key, icon, value, valueColor, label, landing, flyTarget, attributes }: CardCell,
) =>
  withLanding(
    look,
    row([art(icon, 22), text(value ?? "", look.type.strong, valueColor ?? look.tone.ink, { lines: 1 })], {
      key,
      gap: 4,
      align: "center",
      element: {
        tag: "span",
        label,
        tip: label,
        attributes: { role: "img", ...attributes, ...(flyTarget !== undefined && { "data-fly-target": flyTarget }) },
      },
    }),
    landing,
  );

const cellRow = (
  look: HudLook,
  { key, cells, label }: { key: string; cells: readonly CardCell[]; label?: string },
  width: number,
): UiBox => {
  return row(
    cells.map((cell) => cardCell(look, cell, width / cells.length)),
    {
      key,
      pad: [6, 0, 6, 0],
      align: "stretch",
      element: {
        tag: "ol",
        label,
        attributes: key === "bag" ? { "data-realm-bag": "" } : {},
      },
    },
  );
};

const cardCell = (look: HudLook, cell: CardCell, width: number): UiBox => {
  const { key, icon, value, valueColor, caption, label, open, press, flyTarget, attributes } = cell;
  const figure = kitOf(look).figure({
    key,
    iconUrl: iconUrl(icon),
    value,
    tint: valueColor,
    caption: caption?.text,
    captionTint: caption?.color,
    size: "small",
    layout: "stacked",
    width,
    height: COLUMN_CELL_HEIGHT,
    label,
    tip: label,
    press,
    expanded: press && open,
    attributes: { ...attributes, ...(flyTarget !== undefined && { "data-fly-target": flyTarget }) },
  });
  return withLanding(look, figure, cell.landing);
};

const nextRank = (look: HudLook, rankUp: RankUpView): UiBox => {
  const { type, tone } = look;
  return column([
    row(
      [
        column(
          [
            text(words.realmCard.nextRank, type.labelLight, tone.muted, { lines: 1 }),
            text(rankUp.name, type.strong, tone.ink, { lines: 1, shrink: true }),
          ],
          { grow: 1 },
        ),
        raiseTheRealm(look, rankUp),
      ],
      { gap: 8, align: "center", pad: [8, WORDS_PAD, 0, WORDS_PAD] },
    ),
  ]);
};

const raiseTheRealm = (look: HudLook, rankUp: RankUpView): UiBox =>
  rankUp.upgrade ? upgradeButton(look, rankUp.upgrade, rankUp.busy) : lockedRank(look, rankUp);

const lockedRank = (look: HudLook, { need, lockedLine }: RankUpView): UiBox => {
  const locked = kitOf(look).chip(need ? `${words.realmCard.needs} ${need.amount}` : words.upgrade, {
    iconUrl: iconUrl("lock"),
    label: lockedLine,
    tip: lockedLine,
    end: need?.icon && art(need.icon, 18),
  });
  return {
    ...locked,
    element: { ...locked.element!, attributes: { ...locked.element?.attributes, "data-realm-castle": "" } },
  };
};

const upgradeButton = (look: HudLook, upgrade: () => void, busy: string | undefined): UiBox => {
  const { element, ...box } = kitOf(look).button(words.upgrade, upgrade, {
    kind: "primary",
    size: "small",
    busy,
    iconUrl: iconUrl("upgrade"),
  });
  return {
    ...box,
    element: element && { ...element, attributes: { ...element.attributes, "data-realm-castle": "" } },
  };
};
