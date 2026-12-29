import { drawnUrl } from "@/three/ui/parts/drawn";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiElement } from "@/three/ui/ui-node";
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

const ARMIES = part({ tag: "div", label: words.armies, attributes: { role: "navigation" } });

const keptOaths = (look: HudLook, oaths: readonly NamedMark[]): UiBox =>
  row(
    oaths.map((oath) => oathMark(look, oath, KEPT_OATH.size)),
    { gap: 2, height: KEPT_OATH.height, align: "center" },
  );

const banner = (lit: boolean) =>
  drawnUrl(
    100,
    100,
    `
<defs><linearGradient id="cloth" x2="0" y2="1"><stop stop-color="${lit ? "#e59b3e" : "#287774"}"/><stop offset="1" stop-color="#081622"/></linearGradient></defs>
<path d="M2 24L50 7L98 24V89L90 98H10L2 89Z" fill="url(#cloth)" stroke="${lit ? "#ffcd72" : "#779292"}" stroke-width="${lit ? 4 : 2}"/>`,
  );
const CLOTH = banner(false);
const CHOSEN = banner(true);
const SHADE = drawnUrl(
  100,
  100,
  `<defs><linearGradient id="veil" x2="0" y2="1"><stop offset=".45" stop-color="#061320" stop-opacity="0"/><stop offset=".86" stop-color="#061320"/></linearGradient></defs><path d="M4 35H96V88L89 96H11L4 88Z" fill="url(#veil)"/>`,
);
const PICKED = drawnUrl(20, 12, '<path d="M0 0H20L10 12Z" fill="#ffda8b"/>');
const DEPLOY = drawnUrl(
  80,
  80,
  '<path d="M40 2L78 40L40 78L2 40Z" fill="#061320" fill-opacity=".85" stroke="#d6b274"/><path d="M29 40H51M40 29V51" stroke="#ffdc8a" stroke-width="4"/>',
);

const company = (look: HudLook, slot: ArmyView, width: number): UiBox => {
  const tired = cannotExplore(slot);
  const url = slot.icon ? iconUrl(slot.icon, 128) : slot.portrait;
  const size = width < 70 ? 15 : look.phone ? 20 : 24;
  return stack(
    [
      image(slot.selected ? CHOSEN : CLOTH, width),
      stack([image(url, width, { grey: tired, bright: tired ? 0.75 : 1 })], {
        width,
        height: width,
        untouched: true,
        element: { tag: "span", attributes: STANDS_OUT },
      }),
      image(SHADE, width),
      row(
        [text(slot.troops, { ...look.type.strong, size, line: size + 2 }, look.tone.ink, { lines: 1, shrink: true })],
        { width: width - 6, height: size + 2, justify: "center", offset: [3, width - size - 13] },
      ),
      slot.ethereal !== undefined && { ...layerMark(look, slot.ethereal), offset: [0, 0] },
      slot.oathWaiting && { ...oathWaitingMark(look), offset: [width - 24, 0] },
    ],
    { width, height: width },
  );
};

const vacancy = (look: HudLook, slot: OpenSlotView, width: number): UiBox => {
  const size = Math.floor(width * 0.85);
  return stack(
    [image(DEPLOY, size, { opacity: slot.lit ? 1 : 0.85 }), slot.oaths.length > 0 && keptOaths(look, slot.oaths)],
    { width, height: width, align: "center", justify: "center" },
  );
};

const slotBanner = (look: HudLook, slot: SlotView, width: number, head: number) => {
  const army = slot.kind === "army";
  const selected = army ? slot.selected : slot.lit;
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
          bar && row([{ ...bar, grow: 1 }], { width: width - 16, offset: [8, top + width - 10] }),
          row(
            [
              text(caption, look.type.labelStrong, selected || !army ? look.tone.gold : look.tone.ink, {
                lines: 1,
                shrink: true,
              }),
            ],
            { width, justify: "center", offset: [0, top + width + 2] },
          ),
          drain && drainMark(look, drain, width, top - DRAIN.height),
          selected &&
            image(PICKED, 20, { height: 12, offset: [width / 2 - 10, top - (drain ? DRAIN.height : 0) - 14] }),
        ],
        { width, height },
      ),
    ],
  });
};

export const armiesAtTheFoot = (look: HudLook, slots: readonly SlotView[], room: number): UiBox => {
  const gap = look.phone ? 6 : 14;
  const width = Math.min(look.phone ? 86 : 106, Math.floor((room + gap) / Math.max(1, slots.length)) - gap);
  const head = Math.max(
    0,
    ...slots.map((slot) =>
      slot.kind === "army" ? (slot.selected ? 28 : 0) + (slot.drain ? DRAIN.height : 0) : slot.lit ? 28 : 0,
    ),
  );
  const hand = row(
    slots.map((slot) => slotBanner(look, slot, width, head)),
    { gap, element: ARMIES },
  );
  return look.phone ? row([hand], { width: room, justify: "center" }) : hand;
};
