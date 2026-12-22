import { rule, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";

export const wordRule = (word: string): UiBox =>
  row([{ ...rule(), grow: 1 }, text(word, TYPE.label, TONE.muted), { ...rule(), grow: 1 }], {
    gap: 10,
    align: "center",
  });
