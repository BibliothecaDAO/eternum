import { compactMarkUrl } from "../frame/silhouettes";
import type { HudLook } from "@/three/ui/hud-look";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import { ownerTint } from "@/three/ui/map-tints";
import { kitOf } from "@/three/ui/ui-kit";
import {
  column,
  image,
  row,
  text,
  type UiBox,
  type UiChildren,
  type UiColor,
  type UiTextStyle,
  type UiNode,
} from "@/three/ui/ui-node";
import type { PlayerNameReading } from "@/hooks/use-player-profile";
import { type SeatSide, type Side } from "@/tokens";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { writtenPlayerName } from "@/ui/design-system/kit/written-player-name";
import { aspectName, type AspectId, formatDuration, formatExact, layerName } from "@bibliothecadao/types";

import type { ArmyView } from "./army-detail";
import { armyOaths, type ArmyOathsView } from "./army-oaths-screen";
import { type BaneCut, cutFigure, cutLine } from "../frame/bane-cut";
import { relicDock, type RelicDockView } from "../relics/relic-dock-screen";
import { combatMarkOf } from "../sites/combat-mark";
import { unitDetailsTip } from "../troops/unit-details-screen";
import type { UnitDetailsSubject } from "../troops/unit-details";
import { deepPoison } from "./deep-poison-screen";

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
  oaths: ArmyOathsView | null;
  refill?: { control: (look: HudLook) => UiNode };
  relics?: RelicDockView;
  receipt?: (look: HudLook) => UiNode;
  combat?: (space: FrameSpace) => UiChildren;
  openWhole?: () => void;
  asking?: { busy: boolean; remove: () => void; cancel: () => void };
  note?: (look: HudLook) => UiNode | undefined;
  foot?: (look: HudLook) => UiChildren;
  close: () => void;
}

const NARROW_PHONE = 400;
const STAMINA_HEIGHT = 6;

const armyIdentity = (view: ArmyPanelView, look: HudLook) => {
  const { army, label } = view;
  return row(
    [
      image(iconUrl(army.art, 128), 48),
      column(
        [
          text(`${army.kind ?? label} · ${layerName(army.ethereal ?? 0)}`, look.type.strong, look.tone.gold),
          !view.asking && !(look.phone && view.combat && view.openWhole) && armyStrength(view, look, !view.combat),
        ],
        { grow: 1 },
      ),
    ],
    { gap: 8, align: "center" },
  );
};

