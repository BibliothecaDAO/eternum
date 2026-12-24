import type { HudLook } from "@/three/ui/hud-look";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import { ownerTint } from "@/three/ui/map-tints";
import type { TroopSide } from "@/three/ui/parts/map-label";
import { kitOf } from "@/three/ui/ui-kit";
import {
  column,
  image,
  row,
  text,
  type UiBox,
  type UiChildren,
  type UiColor,
  type UiNode,
  type UiTextStyle,
} from "@/three/ui/ui-node";
import type { PlayerNameReading } from "@/hooks/use-player-profile";
import { type SeatSide, type Side, STAMINA_SEGMENT } from "@/tokens";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { writtenPlayerName } from "@/ui/design-system/kit/written-player-name";
import { aspectName, type AspectId, formatDuration, layerName } from "@bibliothecadao/types";

import type { ArmyView } from "./army-detail";
import { oathSocket } from "./army-parts";
import { reachMark } from "../depth-art";
import { type BaneCut, cutFigure, cutLine } from "../frame/bane-cut";
import { relicDock, type RelicDockView } from "../relics/relic-dock-screen";
import { combatMarkOf } from "../sites/combat-mark";
import { unitDetailsTip } from "../troops/unit-details-screen";
import type { UnitDetailsSubject } from "../troops/unit-details";
import { deepPoison } from "./deep-poison-screen";

interface HeldOath {
  icon: IconMeaning;
  name: string;
  effect: string;
  figure: string;
  unit: string;
}

interface ArmyOwner {
  reading: PlayerNameReading;
  nameAspect: AspectId | null;
  aspect: AspectId | null;
  sealed: boolean;
  seat: SeatSide | null;
}

export interface ArmyPanelView {
  label: string;
  side: Side | null;
  army: ArmyView;
  unit?: UnitDetailsSubject;
  owner?: ArmyOwner;
  bane?: BaneCut;
  oaths: { held: readonly HeldOath[]; slots: number; most: number; hint: boolean; toggleHint: () => void } | null;
  refill?: { control: (look: HudLook) => UiNode };
  relics?: RelicDockView;
  fillRelics?: (look: HudLook) => UiNode;
  receipt?: (look: HudLook) => UiNode;
  combat?: (space: FrameSpace) => UiChildren;
  openWhole?: () => void;
  asking?: { busy: boolean; remove: () => void; cancel: () => void };
  note?: (look: HudLook) => UiNode | undefined;
  foot: (look: HudLook) => UiChildren;
  close: () => void;
}

const NARROW_PHONE = 400;
const PORTRAIT = { wide: 52, narrow: 44 } as const;

export const armyPanel = (view: ArmyPanelView, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  if (view.combat && view.openWhole && look.phone) return lowArmyFight(view, view.combat(space), view.openWhole, space);
  const [, right, , left] = look.window.bodyPad;
  const inner = width - left - right;
  const combat = view.asking ? undefined : view.combat?.(space);
  return kitOf(look).frame({
    ...(view.asking
      ? { title: view.label }
      : { title: { spoken: view.label }, cue: [armyName(view, space, combat === undefined)] }),
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-army-side": view.side ?? "" },
    body: [view.asking ? deleteQuestion(view.asking, look) : armyFacts(view, combat, space, inner)],
    note: view.asking ? undefined : view.note?.(look),
    actions: view.asking ? undefined : view.foot(look),
  });
};

const lowArmyFight = (view: ArmyPanelView, fight: UiChildren, openWhole: () => void, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  return kitOf(look).frame({
    title: { spoken: view.label },
    cue: [
      row(
        [
          column(
            [
              text(view.label, look.windowTitle(width), look.tone.ink, {
                element: { tag: "h2" },
                lines: 1,
                shrink: true,
              }),
              row([view.owner && ownerName(view.owner, look), relation(view.side, look)], { gap: 8, align: "center" }),
            ],
            { gap: 2, grow: 1 },
          ),
          kitOf(look).iconButton(words.unitDetails.oaths, iconUrl("help"), openWhole, { size: "small" }),
        ],
        { gap: 8, grow: 1, align: "center" },
      ),
    ],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-army-side": view.side ?? "" },
    body: [column(fight, { gap: 8 })],
    note: view.note?.(look),
    actions: view.foot(look),
  });
};

