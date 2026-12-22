import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { PlateOptions } from "@/three/ui/parts/plate";
import type { UiTint } from "@/three/ui/ui-look";
import { image, row, stack, text, type UiBox, type UiElement, type UiNode } from "@/three/ui/ui-node";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import { formatExact, layerName, tierNumeral, type TroopType } from "@bibliothecadao/types";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { STAMINA_SEGMENT } from "@/ui/design-system/kit/stamina-segment";
import { type Rank, words } from "@/ui/design-system/kit/words";

import { reachMark } from "../depth-art";
import { combatMarkOf } from "../sites/combat-mark";

const BAR_HEIGHT = 4;
const MARK_SIZE = 20;

export const staminaBar = (
  stamina: StaminaBar | undefined,
  look: HudLook,
  tint: UiTint = "good",
  height = BAR_HEIGHT,
): UiBox =>
  kitOf(look).bar({
    label: words.stamina,
    value: stamina?.current ?? null,
    max: stamina?.max ?? 0,
    segment: STAMINA_SEGMENT,
    tint,
    height,
  });

const cornerMark = (icon: IconMeaning, label: string, offset: readonly [number, number], look: HudLook): UiNode => ({
  ...kitOf(look).mark({ size: MARK_SIZE, iconUrl: iconUrl(icon), label, state: "open" }),
  offset,
});

export const rankGem = (look: HudLook, tier: Exclude<Rank, 0>, size: 20 | 24 = 24): UiBox =>
  kitOf(look).mark({
    size,
    shape: "gem",
    sign: tierNumeral(tier),
    label: tierNumeral(tier),
    tint: look.rarity[tier],
  });

const portraitFace = (art: IconMeaning | undefined, initial: string | undefined, size: number, look: HudLook) =>
  art
    ? image(iconUrl(art, 128), size, { radius: size / 2 })
    : initial !== undefined && text(initial, look.type.strong, look.tone.ink);

interface PortraitView {
  art: IconMeaning | undefined;
  initial?: string;
  category?: TroopType;
  ethereal?: EtherealLayer;
  layerAt?: "corner" | "side";
}

export const armyPortrait = (
  { art, initial, category, ethereal, layerAt = "corner" }: PortraitView,
  size: number,
  look: HudLook,
  { edge = "lineStrong", edgeWidth }: Pick<PlateOptions, "edge" | "edgeWidth"> = {},
): UiBox => {
  const mark = category && combatMarkOf(category);
  return stack(
    [
      kitOf(look).plate(
        row([portraitFace(art, initial, size - 4, look)], {
          width: size,
          height: size,
          align: "center",
          justify: "center",
        }),
        { face: "round", edge, edgeWidth },
      ),
      mark && cornerMark(mark.icon, mark.label, [size - MARK_SIZE + 4, size - MARK_SIZE + 4], look),
      ethereal !== undefined &&
        cornerMark(
          reachMark(ethereal),
          layerName(ethereal),
          layerAt === "side" ? [-8, -6] : [-6, size - MARK_SIZE + 6],
          look,
        ),
    ],
    { width: size, height: size, element: { tag: "span", label: words.troops } },
  );
};

export const iconLine = (
  icon: IconMeaning,
  line: string,
  { type, tone }: HudLook,
  attributes?: UiElement["attributes"],
): UiBox =>
  row([image(iconUrl(icon), 16), text(line, type.label, tone.muted, { shrink: true })], {
    gap: 6,
    align: "center",
    element: { tag: "p", attributes },
  });

export const troopChange = (now: number, after: number, { type, tone }: HudLook): UiBox =>
  row(
    [
      text(formatExact(now), type.body, tone.ink),
      text("→", type.body, tone.muted),
      text(formatExact(after), type.body, tone.good),
    ],
    { gap: 4, wrap: true, element: { tag: "span", attributes: { "data-troop-change": "" } } },
  );

export const oathSocket = (
  socket: { icon: IconMeaning; name: string; effect: string } | "open" | "locked",
  size: number,
  look: HudLook,
  press?: () => void,
): UiBox => {
  const { type, tone } = look;
  const socketPlate = (inside: UiNode, element: UiElement, edge: UiTint): UiBox =>
    kitOf(look).plate(row([inside], { width: size, height: size, align: "center", justify: "center", element }), {
      face: "round",
      edge,
    });
  if (socket === "locked")
    return socketPlate(
      image(iconUrl("lock"), 15, { opacity: 0.6 }),
      { tag: "span", label: words.researchTree.oathLocked },
      "lineStrong",
    );
  if (socket === "open")
    return socketPlate(
      text("+", type.title, tone.gold),
      press
        ? { tag: "button", label: words.researchTree.oathEarn, press }
        : { tag: "span", label: words.armyInspect.openOathSlot },
      "gold",
    );
  return socketPlate(
    image(iconUrl(socket.icon), size - 6),
    { tag: "span", label: socket.name, tip: text(`${socket.name}: ${socket.effect}`, type.label, tone.ink) },
    "gold",
  );
};
