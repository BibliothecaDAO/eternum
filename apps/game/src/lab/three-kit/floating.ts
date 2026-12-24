import type { PartSamples } from "./gallery";

export const floatingSamples: PartSamples = ({ kit, iconUrl }) => [
  kit.floating("+240", "good"),
  kit.floating("-1,200", "bad"),
  kit.floating("-1,200", "bad", { strength: 0.4 }),
  kit.floating("+487", "gold", { of: "Labor" }),
  kit.floating("", "gold", { coin: { iconUrl, size: 22 } }),
  kit.floating("+3", "gold", { coin: { iconUrl, size: 22 } }),
];
