import type { HudLook } from "@/three/ui/hud-look";
import type { MarkOptions } from "@/three/ui/parts/mark";
import { kitOf } from "@/three/ui/ui-kit";
import { image, row, type UiBox, type UiColor, type UiElement, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import type { Tone } from "@/ui/design-system/kit/tone";

type DialTone = Tone | "good";

export const art = (name: IconMeaning, size: number, opacity = 1): UiNode => image(iconUrl(name), size, { opacity });

export const caps = (value: string): string => value.toLocaleUpperCase();

export const part = (element: UiElement): UiElement => ({
  ...element,
  attributes: { "data-hud-part": "", ...element.attributes },
});

export const toneColor = ({ tone }: HudLook, name: DialTone): UiColor =>
  ({ calm: tone.gold, amber: tone.warn, ember: tone.bad, good: tone.good })[name];

export const storeColor = ({ tone }: HudLook, name: Tone): UiColor =>
  ({ calm: tone.ink, amber: tone.warn, ember: tone.bad })[name];

export const shownMark = (look: HudLook, options: MarkOptions): UiBox => ({
  ...kitOf(look).mark(options),
  element: undefined,
  silent: true,
});

export const closeButton = (look: HudLook, close: () => void, label: string): UiBox => {
  const size = look.control - 8;
  return kitOf(look).plate(
    {
      ...row([art("close", 18)]),
      width: size,
      height: size,
      align: "center",
      justify: "center",
      element: { tag: "button", label, press: close },
    },
    { face: "plain" },
  );
};
