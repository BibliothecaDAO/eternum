import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { fainter, row, text, type UiBox } from "../ui-node";

const EDGE = 6;

export const floatingOf =
  (look: UiLook) =>
  (words: string, tint: UiTint, strength: number): UiBox => {
    const edge = { color: fainter(look.tone.ground, strength), radius: EDGE };
    const letters = { ...look.type.figure, glow: [edge, edge] };
    return row([text(words, letters, fainter(tintOf(look, tint), strength))]);
  };
