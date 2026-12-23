import type { HudLook } from "@/three/ui/hud-look";
import type { MarkOptions } from "@/three/ui/parts/mark";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiTint } from "@/three/ui/ui-look";
import { heightWithin } from "@/three/ui/ui-layout";
import { column, row, stack, text, type UiBox, type UiElement, type UiInsets, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import { layerName } from "@bibliothecadao/types";

import { rankGem, staminaBar } from "../army/army-parts";
import { reachMark } from "../depth-art";
import type { ArmyView, DrainView, NamedMark, OpenSlotView, PickedArmyView, SlotView } from "./army-view";
import { cutFigure } from "./bane-cut";
import { art, closeButton, HUD_PART, part, shownMark } from "./frame-marks";

const TOKEN_GAP = 6;
const TOKEN_WIDTH = 60;
const TOKEN_PORTRAIT = 40;
const TOKEN_BAR = 48;
const CARD_SIDE = 8;
const CARD_FOOT = 10;
const SLOT_PAD: UiInsets = [6, 8, 6, 6];
const SLOT_PORTRAIT = 36;
const SLOT_GAP = 8;

export const slotsCard = (
  look: HudLook,
  { slots, count }: { slots: readonly SlotView[]; count?: string },
  width: number,
  room: number,
): UiBox => {
  const { type, tone } = look;
  const head = column([
    row([text(words.armies, type.place, tone.gold), count !== undefined && text(count, type.strong, tone.gold)], {
      pad: [10, 10, 8, 10],
      justify: "between",
      align: "center",
    }),
  ]);
  const { edge } = look.frame.card;
  return kitOf(look).panel({
    face: "panel",
    section: true,
    width,
    pad: [0, CARD_SIDE, CARD_FOOT, CARD_SIDE],
    label: words.armySlot.title,
    attributes: HUD_PART,
    body: [
      head,
      column(
        slots.map((slot) =>
          slot.kind === "army" ? armySlot(look, slot, width - (edge + CARD_SIDE) * 2) : openSlot(look, slot),
        ),
        {
          key: "army-slots",
          gap: 4,
          scroll: { maxHeight: Math.max(0, room - heightWithin(head, width) - edge * 2 - CARD_FOOT) },
          element: { tag: "div", label: words.armies, attributes: { role: "navigation" } },
        },
      ),
    ],
  });
};

const armySlot = (look: HudLook, army: ArmyView, width: number): UiBox => {
  const { type, tone } = look;
  const body = width - SLOT_PAD[1] - SLOT_PAD[3] - SLOT_PORTRAIT - SLOT_GAP;
  return slotRow(
    look,
    [
      markedPortrait(look, army, SLOT_PORTRAIT),
      column(
        [
          row(
            [
              row(
                [
                  text(army.label, type.strong, tone.ink, { lines: 1, shrink: true }),
                  army.tier !== undefined && army.tier !== 0 && army.tier !== 1 && rankGem(look, army.tier),
                ],
                { gap: 4, align: "center", grow: 1 },
              ),
              army.staminaCut
                ? cutFigure(look, army.staminaText, type.labelStrong, army.staminaCut)
                : text(army.staminaText, type.labelStrong, tone.good),
              art("stamina", 14),
            ],
            { gap: 4, align: "center" },
          ),
          staminaBar(army.stamina, look),
          army.drain && drainLine(look, army.drain, army.drain.short, body),
        ],
        { gap: 4, width: body },
      ),
    ],
    {
      key: `army-${army.id}`,
      chosen: army.selected,
      waiting: army.oathWaiting,
      label: army.label,
      press: army.pick,
      disabled: army.pick === undefined,
      attributes: {
        "data-slot-state": "army",
        "aria-pressed": String(army.selected),
        ...(army.oathWaiting && { "data-oath-waiting": "" }),
      },
    },
  );
};

const openSlot = (look: HudLook, slot: OpenSlotView): UiBox => {
  const { type, tone } = look;
  return slotRow(
    look,
    [
      column(
        [
          row(
            [
              text(
                slot.number === undefined ? words.deployWord : words.armySlot.open(slot.number),
                type.strong,
                tone.ink,
                { lines: 1, shrink: true },
              ),
              ...slot.oaths.map((oath) => oathMark(look, oath, 16)),
            ],
            { gap: 4, align: "center" },
          ),
          slot.stamina && staminaBar(slot.stamina, look),
        ],
        { gap: 4, grow: 1 },
      ),
      deployButton(look, slot),
    ],
    {
      key: slot.key,
      chosen: false,
      waiting: false,
      tip: slot.tip,
      attributes: { "data-slot-state": "open", ...keptOathsMark(slot) },
    },
  );
};

const keptOathsMark = ({ keptOaths }: OpenSlotView): Record<string, string> =>
  keptOaths === 0 ? {} : { "data-kept-oaths": String(keptOaths) };

const deployButton = (look: HudLook, { filling, deploy }: OpenSlotView): UiBox =>
  kitOf(look).button(words.deployWord, () => deploy?.(), { size: "small", iconUrl: iconUrl("plus"), busy: filling });

interface SlotFrame {
  key: string;
  chosen: boolean;
  waiting: boolean;
  label?: string;
  press?: () => void;
  disabled?: boolean;
  tip?: UiElement["tip"];
  attributes: Readonly<Record<string, string>>;
}

const framedSlot = ({ waiting, ...slot }: SlotFrame) => ({
  ...slot,
  edge: waiting ? ("gold" as const) : undefined,
  edgeWidth: 2 as const,
});

const slotRow = (look: HudLook, inside: readonly UiNode[], slot: SlotFrame): UiBox =>
  kitOf(look).panel({
    ...framedSlot(slot),
    face: slot.press ? "quiet" : "bare",
    pad: SLOT_PAD,
    body: [row(inside, { gap: SLOT_GAP, align: "center" })],
  });

const oathMark = (look: HudLook, { icon, label, tip }: NamedMark, size: number): UiBox =>
  row([art(icon, size)], {
    element: { tag: "span", label, tip, attributes: { role: "img" } },
  });

const markedPortrait = (
  look: HudLook,
  { icon, number, ethereal, oathWaiting }: ArmyView,
  size: number,
  { border = "lineStrong", layerAt = "bottomLeft" }: { border?: UiTint; layerAt?: "bottomLeft" | "topLeft" } = {},
): UiBox =>
  stack(
    [
      kitOf(look).portrait(icon ? iconUrl(icon, 128) : null, false, size, {
        border,
        initial: String(number ?? ""),
        marks: ethereal === undefined ? undefined : { [layerAt]: layerCorner(ethereal) },
      }),
      oathWaiting && oathWaitingMark(look, (size - 24) / 2),
    ],
    { width: size, height: size },
  );

const layerCorner = (layer: EtherealLayer): MarkOptions => ({
  size: 20,
  iconUrl: iconUrl(reachMark(layer)),
  label: layerName(layer),
  state: "open",
});

const oathWaitingMark = (look: HudLook, left: number): UiBox => ({
  ...kitOf(look).mark({ size: 24, iconUrl: iconUrl("shrine"), label: words.oathWaiting, tint: "gold" }),
  offset: [left, -10],
});

const drainLine = (
  look: HudLook,
  { line, share }: DrainView,
  reading: string,
  width: number,
  { gap = 4, bar = width }: { gap?: number; bar?: number } = {},
): UiBox => {
  const poison = look.tone.poison;
  return column(
    [
      row([art("poison", 16), text(reading, look.type.label, poison, { lines: 1, shrink: true })], {
        gap,
        align: "center",
      }),
      kitOf(look).bar({ width: bar, value: share, max: 1, tint: poison }),
    ],
    {
      gap: 2,
      width,
      align: bar < width ? "center" : undefined,
      element: {
        tag: "span",
        label: line,
        tip: line,
        attributes: { role: "img", "data-poison": "" },
      },
    },
  );
};

export const tokenRow = (look: HudLook, slots: readonly SlotView[], room: number): UiBox => {
  const width = Math.min(TOKEN_WIDTH, (room - TOKEN_GAP * (slots.length - 1)) / slots.length);
  return row(
    slots.map((slot) => ({ ...(slot.kind === "army" ? armyToken(look, slot) : openToken(look, slot)), width })),
    {
      gap: TOKEN_GAP,
      align: "stretch",
      element: part({ tag: "div", label: words.armies, attributes: { role: "navigation" } }),
    },
  );
};

const tokenBox = (look: HudLook, inside: readonly (UiNode | false | undefined)[], slot: SlotFrame): UiBox =>
  kitOf(look).panel({
    ...framedSlot(slot),
    face: "quiet",
    width: TOKEN_WIDTH,
    gap: 4,
    pad: [4, 0, 4, 0],
    align: "center",
    body: inside,
  });

const armyToken = (look: HudLook, army: ArmyView): UiBox => {
  const { type, tone } = look;
  return tokenBox(
    look,
    [
      markedPortrait(look, army, TOKEN_PORTRAIT, { layerAt: "topLeft" }),
      row([{ ...staminaBar(army.stamina, look), grow: 1 }], { width: TOKEN_BAR }),
      text(army.troops, type.strong, tone.ink, {
        element: { tag: "span", label: `${words.troops} ${army.troops}`, attributes: { role: "img" } },
      }),
      army.drain && drainLine(look, army.drain, army.drain.figure, TOKEN_WIDTH - 4, { gap: 2, bar: TOKEN_BAR }),
    ],
    {
      key: `army-${army.id}`,
      chosen: army.selected,
      waiting: army.oathWaiting,
      label: army.label,
      press: army.pick,
      attributes: army.pick
        ? { "aria-pressed": String(army.selected), ...(army.oathWaiting && { "data-oath-waiting": "" }) }
        : { role: "group", ...(army.selected && { "data-selected": "" }) },
    },
  );
};

const openToken = (look: HudLook, slot: OpenSlotView): UiBox => {
  const { type, tone } = look;
  const busy = slot.filling !== undefined;
  return tokenBox(
    look,
    [
      shownMark(look, {
        size: TOKEN_PORTRAIT,
        label: words.deployWord,
        state: "open",
        ...(busy ? { sign: "…", tint: "gold" } : { iconUrl: iconUrl("plus") }),
      }),
      slot.oaths.length > 0 &&
        row(
          slot.oaths.map((oath) => oathMark(look, oath, 14)),
          { gap: 2 },
        ),
      slot.stamina && !busy && row([{ ...staminaBar(slot.stamina, look), grow: 1 }], { width: TOKEN_BAR }),
      row([], { grow: 1 }),
      text(words.deployWord, type.label, tone.ink, { lines: 1 }),
    ],
    {
      key: slot.key,
      chosen: false,
      waiting: false,
      label: slot.filling ?? words.deployWord,
      press: slot.deploy,
      disabled: busy,
      tip: busy ? undefined : slot.tip,
      attributes: { "aria-busy": String(busy), ...keptOathsMark(slot) },
    },
  );
};

const TRAY_PORTRAIT = 58;
const TRAY_PAD = 10;

export const armyTray = (look: HudLook, view: PickedArmyView, width: number, maxHeight: number): UiBox => {
  const { type, tone } = look;
  const { army, oaths, verbs, details, close } = view;
  const closing = look.control - 8 + SLOT_GAP;
  const body = width - (look.frame.card.edge + TRAY_PAD) * 2 - TRAY_PORTRAIT - 12 - closing;
  const bar = Math.max(40, body - 100);
  const main = kitOf(look).panel({
    face: "bare",
    grow: 1,
    label: words.pickedArmy.details(army.label),
    press: details,
    body: [
      row(
        [
          markedPortrait(look, army, TRAY_PORTRAIT, { border: "gold" }),
          column(
            [
              text(army.label, type.place, tone.ink, {
                lines: 1,
                shrink: true,
              }),
              army.stamina &&
                row(
                  [
                    art("stamina", 18),
                    row([{ ...staminaBar(army.stamina, look, "good", 9), grow: 1 }], { width: bar }),
                    army.staminaCut
                      ? cutFigure(look, army.staminaText, type.strong, army.staminaCut)
                      : text(army.staminaText, type.strong, tone.ink, {
                          element: {
                            tag: "span",
                            label: words.staminaLabel(army.stamina.current, army.stamina.max),
                          },
                        }),
                  ],
                  { gap: 6, align: "center" },
                ),
              army.drain && drainLine(look, army.drain, army.drain.short, body),
            ],
            { gap: 4, width: body },
          ),
        ],
        { gap: 12, align: "center" },
      ),
    ],
  });
  return kitOf(look).panel({
    face: "panel",
    section: true,
    key: "army-tray",
    width,
    gap: 10,
    pad: [TRAY_PAD, TRAY_PAD, TRAY_PAD, TRAY_PAD],
    scroll: { maxHeight },
    label: army.label,
    attributes: { ...HUD_PART, "data-picked-army": army.label },
    body: [
      row([main, closeButton(look, close, words.close)], { gap: SLOT_GAP, align: "start" }),
      oaths,
      verbs.length > 0 && row(verbs, { gap: 6, wrap: true, align: "center" }),
    ],
  });
};
