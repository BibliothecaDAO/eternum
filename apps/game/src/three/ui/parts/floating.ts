import { tintOf, titled, type UiLook, type UiTint } from "../ui-look";
import { column, fainter, row, text, type UiBox, type UiText, type UiTextStyle } from "../ui-node";

const EDGE = 6;

export const floatingOf = (look: UiLook) => {
  const edged = (words: string, style: UiTextStyle, tint: UiTint, strength: number): UiText => {
    const edge = { color: fainter(look.tone.ground, strength), radius: EDGE };
    return text(words, { ...style, glow: [edge, edge] }, fainter(tintOf(look, tint), strength));
  };

  return (words: string, tint: UiTint, { of, strength = 1 }: { of?: string; strength?: number } = {}): UiBox =>
    of === undefined
      ? row([edged(words, look.type.strong, tint, strength)])
      : column([edged(words, titled(look.type.figure), tint, strength), edged(of, look.type.strong, tint, strength)], {
          align: "center",
        });
};
