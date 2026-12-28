import { HUD_SEATS as STAGE } from "@/three/game-ui/hud-stage-view";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import {
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiColor,
  type UiElement,
  type UiNode,
} from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { isArmyFace } from "@/ui/design-system/army-face";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import { layerName } from "@bibliothecadao/types";

import { staminaBar } from "../army/army-parts";
import { reachMark } from "../depth-art";
import { type WayDownView, wayDownButton, wayDownLine } from "../army/army-way-down";
import { cannotExplore } from "../shop/held-item-press";
import type { ArmyView, DrainView, NamedMark, OpenSlotView, SlotView } from "./army-view";
import { art, HUD_PART, part } from "./frame-marks";

const TOKEN_PORTRAIT = 40;
const DRAIN = { height: 20, side: 6, tightSide: 3, drop: 14, gap: 2, apart: 2 } as const;
const ROW = {
  widest: 88,
  foot: 43,
  figure: 71,
  figurePast: 8,
  sunk: 18,
  lift: 20,
  flag: 34,
  bar: 6,
  barInset: 12,
  glowInset: 5,
  side: 6,
  under: 10,
} as const;
const OUTLINE = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
] as const;
const STRIP = { width: 298, height: 46, icon: 23, gap: 6 } as const;
const WAY_DOWN_WIDTH = 372;
const BACK = { width: 78, height: 36, overAHead: 20 } as const;
const SHIELD = { height: 104, foot: 17, bar: 48, barHeight: 5, bustTop: 139, drainWidth: 80 } as const;
const KEPT_OATH = { size: 18, height: 20 } as const;

export const shieldsRise = (slots: readonly SlotView[]): number =>
  SHIELD.bustTop - SHIELD.height + (slots.some((slot) => slot.kind === "army" && slot.drain) ? DRAIN.height : 0);

const STANDS_OUT = { "data-stands-out": "" } as const;

const keptOathsMark = ({ keptOaths }: OpenSlotView): Record<string, string> =>
  keptOaths === 0 ? {} : { "data-kept-oaths": String(keptOaths) };

interface SlotFrame {
  key: string;
  label?: string;
  press?: () => void;
  disabled?: boolean;
  tip?: UiElement["tip"];
  attributes: Readonly<Record<string, string>>;
}

const armyDoor = (slot: ArmyView): SlotFrame => ({
  key: `army-${slot.id}`,
  label: slot.label,
  press: slot.pick,
  attributes: {
    "data-side": slot.side,
    ...(slot.oathWaiting && { "data-oath-waiting": "" }),
    ...(slot.pick
      ? { "aria-pressed": String(slot.selected) }
      : { role: "group", ...(slot.selected && { "data-selected": "" }) }),
  },
});

const openDoor = (slot: OpenSlotView): SlotFrame => {
  const isOnItsWay = slot.filling !== undefined;
  return {
    key: slot.key,
    label: slot.filling ?? words.deployWord,
    tip: isOnItsWay ? undefined : slot.tip,
    press: slot.deploy,
    disabled: isOnItsWay,
    attributes: {
      ...keptOathsMark(slot),
      ...(slot.lit && { "data-lit": "" }),
      ...(isOnItsWay && { "aria-busy": "true" }),
    },
  };
};

const oathMark = (look: HudLook, { icon, label, tip }: NamedMark, size: number): UiBox =>
  row([art(icon, size)], {
    element: { tag: "span", label, tip, attributes: { role: "img" } },
  });

const layerMark = (look: HudLook, layer: EtherealLayer): UiBox => ({
  ...kitOf(look).mark({ size: 20, iconUrl: iconUrl(reachMark(layer)), label: layerName(layer), state: "open" }),
});

const oathWaitingMark = (look: HudLook): UiBox =>
  kitOf(look).mark({ size: 24, iconUrl: iconUrl("shrine"), label: words.oathWaiting, tint: "gold" });

const toldDrain = ({ line }: DrainView): Pick<UiBox, "element"> => ({
  element: { tag: "span", label: line, tip: line, attributes: { role: "img", "data-poison": "", ...STANDS_OUT } },
});

