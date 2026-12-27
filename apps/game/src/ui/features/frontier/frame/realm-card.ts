import type { HudLook } from "@/three/ui/hud-look";
import { footButton, kitOf } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, row, text, type UiBox, type UiColor, type UiImage, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { art, HUD_PART, storeColor } from "./frame-marks";
import type { StoreFigure } from "./store-figures";

const WORDS_PAD = 10;
const COLUMN_CELL_HEIGHT = 76;

export interface CardCell {
  key: string;
  icon: IconMeaning;
  value?: string;
  valueColor?: UiColor;
  caption?: { text: string; color: UiColor; sign?: UiImage };
  label: string;
  flyTarget?: string;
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
  close?: () => void;
}

const toldBelow = ({ tone }: HudLook): CardCell["caption"] => ({ text: "", color: tone.muted });

const storeCaption = (look: HudLook, { rate, cut }: StoreFigure, fallback: string | undefined): CardCell["caption"] => {
  const { tone } = look;
  if (rate && cut) return { text: rate, color: tone.bane, sign: kitOf(look).turnSign(cut.mark, tone.bane) };
  if (rate) return { text: rate, color: tone.good };
  return fallback === undefined ? undefined : { text: fallback, color: tone.muted };
};

export const storeCell = (
  look: HudLook,
  figure: StoreFigure,
  { fallback, open, press }: { fallback?: string; open: boolean; press?: () => void },
): CardCell => ({
  key: figure.kind,
  icon: figure.icon,
  value: figure.value,
  valueColor: storeColor(look, figure.tone),
  caption: open ? toldBelow(look) : storeCaption(look, figure, fallback),
  label: figure.rate && figure.cut ? `${figure.line} · ${figure.cut.line}` : figure.line,
  flyTarget: figure.flyTarget,
  open,
  press,
  attributes: { "data-store": figure.kind, ...(figure.rate && figure.cut && { "data-bane-sign": figure.cut.mark }) },
});

export const realmCardInside = (look: HudLook, width: number): number => {
  const [, right, , left] = look.window.bodyPad;
  return width - left - right;
};

export const realmCard = (look: HudLook, view: RealmCardView, width: number, room: number): UiBox => {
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
    maxHeight: room,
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

const PLATE = { height: 68, crest: 46, side: 12, gap: 8, leastName: 168, between: 4 } as const;
const ROOMY = { apart: 12, within: 4 } as const;
const TIGHT = { apart: 6, within: 2 } as const;

const stockLines = (
  look: HudLook,
  lines: readonly (readonly CardCell[])[],
  { apart, within }: typeof ROOMY | typeof TIGHT,
) => {
  const stock = column(
    lines.map((cells) =>
      row(
        cells.map((cell) => stockFigure(look, cell, within)),
        { gap: apart, align: "center" },
      ),
    ),
    { gap: PLATE.between },
  );
  return { stock, apart, width: Math.ceil(sizeWithin(stock, Infinity).width) + 2 * apart };
};

export const realmPlate = (
  look: HudLook,
  view: RealmCardView,
  { open, press }: { open: boolean; press: () => void },
  room: number,
): UiBox => {
  const troops = view.troops.filter(({ value }) => value !== "0");
  const all = [...view.stores, ...troops];
  const beside = PLATE.crest + PLATE.gap;
  const inner = room - 2 * PLATE.side - beside;
  const written = (width?: number) =>
    column(
      [
        row(
          [
            text(view.name, look.type.place, look.tone.ink, { lines: 1, shrink: true }),
            view.sealed && art("final-seal", 20),
          ],
          {
            gap: 4,
            align: "center",
          },
        ),
        text(standingOf(view), look.type.label, look.tone.muted, { lines: 1, shrink: true }),
      ],
      { gap: 1, width },
    );
  const wanted = Math.max(PLATE.leastName - beside, Math.ceil(sizeWithin(written(), Infinity).width));
  const onTwoLines = stockLines(look, troops.length > 0 ? [view.stores, troops] : [view.stores], TIGHT);
  const {
    stock,
    apart,
    width: taken,
  } = [stockLines(look, [all], ROOMY), stockLines(look, [all], TIGHT)].find(({ width }) => wanted + width <= inner) ??
  onTwoLines;
  const nameWidth = Math.min(wanted, inner - taken);
  const width = 2 * PLATE.side + beside + nameWidth + taken;
  return kitOf(look).stoneBar(
    [
      {
        key: "realm",
        width,
        chosen: open,
        inside: row(
          [
            row([crestMark(look, view, PLATE.crest), written(nameWidth)], { gap: PLATE.gap, align: "center" }),
            kitOf(look).rule({ height: 32, tint: "lineStrong" }),
            stock,
          ],
          { gap: apart, align: "center" },
        ),
        element: footButton({
          spoken: view.name,
          press,
          attributes: { ...HUD_PART, "aria-expanded": String(open), "data-frame-realm": "" },
        }),
      },
    ],
    { height: PLATE.height },
  );
};

const stockFigure = (
  look: HudLook,
  { key, icon, value, valueColor, label, flyTarget, attributes }: CardCell,
  within: number,
) =>
  row([art(icon, 22), text(value ?? "", look.type.strong, valueColor ?? look.tone.ink, { lines: 1 })], {
    key,
    gap: within,
    align: "center",
    element: {
      tag: "span",
      label,
      tip: label,
      attributes: { role: "img", ...attributes, ...(flyTarget !== undefined && { "data-fly-target": flyTarget }) },
    },
  });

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
  return kitOf(look).figure({
    key,
    iconUrl: iconUrl(icon),
    value,
    tint: valueColor,
    caption: caption?.text,
    captionTint: caption?.color,
    captionSign: caption?.sign,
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
