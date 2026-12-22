import type { HudLook } from "@/three/ui/hud-look";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import { kitOf } from "@/three/ui/ui-kit";
import { colorOf, column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { windowsOf } from "@/three/ui/ui-window";
import type { PlayerNameReading } from "@/hooks/use-player-profile";
import type { SeatSide, Side } from "@/tokens";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { STAMINA_SEGMENT } from "@/ui/design-system/kit/stamina-segment";
import { words } from "@/ui/design-system/kit/words";
import { writtenPlayerName } from "@/ui/design-system/kit/written-player-name";
import { aspectName, type AspectId, formatDuration, layerName } from "@bibliothecadao/types";

import type { ArmyView } from "./army-detail";
import { reachMark } from "../depth-art";
import { relicDock, type RelicDockView } from "../relics/relic-dock-screen";
import { combatMarkOf } from "../sites/combat-mark";
import { unitDetailsTrigger } from "../troops/unit-details-screen";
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
  bane?: { line: string; icon: IconMeaning; mark: string };
  oaths: { held: readonly HeldOath[]; slots: number; most: number; hint: boolean; toggleHint: () => void } | null;
  refill?: { control: (look: HudLook) => UiNode; next?: { gain: number; line: string } };
  relics?: RelicDockView;
  receipt?: (look: HudLook) => UiNode;
  combat?: (space: FrameSpace) => UiChildren;
  asking?: { busy: boolean; remove: () => void; cancel: () => void };
  note?: (look: HudLook) => UiNode | undefined;
  foot: (look: HudLook) => UiChildren;
  close: () => void;
}

const NARROW_PHONE = 400;
const PORTRAIT = { wide: 52, narrow: 44 } as const;

export const armyPanel = (view: ArmyPanelView, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  const [, right, , left] = look.panel.bodyPad;
  const inner = width - left - right;
  return windowsOf(look).frame({
    title: view.label,
    cue: view.side === "own" ? undefined : [relation(view.side, look)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.close },
    width,
    maxHeight: height,
    body: [view.asking ? deleteQuestion(view.asking, look) : armyFacts(view, space, inner)],
    note: view.asking ? undefined : view.note?.(look),
    actions: view.asking ? undefined : view.foot(look),
  });
};

const armyFacts = (view: ArmyPanelView, space: FrameSpace, inner: number): UiBox => {
  const { look, width } = space;
  return column(
    [
      view.owner && ownerLine(view.owner, look),
      armyHead(view, look, width <= NARROW_PHONE ? PORTRAIT.narrow : PORTRAIT.wide),
      view.refill?.next &&
        text(view.refill.next.line, look.type.label, look.tone.muted, {
          element: { tag: "p", attributes: { "data-next-refill": String(view.refill.next.gain) } },
        }),
      view.bane && baneLine(view.bane, look),
      view.army.drain && deepPoison(view.army.drain, look, inner),
      view.oaths && oathsHeld(view.oaths, view.side === "own", look),
      view.oaths && view.oaths.held.length > 0 && oathEffects(view.oaths.held, look),
      view.relics && relicDock(view.relics, look, inner),
      view.receipt?.(look),
      ...(view.combat?.(space) ?? []),
    ],
    { gap: 8 },
  );
};

const ownerLine = ({ reading, nameAspect, aspect, sealed, seat }: ArmyOwner, look: HudLook): UiBox => {
  const { type, tone } = look;
  return row(
    [
      seat && seatMark(seat, reading.text, look),
      kitOf(look).name({
        ...writtenPlayerName(reading),
        tint: nameAspect === null ? tone.ink : look.aspect[nameAspect],
        seal: sealed ? { iconUrl: iconUrl("final-seal"), label: words.shop.sealHolder } : undefined,
      }),
      aspect !== null && image(iconUrl(aspectMeaning(aspect)), 18),
      aspect !== null && text(aspectName(aspect), type.label, tone.muted),
    ],
    { gap: 6, align: "center", element: { tag: "div", attributes: { "data-army-owner": "" } } },
  );
};

const seatMark = (seat: SeatSide, name: string, look: HudLook): UiNode | null => {
  const letter = name.trim().charAt(0).toUpperCase();
  return seat.seat === null || !letter
    ? null
    : kitOf(look).mark({ sign: letter, label: name, size: 20, tint: colorOf(seat.colour) });
};

const baneLine = ({ line, icon }: NonNullable<ArmyPanelView["bane"]>, look: HudLook): UiBox =>
  row([kitOf(look).chip(line, { iconUrl: iconUrl(icon), tint: look.tone.bane, tip: line })], {
    element: { tag: "p", attributes: { "data-bane-line": "stamina" } },
  });

