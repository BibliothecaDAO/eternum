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
import { art, closeButton, part, shownMark } from "./frame-marks";

const TOKEN_GAP = 6;
const TOKEN_WIDTH = 56;
const TOKEN_PORTRAIT = 40;
const TOKEN_BAR = 42;
const SLOT_PAD: UiInsets = [6, 12, 6, 8];
const CHOSEN_BAR = 3;
const NUMBER = 24;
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
    row([text(words.armies, type.caps, tone.ink), count !== undefined && text(count, type.labelStrong, tone.gold)], {
      pad: [12, 14, 12, 14],
      justify: "between",
      align: "center",
    }),
    kitOf(look).rule(),
  ]);
  return kitOf(look).plate(
    column(
      [
        head,
        column(
          slots.map((slot) => (slot.kind === "army" ? armySlot(look, slot, width - 3) : openSlot(look, slot))),
          {
            key: "army-slots",
            scroll: { maxHeight: Math.max(0, room - heightWithin(head, width)) },
            element: { tag: "div", label: words.armies, attributes: { role: "navigation" } },
          },
        ),
      ],
      {
        width,
        element: part({ tag: "section", label: words.armySlot.title }),
      },
    ),
  );
};

const slotNumber = (look: HudLook, number: number | undefined, chosen: boolean): UiBox =>
  shownMark(look, {
    size: NUMBER,
    sign: String(number ?? "+"),
    label: words.armies,
    tint: "gold",
    state: chosen ? "lit" : "open",
  });

const armySlot = (look: HudLook, army: ArmyView, width: number): UiBox => {
  const { type, tone } = look;
  const body = width - SLOT_PAD[1] - SLOT_PAD[3] - NUMBER - SLOT_PORTRAIT - SLOT_GAP * 2;
  return slotRow(
    look,
    [
      slotNumber(look, army.number, army.selected),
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
          army.drain && drainLine(look, army.drain, body),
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
      slotNumber(look, slot.number, false),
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
        attributes: { "data-slot-state": "open" },
      },
    },
  );
};

const deployButton = (look: HudLook, { filling, deploy }: OpenSlotView): UiBox =>
  kitOf(look).button(words.deployWord, () => deploy?.(), { size: "small", iconUrl: iconUrl("plus"), busy: filling });

const slotRow = (
  look: HudLook,
  inside: readonly UiNode[],
  { key, chosen, waiting, element }: { key: string; chosen: boolean; waiting: boolean; element: UiBox["element"] },
): UiBox => {
  const { plate, rule } = kitOf(look);
  const held = row(inside, { grow: 1, gap: SLOT_GAP, pad: SLOT_PAD, align: "center" });
  return column(
    [
      plate(
        row([chosen ? rule({ width: CHOSEN_BAR, tint: "gold" }) : row([], { width: CHOSEN_BAR }), held], {
          align: "stretch",
          element,
        }),
        {
          face: "plain",
          chosen,
          edge: waiting ? "gold" : undefined,
          edgeWidth: 2,
        },
      ),
      rule(),
    ],
    { key },
  );
};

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

const drainLine = (look: HudLook, { line, short, share }: DrainView, width: number): UiBox => {
  const poison = look.tone.poison;
  return column(
    [
      row([art("poison", 16), text(short, look.type.label, poison, { lines: 1, shrink: true })], {
        gap: 4,
        align: "center",
      }),
      kitOf(look).bar({ width, value: share, max: 1, tint: poison }),
    ],
    {
      gap: 2,
      width,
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
    corner: "control",
    chosen,
    edge: waiting ? "gold" : chosen ? "accent" : undefined,
    edgeWidth: waiting ? 2 : 1,
  });

const armyToken = (look: HudLook, army: ArmyView): UiBox => {
  const { type, tone } = look;
  return tokenBox(
    look,
    [
      stack(
        [
          markedPortrait(look, army, TOKEN_PORTRAIT, { frame: { edgeWidth: 2 }, layerAt: "side" }),
          army.number !== undefined && tokenNumber(look, army.number),
        ],
        { width: TOKEN_PORTRAIT, height: TOKEN_PORTRAIT },
      ),
      row([{ ...staminaBar(army.stamina, look), grow: 1 }], { width: TOKEN_BAR }),
      text(army.troops, type.strong, tone.ink, {
        element: { tag: "span", label: `${words.troops} ${army.troops}`, attributes: { role: "img" } },
      }),
      army.drain && drainLine(look, army.drain, TOKEN_BAR),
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

const tokenNumber = (look: HudLook, number: number): UiBox => ({
  ...shownMark(look, {
    size: 20,
    sign: String(number),
    label: words.armies,
    tint: "ink",
    rim: "lineStrong",
    state: "open",
  }),
  offset: [28, -6],
});

const openToken = (look: HudLook, slot: OpenSlotView): UiBox => {
  const { type, tone } = look;
  const busy = slot.filling !== undefined;
  return tokenBox(
    look,
    [
      kitOf(look).plate(
        row([text(busy ? "…" : "+", type.title, tone.gold)], {
          width: TOKEN_PORTRAIT,
          height: TOKEN_PORTRAIT,
          align: "center",
          justify: "center",
        }),
        { face: "well", corner: "round", edge: "lineStrong" },
      ),
      slot.oaths.length > 0 &&
        row(
          slot.oaths.map((oath) => oathMark(look, oath, 14)),
          { gap: 2 },
        ),
      slot.stamina && !busy && row([{ ...staminaBar(slot.stamina, look), grow: 1 }], { width: TOKEN_BAR }),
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
        attributes: { "aria-busy": String(busy), ...(busy && { disabled: "" }) },
      },
    },
  );
};

const TRAY_PORTRAIT = 58;
const TRAY_PAD = 12;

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
          army.drain && drainLine(look, army.drain, body),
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
