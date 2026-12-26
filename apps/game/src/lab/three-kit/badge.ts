import type { PartSamples } from "./gallery";

const FACES = ["filled", "outlined"] as const;
const SIZES = ["regular", "large"] as const;

export const badgeSamples: PartSamples = ({ kit, iconUrl }) => [
  kit.badge({ label: "Dot" }),
  ...FACES.flatMap((face) => SIZES.map((size) => kit.badge({ face, size, word: "3" }))),
  kit.badge({ word: "12", tint: "good" }),
  kit.badge({ word: "128", tint: "good" }),
  kit.badge({ iconUrl, tint: "good" }),
  ...SIZES.map((size) => kit.badge({ iconUrl, face: "outlined", size })),
  kit.badge({ iconUrl, word: "12/20", tint: "bad" }),
];
