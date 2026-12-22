import { row, text } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const FACES = ["panel", "bare", "quiet", "button", "strip", "well", "gold"] as const;
const press = () => {};

export const plateSamples: PartSamples = ({ kit, look }) => {
  const words = (word: string, pressed = false) =>
    row([text(word, look.type.body, look.tone.ink)], {
      height: 40,
      pad: [0, 12, 0, 12],
      align: "center",
      element: pressed ? { tag: "button", press } : undefined,
    });
  const disc = row([text("3", look.type.strong, look.tone.ink)], {
    width: 40,
    height: 40,
    align: "center",
    justify: "center",
  });
  return [
    ...FACES.map((face) => kit.plate(words(face), { face })),
    ...FACES.map((face) => kit.plate(words("Pressed", true), { face })),
    kit.plate(words("Chosen", true), { face: "bare", chosen: true }),
    kit.plate(words("Chosen", true), { face: "well", chosen: true, edge: "gold", edgeWidth: 2 }),
    kit.plate(words("Off", true), { off: true }),
    kit.plate(words("Tight"), { corner: "control" }),
    kit.plate({ ...words("A tall panel"), height: 96 }),
    kit.plate(disc, { face: "round" }),
    kit.plate(disc, { face: "add" }),
    ...Object.values(look.rarity).map((edge) => kit.plate(disc, { face: "round", edge })),
    ...Object.values(look.aspect).map((edge) => kit.plate(disc, { face: "round", edge })),
  ];
};