const drainToldIn = (look: HudLook, { fullestFirst }: DrainView, room: number) => {
  const taken = DRAIN.drop + DRAIN.gap + 2 * DRAIN.side + DRAIN.apart;
  const said = fullestFirst.find((each) => textWidth(each, look.type.labelStrong) + taken <= room);
  return { said: said ?? fullestFirst.at(-1)!, drop: said !== undefined };
};

const drainMark = (look: HudLook, drain: DrainView, bar: number, top: number): UiBox => {
  const { said, drop } = drainToldIn(look, drain, bar);
  const told = [drop && art("poison", DRAIN.drop), text(said, look.type.labelStrong, look.tone.bad, { lines: 1 })];
  const plate = kitOf(look).mapLabel.tag([row(told, { gap: DRAIN.gap, align: "center" })], {
    tint: look.tone.bad,
    height: DRAIN.height,
    plate: "dark",
    sidePad: drop ? DRAIN.side : DRAIN.tightSide,
  });
  return row([{ ...plate, ...toldDrain(drain) }], {
    width: bar,
    justify: "center",
    offset: [0, top],
  });
};

const isTired = (slot: SlotView): boolean => slot.kind === "army" && cannotExplore(slot);

const figureSizeIn = (width: number): number => Math.min(ROW.figure, width + ROW.figurePast);

const riseIn = (slot: SlotView, width: number): number => {
  const figure = figureSizeIn(width) - ROW.sunk;
  if (slot.kind === "open") return figure;
  return figure + (slot.selected ? ROW.lift : 0) + (slot.drain ? DRAIN.height : 0);
};

const standingFigure = (look: HudLook, slot: ArmyView, width: number, foot: number): UiNode[] => {
  const { icon, side, number } = slot;
  if (icon === undefined || !isArmyFace(icon)) {
    const initial = String(number ?? "");
    const portrait = kitOf(look).portrait(icon ? iconUrl(icon, 128) : null, false, TOKEN_PORTRAIT, { side, initial });
    return [{ ...portrait, offset: [(width - TOKEN_PORTRAIT) / 2, foot - TOKEN_PORTRAIT] }];
  }
  const size = figureSizeIn(width);
  const tired = isTired(slot);
  const drawnAt = (across: number, down: number, painted: { bright: number; opacity?: number; grey?: boolean }) =>
    image(iconUrl(icon, 128), size, { ...painted, silent: true, offset: [across, down] });
  const outline = tired ? OUTLINE.map(([across, down]) => drawnAt(across, down, { bright: 5, opacity: 0.8 })) : [];
  const figure = drawnAt(0, 0, tired ? { bright: 0.68, grey: true } : { bright: 1 });
  return [
    stack([...outline, figure], {
      width: size,
      height: size,
      offset: [(width - size) / 2, foot + ROW.sunk - size],
      untouched: true,
      element: { tag: "span", attributes: STANDS_OUT },
    }),
  ];
};

const footOf = (
  look: HudLook,
  { word, tint, stamina, face }: { word: string; tint: UiColor; stamina?: StaminaBar; face: "strip" | "primary" },
  width: number,
): UiBox =>
  kitOf(look).panel({
    face,
    width,
    height: ROW.foot,
    gap: 2,
    align: "center",
    justify: "center",
    body: [
      text(word, look.type.labelStrong, tint, { lines: 1 }),
      stamina && row([{ ...staminaBar(stamina, look, "good", ROW.bar), grow: 1 }], { width: width - ROW.barInset * 2 }),
    ],
  });

const armyInTheRow = (look: HudLook, slot: ArmyView, width: number, foot: number): UiNode[] => {
  const lifted = foot - (slot.selected ? ROW.lift : 0);
  const glow = width - ROW.glowInset * 2;
  const head = lifted + ROW.sunk - figureSizeIn(width);
  return [
    slot.selected && {
      ...kitOf(look).mapLabel.pickedGlow(glow),
      offset: [ROW.glowInset, lifted + ROW.sunk - glow] as const,
    },
    ...standingFigure(look, slot, width, lifted),
    slot.drain && drainMark(look, slot.drain, width, head - DRAIN.height),
    {
      ...footOf(
        look,
        {
          word: slot.troops,
          tint: look.tone.ink,
          stamina: slot.stamina,
          face: slot.selected ? "primary" : "strip",
        },
        width,
      ),
      offset: [0, foot] as const,
    },
    slot.ethereal !== undefined && { ...layerMark(look, slot.ethereal), offset: [0, foot - 14] as const },
    slot.oathWaiting && { ...oathWaitingMark(look), offset: [width - 26, foot - 16] as const },
  ].filter((node): node is UiBox => Boolean(node));
};

