import type { PartSamples } from "./gallery";

export const floatingSamples: PartSamples = ({ kit }) => [
  kit.floating("+240", "good", 1),
  kit.floating("-1,200", "bad", 1),
  kit.floating("-1,200", "bad", 0.4),
];
