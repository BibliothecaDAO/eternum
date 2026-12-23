import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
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
  crest: { icon: IconMeaning; color: UiColor };
  aspect?: { icon: IconMeaning; name: string; tip?: string };
  rank: string;
  stores: readonly CardCell[];
  troops: readonly CardCell[];
  bag: readonly CardCell[];
  storeCard?: UiNode;
  rankUp?: RankUpView;
  home?: () => void;
  ownCard?: { open: boolean; press: () => void };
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
        rows.map(({ key, cells, across, label }) => cellRow(look, { key, cells, across, label }, inner)),
        { element: { tag: "div", label: words.realmCard.stores, attributes: { role: "group" } } },
      ),
      view.storeCard,
      view.rankUp && nextRank(look, view.rankUp),
    ],
  });
};

const cardHead = (look: HudLook, view: RealmCardView): UiBox => {
  const { name, sealed, crest, aspect, rank, home, ownCard, close } = view;
  const { type, tone } = look;
  const press = ownCard?.press ?? home;
  const identity = kitOf(look).panel({
    face: press ? "quiet" : "bare",
    grow: 1,
    pad: [2, WORDS_PAD, 2, 4],
    label: !ownCard && home ? words.showMyRealm : name,
    tip: aspect?.tip,
    press,
    disabled: !press,
    chosen: ownCard?.open,
    attributes: ownCard ? { "aria-expanded": String(ownCard.open) } : undefined,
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
                  text(name, type.place, tone.gold, {
                    lines: 1,
                    shrink: true,
                  }),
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

export const realmStrip = (look: HudLook, view: RealmCardView, marks: readonly UiNode[]): UiBox => {
  const { rankUp } = view;
  return kitOf(look).panel({
    face: "strip",
    section: true,
    pad: [6, WORDS_PAD, 6, 6],
    label: view.name,
    attributes: HUD_PART,
    body: [
      row(
        [
          cardHead(look, view),
          rankUp && text(rankUp.name, look.type.strong, look.tone.ink, { lines: 1 }),
          rankUp && raiseTheRealm(look, rankUp),
          ...marks,
        ],
        { gap: 8, align: "center" },
      ),
    ],
  });
};

export const stockCells = ({ stores, troops }: RealmCardView): readonly CardCell[] => [
  ...stores,
  ...troops.filter(({ value }) => value !== "0"),
];

export const stockBlock = (
  look: HudLook,
  cells: readonly CardCell[],
  { open, press }: NonNullable<RealmCardView["ownCard"]>,
): UiBox =>
  kitOf(look).panel({
    face: "quiet",
    chosen: open,
    press,
    label: words.realmCard.stores,
    height: look.control,
    pad: [0, 12, 0, 12],
    align: "center",
    justify: "center",
    attributes: { ...HUD_PART, "aria-expanded": String(open), "data-frame-realm": "" },
    body: [
      row(
        cells.map((cell) => stockFigure(look, cell)),
        { gap: 14, align: "center" },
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