const openInTheRow = (look: HudLook, slot: OpenSlotView, width: number, foot: number): UiNode[] => {
  const isOnItsWay = slot.filling !== undefined;
  const showsStart = !isOnItsWay && slot.stamina && slot.stamina.current < slot.stamina.max;
  const sign = slot.oaths.length > 0 ? keptOaths(look, slot.oaths) : art("deploy", ROW.flag, 0.78);
  return [
    row([sign], { width, height: ROW.flag, justify: "center", align: "end", offset: [0, foot + 3 - ROW.flag] }),
    {
      ...footOf(
        look,
        {
          word: isOnItsWay ? "…" : words.deployWord,
          tint: look.tone.gold,
          stamina: showsStart ? slot.stamina : undefined,
          face: slot.lit && !isOnItsWay ? "primary" : "strip",
        },
        width,
      ),
      offset: [0, foot],
    },
  ];
};

const ARMIES = part({ tag: "div", label: words.armies, attributes: { role: "navigation" } });

const armyRow = (look: HudLook, slots: readonly SlotView[], room: number): UiBox => {
  const width = Math.min(ROW.widest, room / slots.length);
  const foot = Math.max(...slots.map((slot) => riseIn(slot, width)));
  const height = foot + ROW.foot;
  const places = slots.map((slot) => {
    const isArmy = slot.kind === "army";
    const door = isArmy ? armyDoor(slot) : openDoor(slot);
    const drawn = isArmy ? armyInTheRow(look, slot, width, foot) : openInTheRow(look, slot, width, foot);
    return kitOf(look).panel({
      ...door,
      face: "hung",
      width,
      height,
      voice: "tab",
      body: [stack(drawn, { width, height })],
    });
  });
  return row([row(places, { height, element: ARMIES })], { width: room, justify: "center" });
};

interface ArmyStripView {
  open: boolean;
  holdsRefill: boolean;
  press: () => void;
}

const STRIP_WORDS = [
  ["shrine", words.unitDetails.oaths],
  ["item-sword", words.unitDetails.relics],
] as const;
const REFILL_WORD = ["stamina", words.shop.items.StaminaRefill.short] as const;

const armyStrip = (look: HudLook, { open, holdsRefill, press }: ArmyStripView): UiBox =>
  kitOf(look).panel({
    face: "strip",
    width: STRIP.width,
    height: STRIP.height,
    align: "center",
    justify: "center",
    label: words.hud.armyDetails,
    press,
    attributes: { ...HUD_PART, "aria-expanded": String(open) },
    body: [
      row(
        [
          ...[...STRIP_WORDS, ...(holdsRefill ? [REFILL_WORD] : [])].flatMap(([icon, word]) => [
            art(icon, STRIP.icon),
            text(word, look.type.strong, look.tone.ink, { lines: 1 }),
          ]),
          art("chevron-down", 14),
        ],
        { gap: STRIP.gap, align: "center" },
      ),
    ],
  });

const wayDownStrip = (look: HudLook, view: WayDownView, width: number): UiBox =>
  view.entry
    ? kitOf(look).panel({
        face: "strip",
        width: Math.min(WAY_DOWN_WIDTH, width),
        pad: [6, 8, 6, 14],
        attributes: HUD_PART,
        body: [
          row([column([wayDownLine(look, view.entry)], { grow: 1 }), wayDownButton(look, view)], {
            gap: 10,
            align: "center",
          }),
        ],
      })
    : { ...wayDownButton(look, view), key: "way-down" };

interface ArmiesAtTheFootView {
  slots: readonly SlotView[];
  strip: ArmyStripView | null;
  wayDown: WayDownView | null;
}

export const armiesAtTheFoot = (look: HudLook, { slots, strip, wayDown }: ArmiesAtTheFootView, width: number): UiBox =>
  column(
    [
      wayDown && wayDownStrip(look, wayDown, width - 2 * ROW.side),
      strip && armyStrip(look, strip),
      armyRow(look, slots, width - 2 * ROW.side),
    ],
    {
      width,
      gap: 6,
      align: "center",
      pad: [0, 0, ROW.under, 0],
    },
  );

