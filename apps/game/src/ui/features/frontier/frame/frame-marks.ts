import type { HudLook } from "@/three/ui/hud-look";
import type { MarkOptions } from "@/three/ui/parts/mark";
import { kitOf } from "@/three/ui/ui-kit";
import { image, type UiBox, type UiColor, type UiElement, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import type { Tone } from "@/ui/design-system/kit/tone";

type DialTone = Tone | "good";

export const art = (name: IconMeaning, size: number, opacity = 1): UiNode => image(iconUrl(name), size, { opacity });

export const HUD_PART = { "data-hud-part": "" };

export const part = (element: UiElement): UiElement => ({
  ...element,
  attributes: { ...HUD_PART, ...element.attributes },
});

export const withAttributes = (box: UiBox, attributes: UiElement["attributes"]): UiBox => ({
  ...box,
  element: box.element && { ...box.element, attributes: { ...box.element.attributes, ...attributes } },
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

export const INFO_MARK = {
  sign: "i",
  size: 20,
  state: "open",
  tint: "muted",
  rim: "lineStrong",
  opensTip: true,
} as const satisfies Partial<MarkOptions>;

export const closeButton = (look: HudLook, close: () => void, label: string): UiBox =>
  kitOf(look).iconButton(label, iconUrl("close"), close, { size: "small" });
