import type { PartSamples } from "./gallery";

export const floatingSamples: PartSamples = ({ kit, iconUrl }) => [
  kit.floating("+240", "good", { strength: 1 }),
  kit.floating("-1,200", "bad", { strength: 1 }),
  kit.floating("-1,200", "bad", { strength: 0.4 }),
  ...[0.05, 0.5, 0.9].map((share) =>
    kit.floating("+240", "ink", { over: kit.chip("690", { iconUrl }), share, still: false }),
  ),
];