const relation = (side: Side | null, look: HudLook): UiNode | null =>
  side === "ally" || side === "enemy"
    ? kitOf(look).chip(words.armyInspect.relation[side], { tint: look.tone[side] })
    : null;

const portraitOf = ({ art, category, ethereal }: ArmyView, size: number, look: HudLook): UiNode => {
  const combat = category && combatMarkOf(category);
  return kitOf(look).portrait(iconUrl(art, 128), false, size, {
    marks: {
      bottomRight: combat && { iconUrl: iconUrl(combat.icon), label: combat.label, size: 20 },
      bottomLeft:
        ethereal === undefined
          ? undefined
          : { iconUrl: iconUrl(reachMark(ethereal)), label: layerName(ethereal), size: 20 },
    },
  });
};

const oathSocket = (socket: HeldOath | "open" | "locked", look: HudLook, press: (() => void) | undefined): UiBox => {
  const { mark } = kitOf(look);
  if (socket === "locked")
    return told(
      mark({ iconUrl: iconUrl("lock"), label: words.researchTree.oathLocked, size: 32, state: "locked" }),
      "data-locked",
    );
  if (socket === "open")
    return told(
      mark({
        sign: "+",
        label: press ? words.researchTree.oathEarn : words.armyInspect.openOathSlot,
        size: 32,
        state: "open",
        tint: "gold",
        press,
      }),
      "data-open",
    );
  return told(
    mark({
      iconUrl: iconUrl(socket.icon),
      label: socket.name,
      tip: `${socket.name}: ${socket.effect}`,
      size: 32,
      tint: "gold",
    }),
    "data-filled",
  );
};

const told = (box: UiBox, attribute: string): UiBox => ({
  ...box,
  element: box.element && { ...box.element, attributes: { ...box.element.attributes, [attribute]: "" } },
});

const deleteQuestion = ({ busy, remove, cancel }: NonNullable<ArmyPanelView["asking"]>, look: HudLook): UiBox => {
  const { type, tone } = look;
  const { button, plate, rule } = kitOf(look);
  return plate(
    column(
      [
        column(
          [
            text(words.armyManagement.confirmDelete, type.title, tone.bad),
            text(words.armyManagement.loss, type.body, tone.ink),
          ],
          { gap: 8, pad: [16, 16, 16, 16] },
        ),
        rule(),
        row(
          [
            button(words.cancel, cancel, { kind: "quiet", disabled: busy }),
            button(words.armyManagement.remove, remove, { kind: "danger", disabled: busy }),
          ],
          { gap: 8, justify: "end", pad: [12, 12, 12, 12] },
        ),
      ],
      {
        element: { tag: "section", label: words.armyManagement.confirmDelete, attributes: { role: "alertdialog" } },
      },
    ),
    { edge: "bad" },
  );
};

const inspectedPortrait = ({ army, unit }: ArmyPanelView, size: number, look: HudLook): UiNode => {
  const portrait = portraitOf(army, size, look);
  return unit ? unitDetailsTrigger(unit, portrait, look) : portrait;
};

const armyHead = (view: ArmyPanelView, look: HudLook, portraitSize: number): UiBox => {
  const { type, tone } = look;
  const { army, refill, bane } = view;
  const { stamina, secondsToFull } = army;
  const fullIn = secondsToFull !== undefined && secondsToFull > 0;
  const cut = (line: string): string => (bane ? `${line} ${bane.mark}` : line);
  const filling = stamina !== undefined && stamina.current < stamina.max;
  return row(
    [
      inspectedPortrait(view, portraitSize, look),
      column(
        [
          stamina &&
            row(
              [
                image(iconUrl("stamina"), 14),
                kitOf(look).bar({
                  label: words.stamina,
                  value: stamina.current,
                  max: stamina.max,
                  segment: STAMINA_SEGMENT,
                  grow: 1,
                }),
                text(
                  filling
                    ? cut(words.staminaReading(stamina.current, stamina.max))
                    : words.staminaReading(stamina.current, stamina.max),
                  type.strong,
                  bane && filling ? tone.bane : tone.ink,
                ),
              ],
              {
                gap: 8,
                align: "center",
                element: { tag: "span", attributes: { "data-stamina-line": "" } },
              },
            ),
          (refill || fullIn) &&
            row(
              [
                refill?.control(look),
                column([], { grow: 1 }),
                fullIn &&
                  text(
                    cut(`${words.fullIn} ${formatDuration(secondsToFull)}`),
                    type.label,
                    bane ? tone.bane : tone.muted,
                  ),
              ],
              { gap: 8, align: "center" },
            ),
        ],
        { gap: 4, grow: 1 },
      ),
    ],
    { gap: 12, align: "center", element: { tag: "div", attributes: { "data-army-step": "stats" } } },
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
      kitOf(look).rule(),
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