export const armyPanel = (view: ArmyPanelView, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  if (view.combat && view.openWhole && look.phone) return lowArmyFight(view, view.combat(space), view.openWhole, space);
  const combat = view.asking ? undefined : view.combat?.(space);
  const controls = view.asking ? undefined : view.foot?.(look);
  return kitOf(look).frame({
    title: view.label,
    heading: words.army,
    context: armyIdentity(view, look),
    closing: { label: words.close, close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-army-side": view.side ?? "" },
    body: [view.asking ? deleteQuestion(view.asking, look) : armyFacts(view, combat, space)],
    note: view.asking ? undefined : view.note?.(look),
    actions: controls,
  });
};

const lowArmyFight = (view: ArmyPanelView, fight: UiChildren, openWhole: () => void, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  return kitOf(look).frame({
    title: view.label,
    heading: words.army,
    context: armyIdentity(view, look),
    over: [
      row(
        [
          view.owner && ownerName(view.owner, look),
          relation(view.side, look),
          kitOf(look).iconButton(words.unitDetails.oaths, compactMarkUrl("help"), openWhole, { size: "small" }),
        ],
        { gap: 8, align: "center" },
      ),
    ],
    closing: { label: words.close, close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-army-side": view.side ?? "" },
    body: [column(fight, { gap: 8 })],
    note: view.note?.(look),
    actions: view.foot?.(look),
  });
};

const armyFacts = (view: ArmyPanelView, combat: UiChildren | undefined, space: FrameSpace): UiBox => {
  const { look, width } = space;
  const gap = width <= NARROW_PHONE ? 4 : 8;
  const together = (parts: UiChildren): UiBox | null => (parts.some(Boolean) ? column(parts, { gap }) : null);
  return column(
    [
      view.owner ? ownerLine(view.owner, view.side, look) : relation(view.side, look),
      ...kitOf(look).ruled([
        combat && column(combat, { gap }),
        together([
          staminaLine(view, look),
          view.bane && cutLine(look, view.bane),
          view.army.drain && deepPoison(view.army.drain, look),
          view.army.drain && view.side === "own" && text(words.deep.siteAdvice, look.type.label, look.tone.muted),
        ]),
        together([view.relics && relicDock(view.relics, look), view.receipt?.(look)]),
        view.oaths &&
          (view.side === "own" || view.oaths.held.length > 0) &&
          armyOaths(view.oaths, view.side === "own", look),
      ]),
    ],
    { gap },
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
  const letter = name.trim().charAt(0);
  return seat.seat === null || !letter
    ? null
    : kitOf(look).mark({ sign: letter, label: name, size: 20, tint: ownerTint(seat) });
};

const relation = (side: Side | null, look: HudLook): UiNode | null =>
  side === "ally" || side === "enemy"
    ? kitOf(look).chip(words.armyInspect.relation[side], { tint: look.tone[side] })
    : null;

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

const armyStrength = ({ army, unit }: ArmyPanelView, look: HudLook, inspect: boolean): UiBox => {
  const { type, tone } = look;
  const combat = inspect && army.category && combatMarkOf(army.category);
  const details = inspect && unit ? unitDetailsTip(unit, look) : undefined;
  return row(
    [
      combat && kitOf(look).mark({ iconUrl: compactMarkUrl(combat.icon), label: combat.label, size: 24 }),
      text(words.troops, type.body, tone.muted),
      text(formatExact(army.troops), type.title, tone.gold),
      column([], { grow: 1 }),
      details && kitOf(look).mark({ ...details, iconUrl: compactMarkUrl("help"), size: 40, opensTip: true }),
    ],
    {
      gap: 8,
      align: "center",
      height: details ? look.control : undefined,
      element: { tag: "div", attributes: { "data-army-step": "stats" } },
    },
  );
};

const barTint = ({ side, owner }: ArmyPanelView): UiColor | undefined => {
  const holder = side ?? owner?.seat;
  return holder && holder !== "own" ? ownerTint(holder) : undefined;
};

const figure = ({ bane }: ArmyPanelView, look: HudLook, said: string, style: UiTextStyle, color: UiColor): UiNode =>
  bane ? cutFigure(look, said, style, bane) : text(said, style, color, { lines: 1 });

const staminaLine = (view: ArmyPanelView, look: HudLook): UiBox | undefined => {
  const { type, tone } = look;
  const { stamina, secondsToFull } = view.army;
  if (!stamina) return undefined;
  const fills = secondsToFull !== undefined && secondsToFull > 0;
  return row(
    [
      column(
        [
          row(
            [
              row(
                [
                  image(compactMarkUrl("stamina"), 16),
                  figure(view, look, words.staminaReading(stamina.current, stamina.max), type.strong, tone.ink),
                ],
                { gap: 4, align: "center" },
              ),
              fills && figure(view, look, `${words.fullIn} ${formatDuration(secondsToFull)}`, type.label, tone.muted),
            ],
            { gap: 6, align: "center", justify: "between" },
          ),
          kitOf(look).bar({
            label: words.stamina,
            value: stamina.current,
            max: stamina.max,
            tint: barTint(view),
            height: STAMINA_HEIGHT,
          }),
        ],
        { gap: 2, grow: 1, element: { tag: "span", attributes: { "data-stamina-line": "" } } },
      ),
      view.refill?.control(look),
    ],
    { gap: 8, align: "center" },
  );
};