const armyFacts = (view: ArmyPanelView, combat: UiChildren | undefined, space: FrameSpace, inner: number): UiBox => {
  const { look, width } = space;
  return column(
    [
      view.owner ? ownerLine(view.owner, view.side, look) : relation(view.side, look),
      ...(combat ?? []),
      fillingLine(view, look),
      view.bane && cutLine(look, view.bane),
      view.army.drain && deepPoison(view.army.drain, look, inner),
      view.oaths &&
        (view.side === "own" || view.oaths.held.length > 0) &&
        oathsHeld(view.oaths, view.side === "own", look),
      view.oaths && view.oaths.held.length > 0 && oathEffects(view.oaths.held, look),
      view.relics && relicDock(view.relics, look, inner, view.fillRelics?.(look)),
      view.receipt?.(look),
    ],
    { gap: width <= NARROW_PHONE ? 4 : 8 },
  );
};

const ownerName = ({ reading, nameAspect, sealed }: ArmyOwner, look: HudLook): UiNode =>
  kitOf(look).name({
    ...writtenPlayerName(reading),
    tint: nameAspect === null ? look.tone.ink : look.aspect[nameAspect],
    seal: sealed ? { iconUrl: iconUrl("final-seal"), label: words.shop.sealHolder } : undefined,
  });

const ownerLine = (owner: ArmyOwner, side: Side | null, look: HudLook): UiBox => {
  const { reading, aspect, seat } = owner;
  const { type, tone } = look;
  return row(
    [
      seat && seatMark(seat, reading.text, look),
      ownerName(owner, look),
      aspect !== null && image(iconUrl(aspectMeaning(aspect)), 18),
      aspect !== null && text(aspectName(aspect), type.label, tone.muted),
      relation(side, look),
    ],
    { gap: 6, wrap: true, align: "center", element: { tag: "div", attributes: { "data-army-owner": "" } } },
  );
};

const seatMark = (seat: SeatSide, name: string, look: HudLook): UiNode | null => {
  const letter = name.trim().charAt(0).toUpperCase();
  return seat.seat === null || !letter
    ? null
    : kitOf(look).mark({ sign: letter, label: name, size: 20, tint: ownerTint(seat) });
};

const relation = (side: Side | null, look: HudLook): UiNode | null =>
  side === "ally" || side === "enemy"
    ? kitOf(look).chip(words.armyInspect.relation[side], { tint: look.tone[side] })
    : null;

const FACE_SIDES = {
  own: "own",
  ally: "ally",
  enemy: "foe",
  neutral: "none",
} as const satisfies Record<Side, TroopSide>;

const portraitOf = (
  { army: { art, category, ethereal }, side, unit }: ArmyPanelView,
  size: number,
  look: HudLook,
): UiNode => {
  const combat = category && combatMarkOf(category);
  const face = {
    side: side === null ? "none" : FACE_SIDES[side],
    marks: {
      bottomRight: combat && { iconUrl: iconUrl(combat.icon), label: combat.label, size: 20 as const },
      bottomLeft:
        ethereal === undefined
          ? undefined
          : { iconUrl: iconUrl(reachMark(ethereal)), label: layerName(ethereal), size: 20 as const },
    },
  };
  return kitOf(look).portrait(iconUrl(art, 128), false, size, unit ? { ...face, ...unitDetailsTip(unit, look) } : face);
};

const deleteQuestion = ({ busy, remove, cancel }: NonNullable<ArmyPanelView["asking"]>, look: HudLook): UiBox =>
  kitOf(look).confirm({
    title: words.armyManagement.confirmDelete,
    lines: [words.armyManagement.loss],
    verb: words.armyManagement.remove,
    keepWord: words.cancel,
    kind: "danger",
    keep: cancel,
    act: remove,
    busy: busy ? words.armyManagement.remove : undefined,
  });

