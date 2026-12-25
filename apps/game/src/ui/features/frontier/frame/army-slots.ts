import type { HudLook } from "@/three/ui/hud-look";
import type { MarkOptions } from "@/three/ui/parts/mark";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiElement } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import { layerName } from "@bibliothecadao/types";

import { staminaBar } from "../army/army-parts";
import { reachMark } from "../depth-art";
import type { ArmyView, DrainView, NamedMark, OpenSlotView, SlotView } from "./army-view";
import { art, part } from "./frame-marks";

const TOKEN_PORTRAIT = 40;
const SLOT_BAR = { width: 72, height: 4 } as const;
const LINE_SIDE = 8;
const DRAIN_AT = -26;
const FIGURE_OVERLAP = 5;
const LINE = {
  phone: { entry: 72, height: 48, figureFoot: 38, rim: 42, countAt: 12, bar: 5, plus: 20 },
  computer: { entry: 96, height: 64, figureFoot: 54, rim: 58, countAt: 26, bar: 6, plus: 26 },
} as const;
const BUSTS: ReadonlySet<string> = new Set(["knight", "archer", "paladin"]);
const KEPT_OATH = 18;

const lineOf = ({ phone }: HudLook) => (phone ? LINE.phone : LINE.computer);

const keptOathsMark = ({ keptOaths }: OpenSlotView): Record<string, string> =>
  keptOaths === 0 ? {} : { "data-kept-oaths": String(keptOaths) };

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

const oathMark = (look: HudLook, { icon, label, tip }: NamedMark, size: number): UiBox =>
  row([art(icon, size)], {
    element: { tag: "span", label, tip, attributes: { role: "img" } },
  });

const markedPortrait = (look: HudLook, { icon, number, ethereal, side, oathWaiting }: ArmyView, size: number): UiBox =>
  stack(
    [
      kitOf(look).portrait(icon ? iconUrl(icon, 128) : null, false, size, {
        side,
        initial: String(number ?? ""),
        marks: ethereal === undefined ? undefined : { topLeft: layerCorner(ethereal) },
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

const bustUrl = (troop: string): string => `/images/kit/bust-${troop}.webp`;

const troopOf = (icon: string | undefined): string | undefined => icon?.replace(/-t\d$/, "");

const lineFigure = (look: HudLook, army: ArmyView, bar: number): UiBox => {
  const troop = troopOf(army.icon);
  if (troop === undefined || !BUSTS.has(troop))
    return row([markedPortrait(look, army, TOKEN_PORTRAIT)], { width: bar, justify: "center" });
  const size = bar + 2 * FIGURE_OVERLAP;
  return stack([image(bustUrl(troop), size, { offset: [(bar - size) / 2, lineOf(look).figureFoot - size] })], {
    width: bar,
    height: TOKEN_PORTRAIT,
    silent: true,
  });
};

const pickedRim = (look: HudLook, width: number): UiBox => ({
  ...kitOf(look).mapLabel.pickedRim(width - 2, lineOf(look).rim),
  offset: [1 - LINE_SIDE, 1],
});

const armyEntry = (look: HudLook, slot: ArmyView, width: number): UiBox => {
  const bar = width - 2 * LINE_SIDE;
  return kitOf(look).panel({
    ...framedSlot({ key: `army-${slot.id}`, chosen: false, waiting: slot.oathWaiting, attributes: {} }),
    face: "cell",
    width,
    height: lineOf(look).height,
    pad: [0, 8, 0, 8],
    label: slot.label,
    press: slot.pick,
    attributes: { "data-side": slot.side, "aria-pressed": String(slot.selected) },
    body: [
      stack(
        [
          slot.selected && pickedRim(look, width),
          lineFigure(look, slot, bar),
          column(
            [
              kitOf(look).mapLabel.overPicture(slot.troops),
              row([{ ...staminaBar(slot.stamina, look, "good", lineOf(look).bar), grow: 1 }], { width: bar }),
            ],
            { width: bar, gap: 2, align: "center", offset: [0, lineOf(look).countAt] },
          ),
          slot.drain && { ...drainMark(look, slot.drain), offset: [0, DRAIN_AT] },
          slot.oathWaiting && oathWaitingMark(look, bar - 24),
        ],
        { width: bar, height: lineOf(look).height },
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
      height: lineOf(look).height,
      align: "center",
      justify: "center",
      label: slot.filling ?? words.deployWord,
      press: slot.deploy,
      attributes: { ...keptOathsMark(slot), ...(slot.lit && { "data-lit": "" }) },
      body: [
        column(
          [
            column(
              [
                slot.oaths.length > 0 ? keptOaths(look, slot.oaths) : art("plus", lineOf(look).plus),
                text(words.deployWord, type.labelStrong, tone.ink, { lines: 1 }),
              ],
              {
                align: "center",
              },
            ),
            row(
              [
                slot.stamina &&
                  slot.stamina.current < slot.stamina.max && {
                    ...staminaBar(slot.stamina, look, "good", SLOT_BAR.height),
                    grow: 1,
                  },
              ],
              { width: SLOT_BAR.width, height: SLOT_BAR.height },
            ),
          ],
          { align: "center" },
        ),
      ],
    });
  return armyEntry(look, slot, width);
};
export const armyRow = (look: HudLook, slots: readonly SlotView[], room: number): UiBox => {
  const width = Math.min(room, lineOf(look).entry * slots.length);
  return row(
    slots.map((slot) => lineEntry(look, slot, width / slots.length)),
    { width, element: part({ tag: "div", label: words.armies, attributes: { role: "navigation" } }) },
  );
};

export const armyLine = (look: HudLook, slots: readonly SlotView[], width: number): UiBox =>
  kitOf(look).panel({
    face: "strip",
    width,
    height: lineOf(look).height,
    justify: "center",
    body: [armyRow(look, slots, width)],
  });

const keptOaths = (look: HudLook, oaths: readonly NamedMark[]): UiBox =>
  row(
    oaths.map((oath) => oathMark(look, oath, KEPT_OATH)),
    { gap: 2, height: lineOf(look).plus, align: "center" },
  );
