import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import type { GloryTier } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

import { art, closeButton, HUD_PART, storeColor } from "./frame-marks";
import { type Landing, withLanding } from "./landings";
import type { StoreFigure } from "./store-figures";

const CARD_ROOM = 4;
const WORDS_PAD = 10;
const ROW_CELL_HEIGHT = 40;
const COLUMN_CELL_HEIGHT = 76;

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
  home?: () => void;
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

export const realmCardInside = (look: HudLook, width: number): number => width - (look.frame.card.edge + CARD_ROOM) * 2;

export const realmCard = (look: HudLook, view: RealmCardView, width: number): UiBox => {
  const inner = realmCardInside(look, width);
  const rows = [
    { key: "stores", cells: view.stores, across: false, label: undefined },
    { key: "troops", cells: view.troops, across: true, label: undefined },
    { key: "bag", cells: view.bag, across: true, label: words.realmCard.bag },
  ].filter(({ cells }) => cells.length > 0);
  return kitOf(look).panel({
    face: "panel",
    section: true,
    width,
    gap: 8,
    pad: [10, CARD_ROOM, 10, CARD_ROOM],
    label: words.realm,
    attributes: HUD_PART,
    body: [
      cardHead(look, view),
      column(
        rows.flatMap(({ key, cells, across, label }) => [
          kitOf(look).rule(),
          cellRow(look, { key, cells, across, label }, inner),
        ]),
        { element: { tag: "div", label: words.realmCard.stores, attributes: { role: "group" } } },
      ),
      view.storeCard,
      view.rankUp && nextRank(look, view.rankUp),
    ],
  });
};

const cardHead = (
  look: HudLook,
  { name, sealed, gloryTier, crest, aspect, rank, home, close }: RealmCardView,
): UiBox => {
  const { type, tone } = look;
  const identity = kitOf(look).panel({
    face: "bare",
    grow: 1,
    label: home ? words.showMyRealm : name,
    tip: aspect?.tip,
    press: home,
    disabled: !home,
    body: [
      row(
        [
          kitOf(look).mark({
            shape: "shield",
            size: 46,
            iconUrl: iconUrl(crest.icon),
            tint: crest.color,
            label: aspect?.name ?? name,
          }),
          column(
            [
              row(
                [
                  kitOf(look).name({ name, size: "place", tint: "gold", glory: gloryTier }),
                  sealed && art("final-seal", 20),
                ],
                { gap: 4, align: "center" },
              ),
              row(
                [
                  aspect && art(aspect.icon, 16),
                  aspect && text(aspect.name, type.labelLight, tone.muted, { lines: 1, shrink: true }),
                  aspect && text("·", type.labelLight, tone.muted),
                  text(rank, type.labelLight, tone.muted),
                ],
                { gap: 4, align: "center" },
              ),
            ],
            { gap: 4, grow: 1 },
          ),
        ],
        { gap: 12, align: "center" },
      ),
    ],
  });
  return row([identity, close && closeButton(look, close, words.close)], {
    gap: 8,
    align: "center",
    pad: [0, WORDS_PAD, 0, WORDS_PAD],
  });
};

const cellRow = (
  look: HudLook,
  { key, cells, across, label }: { key: string; cells: readonly CardCell[]; across: boolean; label?: string },
  width: number,
): UiBox => {
  return row(
    cells.map((cell) => cardCell(look, cell, width / cells.length, across)),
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

const cardCell = (look: HudLook, cell: CardCell, width: number, across: boolean): UiBox => {
  const { key, icon, value, valueColor, caption, label, open, press, flyTarget, attributes } = cell;
  const figure = kitOf(look).figure({
    key,
    iconUrl: iconUrl(icon),
    value,
    tint: valueColor,
    caption: caption?.text,
    captionTint: caption?.color,
    size: "small",
    layout: across ? "beside" : "stacked",
    width,
    height: across ? ROW_CELL_HEIGHT : COLUMN_CELL_HEIGHT,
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
    kitOf(look).rule(),
    row(
      [
        column(
          [
            text(words.realmCard.nextRank, type.labelLight, tone.muted, { lines: 1 }),
            text(rankUp.name, type.strong, tone.ink, { lines: 1, shrink: true }),
          ],
          { grow: 1 },
        ),
        rankUp.upgrade ? upgradeButton(look, rankUp.upgrade, rankUp.busy) : lockedRank(look, rankUp),
      ],
      { gap: 8, align: "center", pad: [8, WORDS_PAD, 0, WORDS_PAD] },
    ),
  ]);
};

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
