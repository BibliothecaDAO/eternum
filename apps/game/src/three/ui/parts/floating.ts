import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { fainter, row, stack, text, type UiBox } from "../ui-node";

type FloatingPlace = { strength: number; over?: undefined } | { over: UiBox; share: number; still: boolean };

const EDGE = 6;
const ABOVE = 20;
const RISE = 14;
const APPEARS_BY = 0.1;
const FADES_FOR = 0.3;

const strengthAt = (share: number): number => Math.min(1, share / APPEARS_BY, (1 - share) / FADES_FOR);

export const floatingOf = (look: UiLook) => {
  const alone = (words: string, tint: UiTint, strength: number): UiBox => {
    const edge = { color: fainter(look.tone.ground, strength), radius: EDGE };
    const letters = { ...look.type.figure, glow: [edge, edge] };
    return row([text(words, letters, fainter(tintOf(look, tint), strength))]);
  };

  const climbing = (words: string, tint: UiTint, figure: UiBox, share: number, still: boolean): UiBox =>
    stack(
      [
        figure,
        text(words, look.type.strong, fainter(tintOf(look, tint), strengthAt(share)), {
          offset: [0, -ABOVE - (still ? 0 : RISE * share)],
          element: { tag: "span", attributes: { "aria-live": "polite" } },
        }),
      ],
      { key: figure.key, width: figure.width, height: figure.height, grow: figure.grow, justify: "end" },
    );

  return (words: string, tint: UiTint, place: FloatingPlace): UiBox =>
    place.over ? climbing(words, tint, place.over, place.share, place.still) : alone(words, tint, place.strength);
};
