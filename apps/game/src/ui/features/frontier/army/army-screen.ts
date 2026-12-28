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
import { isArmyFace } from "@/ui/design-system/army-face";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { writtenPlayerName } from "@/ui/design-system/kit/written-player-name";
import { aspectName, type AspectId, formatDuration, formatExact, layerName } from "@bibliothecadao/types";

import type { ArmyView } from "./army-detail";
import { armyOaths, type ArmyOathsView } from "./army-oaths-screen";
import { reachMark } from "../depth-art";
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
const PORTRAIT = 52;
const STAMINA_HEIGHT = 6;
const ROOM_FOR_FIXED_ARMY_CONTROLS = 260;

export const armyPanel = (view: ArmyPanelView, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  if (view.combat && view.openWhole && look.phone) return lowArmyFight(view, view.combat(space), view.openWhole, space);
  const combat = view.asking ? undefined : view.combat?.(space);
  const controls = view.asking ? undefined : view.foot?.(look);
  const scrollControls = look.phone && view.side === "own" && height < ROOM_FOR_FIXED_ARMY_CONTROLS;
  return kitOf(look).frame({
    ...(view.asking
      ? { title: view.label }
      : { title: { spoken: view.label }, cue: [armyHead(view, space, combat === undefined)] }),
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-army-side": view.side ?? "" },
    body: [
      view.asking ? deleteQuestion(view.asking, look) : armyFacts(view, combat, space),
      ...(scrollControls && controls ? controls : []),
    ],
    note: view.asking ? undefined : view.note?.(look),
    actions: scrollControls ? undefined : controls,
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
        view.oaths &&
          (view.side === "own" || view.oaths.held.length > 0) &&
          armyOaths(view.oaths, view.side === "own", look),
        together([view.relics && relicDock(view.relics, look), view.receipt?.(look)]),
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
  const letter = name.trim().charAt(0).toUpperCase();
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

const armyHead = (view: ArmyPanelView, { look, width }: FrameSpace, pictured: boolean): UiBox => {
  const { type, tone } = look;
  const { kind, troops } = view.army;
  const title = (said: string) => text(said, look.windowTitle(width), tone.ink, { lines: 1, shrink: true });
  return row(
    [
      pictured && armyPicture(view, look),
      column(
        [
          title(kind ?? view.label),
          row(
            [
              kind !== undefined && text(formatExact(troops), type.strong, tone.gold, { lines: 1, shrink: true }),
              ...(pictured ? armySigns(view, look) : []),
            ],
            {
              gap: 6,
              align: "center",
            },
          ),
        ],
        { grow: 1, element: { tag: "h2", label: view.label } },
      ),
    ],
    { gap: 8, grow: 1, align: "center", element: { tag: "div", attributes: { "data-army-step": "stats" } } },
  );
};

const armySigns = ({ army: { category, ethereal } }: ArmyPanelView, look: HudLook): UiNode[] => {
  const { mark } = kitOf(look);
  const combat = category && combatMarkOf(category);
  return [
    ...(combat ? [mark({ iconUrl: iconUrl(combat.icon), label: combat.label, size: 20 })] : []),
    ...(ethereal === undefined
      ? []
      : [mark({ iconUrl: iconUrl(reachMark(ethereal)), label: layerName(ethereal), size: 20 })]),
  ];
};

const armyPicture = ({ army: { art }, unit }: ArmyPanelView, look: HudLook): UiNode => {
  const bust = isArmyFace(art);
  const url = bust ? iconUrl(art) : iconUrl(art, 128);
  const options = unit ? { bust, ...unitDetailsTip(unit, look) } : { bust };
  return kitOf(look).portrait(url, false, PORTRAIT, options);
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
              figure(view, look, words.staminaReading(stamina.current, stamina.max), type.strong, tone.ink),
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
