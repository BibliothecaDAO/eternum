import type { HudLook } from "@/three/ui/hud-look";
import { courtArt, courtMark, kitOf } from "@/three/ui/ui-kit";
import { image, row, stack, text, type UiBox, type UiElement } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import { layerName } from "@bibliothecadao/types";

import { staminaBar } from "../army/army-parts";
import { reachMark } from "../depth-art";
import { cannotExplore } from "../shop/held-item-press";
import type { ArmyView, DrainView, NamedMark, OpenSlotView, SlotView } from "./army-view";
import { art, part } from "./frame-marks";

const DRAIN = { height: 20, side: 6, tightSide: 3, drop: 14, gap: 2, apart: 2 } as const;
const KEPT_OATH = { size: 18, height: 20 } as const;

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
      ? { "aria-pressed": String(slot.selected), "aria-expanded": String(!!slot.expanded) }
      : { role: "group", ...(slot.selected && { "data-selected": "" }) }),
  },
});

const DEPLOY_RIM = courtMark("M16 3 29 16 16 29 3 16ZM16 5 27 16 16 27 5 16Z");

const suggested = (slot: OpenSlotView) => slot.lit && slot.filling === undefined && !slot.expanded;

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
      "aria-expanded": String(!!slot.expanded),
      ...(suggested(slot) && { "data-lit": "" }),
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

const DRAIN_LAYOUTS = [
  { drop: true, sidePad: DRAIN.side },
  { drop: true, sidePad: DRAIN.tightSide },
  { drop: false, sidePad: DRAIN.tightSide },
] as const;

const drainToldIn = (look: HudLook, { fullestFirst }: DrainView, room: number) => {
  const layouts = fullestFirst.flatMap((said) => DRAIN_LAYOUTS.map((layout) => ({ said, ...layout })));
  const widthOf = ({ said, drop, sidePad }: (typeof layouts)[number]) =>
    textWidth(said, look.type.labelStrong) + (drop ? DRAIN.drop + DRAIN.gap : 0) + 2 * sidePad + DRAIN.apart;
  return layouts.find((layout) => widthOf(layout) <= room) ?? layouts.at(-1)!;
};

const drainMark = (look: HudLook, drain: DrainView, bar: number, top: number): UiBox => {
  const { said, drop, sidePad } = drainToldIn(look, drain, bar);
  const told = [drop && art("poison", DRAIN.drop), text(said, look.type.labelStrong, look.tone.bad, { lines: 1 })];
  const plate = kitOf(look).mapLabel.tag([row(told, { gap: DRAIN.gap, align: "center" })], {
    tint: look.tone.bad,
    height: DRAIN.height,
    plate: "dark",
    sidePad,
  });
  return row([{ ...plate, ...toldDrain(drain) }], {
    width: bar,
    justify: "center",
    offset: [0, top],
  });
};

const ARMIES = part({
  tag: "div",
  get label() {
    return words.armies;
  },
  attributes: { role: "navigation" },
});

const keptOaths = (look: HudLook, oaths: readonly NamedMark[]): UiBox =>
  row(
    oaths.map((oath) => oathMark(look, oath, KEPT_OATH.size)),
    { gap: 2, height: KEPT_OATH.height, align: "center" },
  );

const company = (look: HudLook, slot: ArmyView, width: number): UiBox => {
  const tired = cannotExplore(slot);
  const url = iconUrl(slot.icon, 128);
  const letters = width < 70 ? look.type.labelStrong : look.type.title;
  const countTop = width - letters.line - 11;
  return stack(
    [
      image(slot.selected ? courtArt.CHOSEN : courtArt.CLOTH, width),
      image(courtArt.SHADE, width),
      stack([image(url, width, { height: countTop, grey: tired, bright: tired ? 0.75 : 1 })], {
        width,
        height: width,
        untouched: true,
        element: { tag: "span", attributes: STANDS_OUT },
      }),
      row([text(slot.troops, letters, look.tone.ink, { lines: 1, shrink: true })], {
        width: width - 6,
        height: letters.line,
        justify: "center",
        offset: [3, countTop],
      }),
      slot.ethereal !== undefined && { ...layerMark(look, slot.ethereal), offset: [0, 0] },
      slot.oathWaiting && { ...oathWaitingMark(look), offset: [width - 24, 0] },
    ],
    { width, height: width },
  );
};

const vacancy = (look: HudLook, slot: OpenSlotView, width: number): UiBox => {
  const size = Math.floor(width * 0.85);
  const lit = suggested(slot);
  return stack(
    [
      image(courtArt.DEPLOY, size, { opacity: lit ? 1 : 0.85 }),
      lit && image(DEPLOY_RIM, size),
      slot.oaths.length > 0 && keptOaths(look, slot.oaths),
    ],
    { width, height: width, align: "center", justify: "center" },
  );
};

const slotBanner = (look: HudLook, slot: SlotView, width: number, head: number) => {
  const army = slot.kind === "army";
  const selected = army && slot.selected;
  const top = head - (selected ? 14 : 0);
  const caption = army ? (width < 70 ? String(slot.number) : slot.name) : slot.filling ? "…" : words.deployWord;
  const height = head + width + 24;
  const figure = army ? company(look, slot, width) : vacancy(look, slot, width);
  const drain = army && slot.drain;
  const bar = slot.stamina && staminaBar(slot.stamina, look, army && cannotExplore(slot) ? "bad" : "good", 5);
  return kitOf(look).panel({
    ...(army ? armyDoor(slot) : openDoor(slot)),
    face: "hung",
    width,
    height,
    voice: "tab",
    body: [
      stack(
        [
          { ...figure, offset: [0, top] },
          bar && row([{ ...bar, grow: 1 }], { width: width - 16, offset: [8, top + width - (army ? 10 : 2)] }),
          row(
            [
              text(caption, look.type.labelStrong, selected || !army ? look.tone.gold : look.tone.ink, {
                lines: 1,
                shrink: true,
              }),
            ],
            { width, justify: "center", offset: [0, top + width + (army ? 2 : 5)] },
          ),
          drain && drainMark(look, drain, width, top - DRAIN.height),
          selected &&
            image(courtArt.PICKED, 20, { height: 12, offset: [width / 2 - 10, top - (drain ? DRAIN.height : 0) - 14] }),
        ],
        { width, height },
      ),
    ],
  });
};

export const armiesAtTheFoot = (look: HudLook, slots: readonly SlotView[], room: number): UiBox => {
  const gap = look.phone ? 6 : 14;
  const width = Math.min(look.phone ? 86 : 88, Math.floor((room + gap) / Math.max(1, slots.length)) - gap);
  const head = Math.max(
    0,
    ...slots.map((slot) => (slot.kind === "army" ? (slot.selected ? 28 : 0) + (slot.drain ? DRAIN.height : 0) : 0)),
  );
  const hand = row(
    slots.map((slot) => slotBanner(look, slot, width, head)),
    { gap, element: ARMIES },
  );
  return look.phone ? row([hand], { width: room, justify: "center" }) : hand;
};