interface BackView {
  press: () => void;
  overAFigure: boolean;
}

export const backFromArmies = (
  look: HudLook,
  place: Record<string, string>,
  { press, overAFigure }: BackView,
): UiBox => {
  const back = kitOf(look).panel({
    face: "strip",
    width: BACK.width,
    height: BACK.height,
    align: "center",
    justify: "center",
    press,
    label: words.hud.back,
    attributes: { ...HUD_PART, "data-armies-back": "", ...place },
    body: [
      row([art("chevron-down", 14), text(words.hud.back, look.type.labelStrong, look.tone.gold, { lines: 1 })], {
        gap: 6,
        align: "center",
      }),
    ],
  });
  return column([back], { pad: [0, 0, overAFigure ? BACK.overAHead : 0, 0] });
};

const keptOaths = (look: HudLook, oaths: readonly NamedMark[]): UiBox =>
  row(
    oaths.map((oath) => oathMark(look, oath, KEPT_OATH.size)),
    { gap: 2, height: KEPT_OATH.height, align: "center" },
  );

const armyOnTheShield = (look: HudLook, slot: ArmyView): UiNode[] => {
  const tired = isTired(slot);
  const { pitch } = STAGE.shield;
  return [
    column(
      [
        text(slot.troops, look.type.strong, tired ? look.tone.muted : look.tone.ink, { lines: 1 }),
        row([{ ...staminaBar(slot.stamina, look, tired ? "bad" : "good", SHIELD.barHeight), grow: 1 }], {
          width: SHIELD.bar,
        }),
      ],
      { width: pitch, height: SHIELD.height, gap: 1, align: "center", justify: "end", pad: [0, 0, SHIELD.foot, 0] },
    ),
    slot.ethereal !== undefined && { ...layerMark(look, slot.ethereal), offset: [6, 26] as const },
    slot.oathWaiting && { ...oathWaitingMark(look), offset: [pitch - 30, 24] as const },
    slot.drain && {
      ...drainMark(look, slot.drain, SHIELD.drainWidth, SHIELD.height - SHIELD.bustTop - DRAIN.height),
      offset: [(pitch - SHIELD.drainWidth) / 2, SHIELD.height - SHIELD.bustTop - DRAIN.height] as const,
    },
  ].filter((node): node is UiBox => Boolean(node));
};

const openOnTheShield = (look: HudLook, slot: OpenSlotView): UiNode[] => {
  const isOnItsWay = slot.filling !== undefined;
  const showsStart = !isOnItsWay && slot.stamina && slot.stamina.current < slot.stamina.max;
  return [
    column(
      [
        slot.oaths.length > 0 && keptOaths(look, slot.oaths),
        text(isOnItsWay ? "…" : words.deployWord, look.type.labelStrong, look.tone.ink, { lines: 1 }),
        showsStart &&
          row([{ ...staminaBar(slot.stamina, look, "good", SHIELD.barHeight), grow: 1 }], { width: SHIELD.bar }),
      ],
      {
        width: STAGE.shield.pitch,
        height: SHIELD.height,
        gap: 2,
        align: "center",
        justify: "end",
        pad: [0, 0, SHIELD.foot, 0],
      },
    ),
  ];
};

const shieldOf = (look: HudLook, slot: SlotView): UiBox => {
  const { pitch, rise } = STAGE.shield;
  const isArmy = slot.kind === "army";
  const { attributes, ...door } = isArmy ? armyDoor(slot) : openDoor(slot);
  const drawn = isArmy ? armyOnTheShield(look, slot) : openOnTheShield(look, slot);
  const lift = isArmy && slot.selected ? -rise : 0;
  return kitOf(look).panel({
    ...door,
    face: "hung",
    chosen: !isArmy && slot.lit,
    width: pitch,
    height: SHIELD.height,
    voice: "tab",
    attributes: { ...HUD_PART, ...attributes },
    body: [stack(drawn, { width: pitch, height: SHIELD.height, offset: [0, lift] })],
  });
};

export const armyShields = (look: HudLook, slots: readonly SlotView[]): UiBox =>
  row(
    slots.map((slot) => shieldOf(look, slot)),
    { height: SHIELD.height, element: ARMIES },
  );
