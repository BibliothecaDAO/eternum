import { STAMINA_SEGMENT } from "@/tokens";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiTint } from "@/three/ui/ui-look";
import {
  image,
  row,
  text,
  type UiBox,
  type UiColor,
  type UiElement,
  type UiNode,
  type UiTextStyle,
} from "@/three/ui/ui-node";
import { formatExact, type RankedWords, tierNumeral } from "@bibliothecadao/types";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { type Rank, words } from "@/ui/design-system/kit/words";

const BAR_HEIGHT = 4;
const OATH_SOCKET = 32;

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

export const rankGem = (look: HudLook, tier: Exclude<Rank, 0>, size: 20 | 24 = 24): UiBox =>
  kitOf(look).mark({
    size,
    shape: "gem",
    sign: tierNumeral(tier),
    label: tierNumeral(tier),
    tint: look.rarity[tier],
  });

export const rankedLine = (look: HudLook, line: RankedWords | string, style: UiTextStyle, color: UiColor): UiNode =>
  typeof line === "string"
    ? text(line, style, color)
    : row(
        line.map((part) =>
          typeof part === "string" ? text(part, style, color) : rankGem(look, part.rank as Exclude<Rank, 0>),
        ),
        { gap: 4, align: "center" },
      );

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

export const amountChange = (
  { now, after, tint, attributes }: { now: number; after: number; tint: UiColor; attributes: UiElement["attributes"] },
  { type, tone }: HudLook,
): UiBox =>
  row(
    [
      text(formatExact(now), type.body, tone.ink),
      text("→", type.body, tone.muted),
      text(formatExact(after), type.body, tint),
    ],
    { gap: 4, wrap: true, element: { tag: "span", attributes } },
  );

export const troopChange = (now: number, after: number, look: HudLook): UiBox =>
  amountChange({ now, after, tint: look.tone.good, attributes: { "data-troop-change": "" } }, look);

export const oathSocket = (
  socket: { icon: IconMeaning; name: string; effect: string } | "open" | "locked",
  look: HudLook,
  press?: () => void,
): UiBox => {
  const { mark } = kitOf(look);
  if (socket === "locked")
    return told(
      mark({ iconUrl: iconUrl("lock"), label: words.researchTree.oathLocked, size: OATH_SOCKET, state: "locked" }),
      "data-locked",
    );
  if (socket === "open")
    return told(
      mark({
        sign: "+",
        label: press ? words.researchTree.oathEarn : words.armyInspect.openOathSlot,
        size: OATH_SOCKET,
        state: "open",
        tint: "gold",
        press,
      }),
      "data-open",
    );
  return told(
    mark({
      iconUrl: iconUrl(socket.icon),
      label: socket.name,
      tip: `${socket.name}: ${socket.effect}`,
      size: OATH_SOCKET,
      tint: "gold",
    }),
    "data-filled",
  );
};

const told = (box: UiBox, attribute: string): UiBox => ({
  ...box,
  element: box.element && { ...box.element, attributes: { ...box.element.attributes, [attribute]: "" } },
});
