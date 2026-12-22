import type { HudLook } from "@/three/ui/hud-look";
import type { PlateOptions } from "@/three/ui/parts/plate";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { column, row, stack, text, type UiBox, type UiInsets, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { armyPortrait, rankGem, staminaBar } from "../army/army-parts";
import type { ArmyView, DrainView, NamedMark, OpenSlotView, PickedArmyView, SlotView } from "./army-view";
import { cutFigure } from "./bane-cut";
import { art, closeButton, part } from "./frame-marks";

const TOKEN_GAP = 6;
const TOKEN_WIDTH = 60;
const TOKEN_PORTRAIT = 40;
const TOKEN_BAR = 48;
const CARD_SIDE = 14;
const CARD_FOOT = 16;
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
      pad: [16, 10, 8, 10],
      justify: "between",
      align: "center",
    }),
  ]);
  return kitOf(look).plate(
    column(
      [
        head,
        column(
          slots.map((slot) =>
            slot.kind === "army" ? armySlot(look, slot, width - CARD_SIDE * 2) : openSlot(look, slot),
          ),
          {
            key: "army-slots",
            gap: 4,
            scroll: { maxHeight: Math.max(0, room - heightWithin(head, width) - CARD_FOOT) },
            element: { tag: "div", label: words.armies, attributes: { role: "navigation" } },
          },
        ),
      ],
      {
        width,
        pad: [0, CARD_SIDE, CARD_FOOT, CARD_SIDE],
        element: part({ tag: "section", label: words.armySlot.title }),
      },
    ),
  );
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
      element: {
        tag: "button",
        label: army.label,
        press: army.pick,
        attributes: {
          "data-slot-state": "army",
          "aria-pressed": String(army.selected),
          ...(army.oathWaiting && { "data-oath-waiting": "" }),
          ...(army.pick === undefined && { disabled: "" }),
        },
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
      element: {
        tag: "div",
        tip: slot.tip,
        attributes: { "data-slot-state": "open", ...keptOathsMark(slot) },
      },
    },
  );
};

const keptOathsMark = ({ keptOaths }: OpenSlotView): Record<string, string> =>
  keptOaths === 0 ? {} : { "data-kept-oaths": String(keptOaths) };

const deployButton = (look: HudLook, { filling, deploy }: OpenSlotView): UiBox =>
  kitOf(look).button(words.deployWord, () => deploy?.(), { size: "small", iconUrl: iconUrl("plus"), busy: filling });

const slotRow = (
  look: HudLook,
  inside: readonly UiNode[],
  { key, chosen, waiting, element }: { key: string; chosen: boolean; waiting: boolean; element: UiBox["element"] },
): UiBox =>
  kitOf(look).plate(row(inside, { key, gap: SLOT_GAP, pad: SLOT_PAD, align: "center", element }), {
    face: element?.press ? "quiet" : "bare",
    chosen,
    edge: waiting ? "gold" : undefined,
    edgeWidth: 2,
  });

const oathMark = (look: HudLook, { icon, label, tip }: NamedMark, size: number): UiBox =>
  row([art(icon, size)], {
    element: { tag: "span", label, tip, attributes: { role: "img" } },
  });

const markedPortrait = (
  look: HudLook,
  { icon, number, ethereal, oathWaiting }: ArmyView,
  size: number,
  { frame, layerAt }: { frame?: Pick<PlateOptions, "edge" | "edgeWidth">; layerAt?: "corner" | "side" } = {},
): UiBox =>
  stack(
    [
      armyPortrait({ art: icon, initial: String(number ?? ""), ethereal, layerAt }, size, look, frame),
      oathWaiting && oathWaitingMark(look, (size - 24) / 2),
    ],
    { width: size, height: size },
  );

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

const tokenBox = (
  look: HudLook,
  inside: readonly (UiNode | false | undefined)[],
  { chosen, waiting, ...rest }: { chosen: boolean; waiting: boolean; key: string; element: UiBox["element"] },
): UiBox =>
  kitOf(look).plate(column(inside, { ...rest, width: TOKEN_WIDTH, gap: 4, pad: [4, 0, 4, 0], align: "center" }), {
    face: "quiet",
    chosen,
    edge: waiting ? "gold" : undefined,
    edgeWidth: 2,
  });

const armyToken = (look: HudLook, army: ArmyView): UiBox => {
  const { type, tone } = look;
  return tokenBox(
    look,
    [
      markedPortrait(look, army, TOKEN_PORTRAIT, { frame: { edgeWidth: 2 }, layerAt: "side" }),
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
      element: army.pick
        ? {
            tag: "button",
            label: army.label,
            press: army.pick,
            attributes: {
              "aria-pressed": String(army.selected),
              ...(army.oathWaiting && { "data-oath-waiting": "" }),
            },
          }
        : {
            tag: "div",
            label: army.label,
            attributes: { role: "group", ...(army.selected && { "data-selected": "" }) },
          },
    },
  );
};

const openToken = (look: HudLook, slot: OpenSlotView): UiBox => {
  const { type, tone } = look;
  const busy = slot.filling !== undefined;
  return tokenBox(
    look,
    [
      kitOf(look).plate(
        row([busy ? text("…", type.title, tone.gold) : art("plus", 22)], {
          width: TOKEN_PORTRAIT,
          height: TOKEN_PORTRAIT,
          align: "center",
          justify: "center",
        }),
        { face: "round" },
      ),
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
      element: {
        tag: "button",
        label: slot.filling ?? words.deployWord,
        press: busy ? undefined : slot.deploy,
        tip: busy ? undefined : slot.tip,
        attributes: { "aria-busy": String(busy), ...(busy && { disabled: "" }), ...keptOathsMark(slot) },
      },
    },
  );
};

const TRAY_PORTRAIT = 58;
const TRAY_PAD = 16;

export const armyTray = (look: HudLook, view: PickedArmyView, width: number, maxHeight: number): UiBox => {
  const { type, tone } = look;
  const { army, oaths, verbs, details, close } = view;
  const closing = look.control - 8 + SLOT_GAP;
  const body = width - TRAY_PAD * 2 - TRAY_PORTRAIT - 12 - closing;
  const bar = Math.max(40, body - 100);
  const main = row(
    [
      markedPortrait(look, army, TRAY_PORTRAIT, { frame: { edge: "gold", edgeWidth: 2 } }),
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
    {
      grow: 1,
      gap: 12,
      align: "center",
      element: {
        tag: "button",
        label: words.pickedArmy.details(army.label),
        press: details,
        attributes: { "data-picked-army": army.label },
      },
    },
  );
  return kitOf(look).plate(
    column(
      [
        row([main, closeButton(look, close, words.close)], { gap: SLOT_GAP, align: "start" }),
        oaths,
        verbs.length > 0 && row(verbs, { gap: 6, wrap: true, align: "center" }),
      ],
      {
        key: "army-tray",
        width,
        gap: 10,
        pad: [TRAY_PAD, TRAY_PAD, TRAY_PAD, TRAY_PAD],
        scroll: { maxHeight },
        element: part({ tag: "section", label: army.label }),
      },
    ),
  );
};