const armyName = (view: ArmyPanelView, { look, width }: FrameSpace, pictured: boolean): UiBox =>
  row(
    [
      pictured && portraitOf(view, width <= NARROW_PHONE ? PORTRAIT.narrow : PORTRAIT.wide, look),
      column(
        [
          text(view.label, look.windowTitle(width), look.tone.ink, { element: { tag: "h2" }, lines: 1, shrink: true }),
          staminaLine(view, look),
        ],
        { gap: 4, grow: 1 },
      ),
    ],
    {
      gap: 10,
      grow: 1,
      align: "center",
      element: { tag: "div", attributes: { "data-army-step": "stats" } },
    },
  );

const staminaFigure = (
  { bane }: ArmyPanelView,
  look: HudLook,
  line: string,
  style: UiTextStyle,
  color: UiColor,
): UiNode => (bane ? cutFigure(look, line, style, bane) : text(line, style, color));

const barTint = ({ side, owner }: ArmyPanelView): UiColor | undefined => {
  const holder = side ?? owner?.seat;
  return holder && holder !== "own" ? ownerTint(holder) : undefined;
};

const staminaLine = (view: ArmyPanelView, look: HudLook): UiBox | undefined => {
  const { stamina } = view.army;
  if (!stamina) return undefined;
  const reading = words.staminaReading(stamina.current, stamina.max);
  return row(
    [
      image(iconUrl("stamina"), 14),
      kitOf(look).bar({
        label: words.stamina,
        value: stamina.current,
        max: stamina.max,
        segment: STAMINA_SEGMENT,
        tint: barTint(view),
        grow: 1,
      }),
      stamina.current < stamina.max
        ? staminaFigure(view, look, reading, look.type.strong, look.tone.ink)
        : text(reading, look.type.strong, look.tone.ink),
    ],
    { gap: 8, align: "center", element: { tag: "span", attributes: { "data-stamina-line": "" } } },
  );
};

const fillingLine = (view: ArmyPanelView, look: HudLook): UiBox | undefined => {
  const { refill } = view;
  const { secondsToFull } = view.army;
  const fullIn = secondsToFull !== undefined && secondsToFull > 0;
  if (!refill && !fullIn) return undefined;
  return row(
    [
      refill?.control(look),
      refill && column([], { grow: 1 }),
      fullIn &&
        staminaFigure(view, look, `${words.fullIn} ${formatDuration(secondsToFull)}`, look.type.label, look.tone.muted),
    ],
    { gap: 8, align: "center", wrap: true },
  );
};

const oathsHeld = (
  { held, slots, most, hint, toggleHint }: NonNullable<ArmyPanelView["oaths"]>,
  isOwn: boolean,
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  return column(
    [
      row(
        [
          text(words.unitDetails.oaths, type.labelStrong, tone.ink),
          text(words.researchTree.oathsHeld(held.length, slots), type.labelStrong, tone.muted),
          ...Array.from({ length: most }, (_, index) =>
            oathSocket(
              held[index] ?? (index < slots ? "open" : "locked"),
              look,
              isOwn && index < slots ? toggleHint : undefined,
            ),
          ),
        ],
        {
          gap: 4,
          align: "center",
          element: {
            tag: "div",
            label: words.researchTree.oathSlots(slots),
            attributes: { role: "group", "data-oath-slots": String(slots) },
          },
        },
      ),
      isOwn &&
        hint &&
        text(words.researchTree.oathEarn, type.label, tone.ink, {
          element: { tag: "p", attributes: { role: "status" } },
        }),
    ],
    { gap: 8 },
  );
};

const oathEffects = (held: readonly HeldOath[], { type, tone }: HudLook): UiBox =>
  column(
    held.map(({ name, figure, unit }) =>
      row(
        [
          text(name, type.strong, tone.gold),
          text(figure, type.strong, tone.good),
          text(unit, type.body, tone.muted, { shrink: true }),
        ],
        { key: name, gap: 6, element: { tag: "li" } },
      ),
    ),
    { gap: 4, element: { tag: "ol", attributes: { "data-oath-effects": "" } } },
  );
