import type { HudLook } from "@/three/ui/hud-look";
import type { MarkOptions } from "@/three/ui/parts/mark";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import { layerName } from "@bibliothecadao/types";

import { staminaBar } from "../army/army-parts";
import { reachMark } from "../depth-art";
import type { ArmyView, DrainView, NamedMark, OpenSlotView, PickedArmyView, SlotView } from "./army-view";
import { cutFigure } from "./bane-cut";
import { art, closeButton, HUD_PART, part, shownMark } from "./frame-marks";

const SLOT_GAP = 8;
const TOKEN_GAP = 6;
const TOKEN_WIDTH = 60;
const TOKEN_PORTRAIT = 40;
const LINE_BAR = 5;
const OPENS_SIGN = 12;
const SLOT_BAR = { width: 72, height: 4 } as const;
const LINE_FIGURE = 46;
const CROWDED_SIDE = 8;
const CROWDED_FIGURE_FOOT = 38;
const PICKED_RIM = { line: 2, height: 42, radius: 9 } as const;
const CROWDED_BELOW = 96;
const CROWDED_COUNT_AT = 12;
const BUSTS: ReadonlySet<string> = new Set(["knight", "archer", "paladin"]);
const TOKEN_BAR = 48;
const KEPT_OATH = 14;

const keptOathsMark = ({ keptOaths }: OpenSlotView): Record<string, string> =>
  keptOaths === 0 ? {} : { "data-kept-oaths": String(keptOaths) };

interface SlotFrame {
  key: string;
  chosen: boolean;
  waiting: boolean;
  lit?: boolean;
  label?: string;
  press?: () => void;
  disabled?: boolean;
  tip?: UiElement["tip"];
  attributes: Readonly<Record<string, string>>;
}

const framedSlot = ({ waiting, lit: _, ...slot }: SlotFrame) => ({
  ...slot,
  edge: waiting ? ("gold" as const) : undefined,
  edgeWidth: 2 as const,
});

const oathMark = (look: HudLook, { icon, label, tip }: NamedMark, size: number): UiBox =>
  row([art(icon, size)], {
    element: { tag: "span", label, tip, attributes: { role: "img" } },
  });

