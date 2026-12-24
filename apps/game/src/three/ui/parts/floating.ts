import { tintOf, titled, type UiLook, type UiTint } from "../ui-look";
import { column, fainter, image, stack, text, type UiBox, type UiText, type UiTextStyle } from "../ui-node";

const EDGE = 6;
const COIN_LIGHT = { strength: 0.5, radius: 3 };

export const floatingOf = (look: UiLook) => {
  const edged = (words: string, style: UiTextStyle, tint: UiTint, strength: number): UiText => {
    const edge = { color: fainter(look.tone.ground, strength), radius: EDGE };
    return text(words, { ...style, glow: [edge, edge] }, fainter(tintOf(look, tint), strength));
  };

  return (words: string, tint: UiTint, { of, strength = 1 }: { of?: string; strength?: number } = {}): UiBox => {
    const { strong, figure } = look.type;
    const letters =
      of === undefined
        ? [edged(words, strong, tint, strength)]
        : [edged(words, titled(figure), tint, strength), edged(of, strong, tint, strength)];
    return column(letters, { align: "center", element: { tag: "div", attributes: { role: "note" } } });
  };
};

export const coinOf =
  ({ tone }: UiLook) =>
  (iconUrl: string, size: number): UiBox =>
    stack([image(iconUrl, size)], {
      width: size,
      height: size,
      paint: { radius: size / 2, glow: { color: fainter(tone.gold, COIN_LIGHT.strength), radius: COIN_LIGHT.radius } },
    });
