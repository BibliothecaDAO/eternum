import { tintOf, titled, type UiLook, type UiTint } from "../ui-look";
import { column, fainter, image, row, stack, text, type UiBox, type UiText, type UiTextStyle } from "../ui-node";

const EDGE = 6;
const COIN_LIGHT = { strength: 0.5, radius: 3 };
const COIN_GAP = 4;

interface Coin {
  iconUrl: string;
  size: number;
}

interface FloatingOptions {
  of?: string;
  strength?: number;
  coin?: Coin;
}

export const floatingOf = (look: UiLook) => {
  const edged = (words: string, style: UiTextStyle, tint: UiTint, strength: number): UiText => {
    const edge = { color: fainter(look.tone.ground, strength), radius: EDGE };
    return text(words, { ...style, glow: [edge, edge] }, fainter(tintOf(look, tint), strength));
  };

  const coined = ({ iconUrl, size }: Coin): UiBox =>
    stack([image(iconUrl, size)], {
      width: size,
      height: size,
      paint: {
        radius: size / 2,
        glow: { color: fainter(look.tone.gold, COIN_LIGHT.strength), radius: COIN_LIGHT.radius },
      },
    });

  const said = (words: string, tint: UiTint, { of, strength = 1 }: FloatingOptions): UiBox => {
    const { strong, figure } = look.type;
    const letters =
      of === undefined
        ? [edged(words, strong, tint, strength)]
        : [edged(words, titled(figure), tint, strength), edged(of, strong, tint, strength)];
    return column(letters, { align: "center", element: { tag: "div", attributes: { role: "note" } } });
  };

  return (words: string, tint: UiTint, options: FloatingOptions = {}): UiBox => {
    const { coin } = options;
    if (!coin) return said(words, tint, options);
    return row([coined(coin), words !== "" && said(words, tint, options)], { gap: COIN_GAP, align: "center" });
  };
};