const markedPortrait = (
  look: HudLook,
  { icon, number, ethereal, side, oathWaiting }: ArmyView,
  size: number,
  layerAt: "bottomLeft" | "topLeft" = "bottomLeft",
): UiBox =>
  stack(
    [
      kitOf(look).portrait(icon ? iconUrl(icon, 128) : null, false, size, {
        side,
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

const toldDrain = ({ line }: DrainView): Pick<UiBox, "element"> => ({
  element: { tag: "span", label: line, tip: line, attributes: { role: "img", "data-poison": "" } },
});

const drainFigure = (look: HudLook, reading: string, icon: number, gap: number): UiBox =>
  row([art("poison", icon), text(reading, look.type.label, look.tone.poison, { lines: 1, shrink: true })], {
    gap,
    align: "center",
  });

const drainMark = (look: HudLook, drain: DrainView): UiBox => ({
  ...drainFigure(look, drain.figure, 12, 1),
  ...toldDrain(drain),
});

const drainLine = (look: HudLook, drain: DrainView, reading: string, width: number): UiBox =>
  column(
    [drainFigure(look, reading, 16, 4), kitOf(look).bar({ width, value: drain.share, max: 1, tint: look.tone.poison })],
    { gap: 2, width, ...toldDrain(drain) },
  );

export const tokenRow = (look: HudLook, slots: readonly SlotView[], room: number): UiBox => {
  const width = Math.min(TOKEN_WIDTH, (room - TOKEN_GAP * (slots.length - 1)) / slots.length);
  return row(
    slots.map((slot) => (slot.kind === "army" ? armyToken(look, slot, width) : openToken(look, slot, width))),
    {
      gap: TOKEN_GAP,
      align: "stretch",
      element: part({ tag: "div", label: words.armies, attributes: { role: "navigation" } }),
    },
  );
};

const bustUrl = (troop: string): string => `/images/kit/bust-${troop}.webp`;

const troopOf = (icon: string | undefined): string | undefined => icon?.replace(/-t\d$/, "");

const crowdedFigure = (look: HudLook, army: ArmyView, bar: number): UiBox => {
  const troop = troopOf(army.icon);
  if (troop === undefined || !BUSTS.has(troop))
    return row([markedPortrait(look, army, TOKEN_PORTRAIT, "topLeft")], { width: bar, justify: "center" });
  const size = bar + 2 * (CROWDED_SIDE - 1 - PICKED_RIM.line);
  return stack([image(bustUrl(troop), size, { offset: [(bar - size) / 2, CROWDED_FIGURE_FOOT - size] })], {
    width: bar,
    height: TOKEN_PORTRAIT,
    silent: true,
  });
};

const lineFigure = (look: HudLook, army: ArmyView): UiBox => {
  const troop = troopOf(army.icon);
  if (troop === undefined || !BUSTS.has(troop)) return markedPortrait(look, army, TOKEN_PORTRAIT, "topLeft");
  return stack([image(bustUrl(troop), 54, { offset: [-6, -15] })], {
    width: LINE_FIGURE,
    height: TOKEN_PORTRAIT,
    silent: true,
  });
};

const pickedRim = (look: HudLook, width: number): UiBox =>
  stack([], {
    width: width - 2,
    height: PICKED_RIM.height,
    offset: [1 - CROWDED_SIDE, 1],
    silent: true,
    paint: { border: look.tone.gold, borderWidth: PICKED_RIM.line, radius: PICKED_RIM.radius },
  });

const crowdedEntry = (look: HudLook, slot: ArmyView, width: number): UiBox => {
  const bar = width - 2 * CROWDED_SIDE;
  return kitOf(look).panel({
    ...framedSlot({ key: `army-${slot.id}`, chosen: slot.selected, waiting: slot.oathWaiting, attributes: {} }),
    face: slot.selected ? "quiet" : "cell",
    width,
    height: LINE_HEIGHT,
    pad: [0, 8, 0, 8],
    label: slot.label,
    press: slot.pick,
    attributes: { "data-side": slot.side, "aria-pressed": String(slot.selected) },
    body: [
      stack(
        [
          slot.selected && pickedRim(look, width),
          crowdedFigure(look, slot, bar),
          column(
            [
              kitOf(look).mapLabel.overPicture(slot.troops),
              row([{ ...staminaBar(slot.stamina, look, "good", LINE_BAR), grow: 1 }], { width: bar }),
            ],
            { width: bar, gap: 2, align: "center", offset: [0, CROWDED_COUNT_AT] },
          ),
        ],
        { width: bar, height: LINE_HEIGHT },
      ),
    ],
  });
};

const lineEntry = (look: HudLook, slot: SlotView, width: number): UiBox => {
  const { type, tone } = look;
  if (slot.kind === "open")
    return kitOf(look).panel({
      ...framedSlot({ key: slot.key, chosen: false, waiting: false, attributes: {} }),
      face: slot.lit ? "primary" : "cell",
      width,
      height: LINE_HEIGHT,
      align: "center",
      justify: "center",
      label: slot.filling ?? words.deployWord,
      press: slot.deploy,
      attributes: { ...keptOathsMark(slot), ...(slot.lit && { "data-lit": "" }) },
      body: [
        column(
          [
            width < CROWDED_BELOW
              ? column([art("plus", 20), text(words.deployWord, type.labelStrong, tone.ink, { lines: 1 })], {
                  align: "center",
                })
              : row([art("plus", 24), text(words.deployWord, type.strong, tone.ink, { lines: 1 })], {
                  gap: 4,
                  align: "center",
                }),
            slot.stamina &&
              slot.stamina.current < slot.stamina.max &&
              row([{ ...staminaBar(slot.stamina, look, "good", SLOT_BAR.height), grow: 1 }], {
                width: SLOT_BAR.width,
              }),
          ],
          { align: "center" },
        ),
      ],
    });
  if (width < CROWDED_BELOW) return crowdedEntry(look, slot, width);
  const across = width - LINE_FIGURE - 16;
  return kitOf(look).panel({
    ...framedSlot({ key: `army-${slot.id}`, chosen: slot.selected, waiting: slot.oathWaiting, attributes: {} }),
    face: slot.selected ? "quiet" : "cell",
    width,
    height: LINE_HEIGHT,
    pad: [0, 8, 0, 4],
    justify: "center",
    label: slot.label,
    press: slot.pick,
    attributes: { "data-side": slot.side, "aria-pressed": String(slot.selected) },
    body: [
      row(
        [
          lineFigure(look, slot),
          column(
            [
              row(
                [
                  text(slot.troops, type.strong, tone.ink, { lines: 1 }),
                  slot.selected && image(iconUrl("chevron-down"), OPENS_SIGN),
                ],
                { gap: 4, align: "center" },
              ),
              row([{ ...staminaBar(slot.stamina, look, "good", LINE_BAR), grow: 1 }], { width: across }),
            ],
            { gap: 1, width: across },
          ),
        ],
        { gap: 4, align: "center" },
      ),
    ],
  });
};

const LINE_HEIGHT = 48;

export const armyRow = (look: HudLook, slots: readonly SlotView[], width: number): UiBox =>
  row(
    slots.map((slot) => lineEntry(look, slot, width / slots.length)),
    { width, element: part({ tag: "div", label: words.armies, attributes: { role: "navigation" } }) },
  );

export const armyLine = (look: HudLook, slots: readonly SlotView[], width: number): UiBox =>
  kitOf(look).panel({
    face: "strip",
    width,
    height: LINE_HEIGHT,
    justify: "center",
    body: [armyRow(look, slots, width)],
  });

export const armyStrip = (look: HudLook, slots: readonly SlotView[], width: number): UiBox => {
  const side = look.frame.notice + look.ends.notice + STRIP_PAD;
  return kitOf(look).panel({
    face: "strip",
    width,
    pad: [STRIP_PAD, STRIP_PAD, STRIP_PAD, STRIP_PAD],
    align: "center",
    body: [tokenRow(look, slots, width - side * 2)],
  });
};

const keptOaths = (look: HudLook, oaths: readonly NamedMark[]): UiBox =>
  row(
    oaths.map((oath) => oathMark(look, oath, KEPT_OATH)),
    { gap: 2, width: TOKEN_PORTRAIT, justify: "center", offset: [0, TOKEN_PORTRAIT - KEPT_OATH] },
  );

const barIn = (width: number): number => Math.min(TOKEN_BAR, width);

const tokenBox = (
  look: HudLook,
  inside: readonly (UiNode | false | undefined)[],
  slot: SlotFrame,
  width: number,
): UiBox => {
  const plated = slot.chosen || slot.lit;
  return kitOf(look).panel({
    ...framedSlot(slot),
    face: slot.chosen ? "quiet" : slot.lit ? "primary" : "cell",
    width,
    gap: plated ? 2 : 4,
    pad: plated ? [4, 0, 10, 0] : [4, 0, 4, 0],
    align: "center",
    body: inside,
  });
};

const armyToken = (look: HudLook, army: ArmyView, width: number): UiBox => {
  const { type, tone } = look;
  return tokenBox(
    look,
    [
      markedPortrait(look, army, TOKEN_PORTRAIT, "topLeft"),
      row([{ ...staminaBar(army.stamina, look), grow: 1 }], { width: barIn(width) }),
      text(army.troops, type.strong, tone.ink, {
        element: { tag: "span", label: `${words.troops} ${army.troops}`, attributes: { role: "img" } },
      }),
      army.drain && drainMark(look, army.drain),
    ],
    {
      key: `army-${army.id}`,
      chosen: army.selected,
      waiting: army.oathWaiting,
      label: army.label,
      press: army.pick,
      attributes: {
        "data-side": army.side,
        ...(army.pick
          ? { "aria-pressed": String(army.selected), ...(army.oathWaiting && { "data-oath-waiting": "" }) }
          : { role: "group", ...(army.selected && { "data-selected": "" }) }),
      },
    },
    width,
  );
};

const openToken = (look: HudLook, slot: OpenSlotView, width: number): UiBox => {
  const { type, tone } = look;
  const busy = slot.filling !== undefined;
  return tokenBox(
    look,
    [
      stack(
        [
          shownMark(look, {
            size: TOKEN_PORTRAIT,
            label: words.deployWord,
            state: "open",
            ...(busy ? { sign: "…", tint: "gold" } : { iconUrl: iconUrl("plus") }),
          }),
          slot.oaths.length > 0 && keptOaths(look, slot.oaths),
        ],
        { width: TOKEN_PORTRAIT, height: TOKEN_PORTRAIT },
      ),
      slot.stamina && !busy && row([{ ...staminaBar(slot.stamina, look), grow: 1 }], { width: barIn(width) }),
      row([], { grow: 1 }),
      text(words.deployWord, type.label, tone.ink, { lines: 1 }),
    ],
    {
      key: slot.key,
      chosen: false,
      waiting: false,
      lit: slot.lit,
      label: slot.filling ?? words.deployWord,
      press: slot.deploy,
      disabled: busy,
      tip: busy ? undefined : slot.tip,
      attributes: { "aria-busy": String(busy), ...keptOathsMark(slot), ...(slot.lit && { "data-lit": "" }) },
    },
    width,
  );
};

const STRIP_PAD = 6;
const TRAY_PORTRAIT = 58;
const TRAY_PAD = 10;

export const armyTray = (look: HudLook, view: PickedArmyView, width: number, maxHeight: number): UiBox => {
  const { type, tone } = look;
  const { army, oaths, verbs, details, close } = view;
  const closing = look.control - 8 + SLOT_GAP;
  const body = width - (look.frame.sheet + TRAY_PAD) * 2 - TRAY_PORTRAIT - 12 - closing;
  const bar = Math.max(40, body - 100);
  const main = kitOf(look).panel({
    face: "bare",
    grow: 1,
    label: words.pickedArmy.details(army.label),
    press: details,
    body: [
      row(
        [
          markedPortrait(look, army, TRAY_PORTRAIT),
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
