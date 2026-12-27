import { HUD_SEATS as STAGE } from "@/three/game-ui/hud-stage-view";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiNode } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { isArmyFace } from "@/ui/design-system/army-face";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import { layerName } from "@bibliothecadao/types";

import { staminaBar } from "../army/army-parts";
import { reachMark } from "../depth-art";
import { cannotExplore } from "../shop/held-item-press";
import type { ArmyView, DrainView, NamedMark, OpenSlotView, SlotView } from "./army-view";
import { art, HUD_PART, part } from "./frame-marks";

const TOKEN_PORTRAIT = 40;
const UNDER_COUNT = 2;
const LINE_SLACK = 2;
const LINE_SIDE = 8;
const DRAIN = { height: 20, side: 6, tightSide: 3, drop: 14, gap: 2, apart: 2 } as const;
const FIGURE_OVERLAP = 5;
const LINE = { entry: 72, height: 48, figureFoot: 38, rim: 42, countAt: 12, bar: 5, plus: 20 } as const;
const SHIELD = { height: 104, foot: 17, bar: 48, barHeight: 5, bustTop: 139, drainWidth: 80 } as const;
const KEPT_OATH = 18;

const staminaTop = (look: HudLook): number => LINE.countAt + look.type.strong.line + UNDER_COUNT;

const figureSizeIn = (bar: number): number => bar + 2 * FIGURE_OVERLAP;

export const armyFiguresRise = ({ phone }: HudLook, slots: readonly SlotView[]): number => {
  const isPoisonTold = slots.some((slot) => slot.kind === "army" && slot.drain);
  const figures = phone ? figureSizeIn(LINE.entry - 2 * LINE_SIDE) - LINE.figureFoot : SHIELD.bustTop - SHIELD.height;
  return figures + (isPoisonTold ? DRAIN.height : 0);
};

const STANDS_OUT = { "data-stands-out": "" } as const;

const keptOathsMark = ({ keptOaths }: OpenSlotView): Record<string, string> =>
  keptOaths === 0 ? {} : { "data-kept-oaths": String(keptOaths) };

interface SlotFrame {
  key: string;
  waiting: boolean;
  label?: string;
  press?: () => void;
  disabled?: boolean;
  tip?: UiElement["tip"];
  attributes: Readonly<Record<string, string>>;
}

