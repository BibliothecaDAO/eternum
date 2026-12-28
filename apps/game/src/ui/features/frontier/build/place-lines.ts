import type { HudLook } from "@/three/ui/hud-look";
import { text, type UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import type { PlaceTastes } from "./place-gain";

export const tastesLines = ({ likes, dislikes }: PlaceTastes, { type, tone }: HudLook): UiNode[] => {
  const line = (said: string, tint: typeof tone.good, taste: string) =>
    text(said, type.label, tint, { shrink: true, element: { tag: "span", attributes: { "data-place-taste": taste } } });
  return [
    ...(likes.length > 0 ? [line(words.places.likes(likes), tone.good, "likes")] : []),
    ...(dislikes.length > 0 ? [line(words.places.dislikes(dislikes), tone.bad, "dislikes")] : []),
  ];
};
