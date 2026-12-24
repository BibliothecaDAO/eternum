import type { PartSamples } from "./gallery";

export const floatingSamples: PartSamples = ({ kit }) => [
  kit.floating("+240", "good"),
  kit.floating("-1,200", "bad"),
  kit.floating("-1,200", "bad", { strength: 0.4 }),
  kit.floating("+487", "gold", { of: "Labor" }),
];