const armyDoor = (slot: ArmyView): SlotFrame => ({
  key: `army-${slot.id}`,
  waiting: slot.oathWaiting,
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
    waiting: false,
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

const framedSlot = ({ waiting, ...slot }: SlotFrame) => ({
  ...slot,
  edge: waiting ? ("gold" as const) : undefined,
  edgeWidth: 2 as const,
});

const oathMark = (look: HudLook, { icon, label, tip }: NamedMark, size: number): UiBox =>
  row([art(icon, size)], {
    element: { tag: "span", label, tip, attributes: { role: "img" } },
  });

const layerMark = (look: HudLook, layer: EtherealLayer): UiBox => ({
  ...kitOf(look).mark({ size: 20, iconUrl: iconUrl(reachMark(layer)), label: layerName(layer), state: "open" }),
  offset: [2 - LINE_SIDE, -10],
});

const oathWaitingMark = (look: HudLook, left: number): UiBox => ({
  ...kitOf(look).mark({ size: 24, iconUrl: iconUrl("shrine"), label: words.oathWaiting, tint: "gold" }),
  offset: [left, -10],
});

const toldDrain = ({ line }: DrainView): Pick<UiBox, "element"> => ({
  element: { tag: "span", label: line, tip: line, attributes: { role: "img", "data-poison": "", ...STANDS_OUT } },
});

const drainToldIn = (look: HudLook, { figure, short }: DrainView, room: number) => {
  const taken = DRAIN.drop + DRAIN.gap + 2 * DRAIN.side + DRAIN.apart;
  const said = [figure, short].find((each) => textWidth(each, look.type.labelStrong) + taken <= room);
  return { said: said ?? short, drop: said !== undefined };
};

const drainMark = (look: HudLook, drain: DrainView, bar: number, top: number): UiBox => {
  const { said, drop } = drainToldIn(look, drain, bar + 2 * LINE_SIDE);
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

const lineFigure = (look: HudLook, { icon, side, number }: ArmyView, bar: number): UiBox => {
  if (icon === undefined || !isArmyFace(icon)) {
    const initial = String(number ?? "");
    const portrait = kitOf(look).portrait(icon ? iconUrl(icon, 128) : null, false, TOKEN_PORTRAIT, { side, initial });
    return row([portrait], { width: bar, justify: "center" });
  }
  const size = figureSizeIn(bar);
  const figure = row([image(iconUrl(icon), size, { silent: true })], {
    width: size,
    height: size,
    offset: [(bar - size) / 2, LINE.figureFoot - size],
    untouched: true,
    element: { tag: "span", attributes: STANDS_OUT },
  });
  return stack([figure], { width: bar, height: TOKEN_PORTRAIT });
};

const pickedRim = (look: HudLook, width: number): UiBox => ({
  ...kitOf(look).mapLabel.pickedRim(width - 2, LINE.rim),
  offset: [1 - LINE_SIDE, 1],
});

const armyEntry = (look: HudLook, slot: ArmyView, width: number): UiBox => {
  const bar = width - 2 * LINE_SIDE;
  return kitOf(look).panel({
    ...framedSlot(armyDoor(slot)),
    face: "cell",
    width,
    height: LINE.height,
    pad: [0, 8, 0, 8],
    body: [
      stack(
        [
          slot.selected && pickedRim(look, width),
          lineFigure(look, slot, bar),
          column(
            [
              kitOf(look).mapLabel.overPicture(slot.troops),
              row([{ ...staminaBar(slot.stamina, look, "good", LINE.bar), grow: 1 }], { width: bar }),
            ],
            { width: bar, gap: UNDER_COUNT, align: "center", offset: [0, LINE.countAt] },
          ),
          slot.drain && drainMark(look, slot.drain, bar, LINE.figureFoot - figureSizeIn(bar) - DRAIN.height),
          slot.ethereal !== undefined && layerMark(look, slot.ethereal),
          slot.oathWaiting && oathWaitingMark(look, bar - 24),
        ],
        { width: bar, height: LINE.height },
      ),
    ],
  });
};

const openEntry = (look: HudLook, slot: OpenSlotView, width: number): UiBox => {
  const { type, tone } = look;
  const { plus, height } = LINE;
  const bar = width - 2 * LINE_SIDE;
  const barTop = staminaTop(look);
  const wordTop = barTop + LINE_SLACK - type.labelStrong.line;
  const isOnItsWay = slot.filling !== undefined;
  const sign = isOnItsWay
    ? row([text("…", type.heading, tone.gold)], { height: plus, align: "center" })
    : slot.oaths.length > 0
      ? keptOaths(look, slot.oaths)
      : art("plus", plus);
  const showsStart = !isOnItsWay && slot.stamina && slot.stamina.current < slot.stamina.max;
  return kitOf(look).panel({
    ...framedSlot(openDoor(slot)),
    face: slot.lit && !isOnItsWay ? "primary" : "cell",
    width,
    height,
    pad: [0, LINE_SIDE, 0, LINE_SIDE],
    body: [
      stack(
        [
          row([sign], { width: bar, justify: "center", offset: [0, wordTop + LINE_SLACK - plus] }),
          row([text(words.deployWord, type.labelStrong, tone.ink, { lines: 1 })], {
            width: bar,
            justify: "center",
            offset: [0, wordTop],
          }),
          showsStart && {
            ...row([{ ...staminaBar(slot.stamina, look, "good", LINE.bar), grow: 1 }], { width: bar }),
            offset: [0, barTop],
          },
        ],
        { width: bar, height },
      ),
    ],
  });
};

const lineEntry = (look: HudLook, slot: SlotView, width: number): UiBox =>
  slot.kind === "open" ? openEntry(look, slot, width) : armyEntry(look, slot, width);

const ARMIES = part({ tag: "div", label: words.armies, attributes: { role: "navigation" } });

export const armyLine = (look: HudLook, slots: readonly SlotView[], width: number): UiBox => {
  const across = Math.min(width, LINE.entry * slots.length);
  const entries = slots.map((slot) => lineEntry(look, slot, across / slots.length));
  return kitOf(look).panel({
    face: "strip",
    width,
    height: LINE.height,
    justify: "center",
    body: [row(entries, { width: across, element: ARMIES })],
  });
};

const keptOaths = (look: HudLook, oaths: readonly NamedMark[]): UiBox =>
  row(
    oaths.map((oath) => oathMark(look, oath, KEPT_OATH)),
    { gap: 2, height: LINE.plus, align: "center" },
  );

const armyOnTheShield = (look: HudLook, slot: ArmyView): UiNode[] => {
  const tired = cannotExplore(slot);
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
    slot.oathWaiting && { ...oathWaitingMark(look, 0), offset: [pitch - 30, 24] as const },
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
  const { waiting: _, attributes, ...door } = isArmy ? armyDoor(slot) : openDoor(slot);
  const drawn = isArmy ? armyOnTheShield(look, slot) : openOnTheShield(look, slot);
  const lift = isArmy && slot.selected ? -rise : 0;
  return kitOf(look).panel({
    ...door,
    face: "bare",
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
