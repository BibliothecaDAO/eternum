import { row, text } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const FACES = ["panel", "plain", "well", "gold"] as const;
const press = () => {};

export const plateSamples: PartSamples = ({ kit, look }) => {
  const words = (word: string, pressed = false, ink = look.tone.ink) =>
    row([text(word, look.type.body, ink)], {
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
  const inkOn = (face: (typeof FACES)[number]) => (face === "gold" ? look.button.faces.primary.ink : look.tone.ink);
  return [
    ...FACES.map((face) => kit.plate(words(face, false, inkOn(face)), { face })),
    ...FACES.map((face) => kit.plate(words("Pressed", true, inkOn(face)), { face })),
    kit.plate(words("Chosen", true), { face: "plain", chosen: true }),
    kit.plate(words("Chosen", true), { face: "well", chosen: true, edge: "gold", edgeWidth: 2 }),
    kit.plate(words("Tight"), { corner: "control" }),
    kit.plate(disc, { face: "well", corner: "round" }),
    ...Object.values(look.rarity).map((edge) => kit.plate(disc, { face: "well", corner: "round", edge })),
    ...Object.values(look.aspect).map((edge) => kit.plate(disc, { face: "well", corner: "round", edge })),
  ];
};
