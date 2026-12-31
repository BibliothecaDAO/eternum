import { placeMarks } from "./places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiColor, type UiImage, type UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { art, HUD_PART, storeColor } from "./frame-marks";
import { compactMarkUrl } from "./silhouettes";
import type { StoreFigure } from "./store-figures";

const STORE_HEIGHT = 44;

export interface CardCell {
  key: string;
  name: string;
  icon: IconMeaning;
  value?: string;
  valueColor?: UiColor;
  caption?: { text: string; color: UiColor; sign?: UiImage };
  label: string;
  flyTarget?: string;
  jolt?: number;
  reading?: { text: string; color: UiColor };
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

const storeCaption = (look: HudLook, { rate, cut }: StoreFigure, name: string): CardCell["caption"] => {
  const { tone } = look;
  if (rate && cut) return { text: rate, color: tone.bane, sign: kitOf(look).turnSign(cut.mark, tone.bane) };
  if (rate) return { text: rate, color: tone.good };
  return { text: name, color: tone.muted };
};

export const storeCell = (
  look: HudLook,
  figure: StoreFigure,
  { name, open, press }: { name: string; open: boolean; press?: () => void },
): CardCell => ({
  key: figure.kind,
  name,
  icon: figure.icon,
  value: figure.value,
  valueColor: storeColor(look, figure.tone),
  caption: open ? toldBelow(look) : storeCaption(look, figure, name),
  label: figure.rate && figure.cut ? `${figure.line} · ${figure.cut.line}` : figure.line,
  flyTarget: figure.flyTarget,
  jolt: figure.jolt,
  reading: figure.rate ? { text: figure.rate, color: look.tone.good } : undefined,
  open,
  press,
  attributes: { "data-store": figure.kind, ...(figure.rate && figure.cut && { "data-bane-sign": figure.cut.mark }) },
});

export const realmCardInside = (look: HudLook, width: number): number => {
  const [, right, , left] = look.window.bodyPad;
  return width - left - right;
};

export const realmCard = (look: HudLook, view: RealmCardView, width: number, room: number): UiBox => {
  const { frame, rule } = kitOf(look);
  const stores = [...view.stores, ...view.troops];
  const rank = row(
    [
      view.aspect && crestMark(look, view, 32),
      text(standingOf(view), look.type.strong, look.tone.gold, { grow: 1, lines: 1 }),
      view.sealed && art("final-seal", 22),
    ],
    { align: "center", gap: 8 },
  );

  return frame({
    title: words.realm,
    heading: view.name,
    iconUrl: placeMarks.realm,
    layer: view.close && { modal: false, close: view.close, closesOutside: !look.phone },
    closing: view.close && { label: words.close, close: view.close },
    width,
    maxHeight: room,
    attributes: HUD_PART,
    body: [
      rank,
      column(
        stores.flatMap((cell, index) => [index > 0 && rule(), cardCell(look, cell), cell.open && view.storeCard]),
        { element: { tag: "div", label: words.realmCard.stores, attributes: { role: "group" } } },
      ),
      view.bag.length > 0 &&
        column([rule({ word: words.realmCard.bag }), ...view.bag.map((cell) => cardCell(look, cell))], {
          element: { tag: "ol", label: words.realmCard.bag, attributes: { "data-realm-bag": "" } },
        }),
    ],
    note: view.rankUp && nextRank(look, view.rankUp),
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
    iconUrl: courtIcon(crest.icon),
    tint: crest.color,
    label: aspect?.name ?? name,
    tip: aspect?.tip,
  });

const standingOf = ({ aspect, rank }: Pick<RealmCardView, "aspect" | "rank">): string =>
  aspect ? `${aspect.name} · ${rank}` : rank;

const cardCell = (look: HudLook, cell: CardCell): UiBox => {
  const { key, name, icon, value, valueColor, caption, label, open, press, flyTarget, attributes } = cell;
  const { type, tone } = look;
  return kitOf(look).panel({
    key,
    face: "bare",
    chosen: open,
    height: STORE_HEIGHT,
    pad: [0, 8, 0, 8],
    justify: "center",
    label,
    tip: label,
    press,
    attributes: {
      ...attributes,
      ...(!press && { role: "img" }),
      ...(flyTarget && { "data-fly-target": flyTarget }),
      ...(press && open !== undefined && { "aria-expanded": String(open) }),
    },
    body: [
      row(
        [
          image(compactMarkUrl(icon), 24),
          text(name, type.body, open ? tone.gold : tone.ink, { grow: 1, lines: 1, shrink: true }),
          !open &&
            cell.reading &&
            text(cell.reading.text, type.label, caption?.color ?? cell.reading.color, { lines: 1 }),
          !open && caption?.sign,
          open && art("check", 16),
          value !== undefined && text(value, type.strong, valueColor ?? tone.ink, { lines: 1 }),
        ],
        { gap: 8, align: "center" },
      ),
    ],
  });
};

const nextRank = (look: HudLook, rankUp: RankUpView): UiBox => {
  const { type, tone } = look;
  return row(
    [
      column(
        [
          text(words.realmCard.nextRank, type.label, tone.muted, { lines: 1 }),
          text(rankUp.name, type.strong, tone.ink, { lines: 1, shrink: true }),
        ],
        { grow: 1 },
      ),
      rankUp.upgrade ? upgradeButton(look, rankUp.upgrade, rankUp.busy) : lockedRank(look, rankUp),
    ],
    { gap: 8, align: "center" },
  );
};

const lockedRank = (look: HudLook, { need, lockedLine }: RankUpView): UiBox => {
  const locked = kitOf(look).chip(need ? `${words.realmCard.needs} ${need.amount}` : words.upgrade, {
    iconUrl: courtIcon("lock"),
    label: lockedLine,
    tip: lockedLine,
    end: need?.icon && image(compactMarkUrl(need.icon), 18),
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
    iconUrl: courtIcon("upgrade"),
  });
  return {
    ...box,
    element: element && { ...element, attributes: { ...element.attributes, "data-realm-castle": "" } },
  };
};
