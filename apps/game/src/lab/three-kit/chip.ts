import type { PartSamples } from "./gallery";

const press = () => {};

export const chipSamples: PartSamples = ({ kit, iconUrl }) => [
  kit.chip("450", { iconUrl }),
  kit.chip("Full", { tint: "bad" }),
  kit.chip("Day 12", { pill: true, iconUrl, bar: { value: 0.6, max: 1, tint: "gold" } }),
  kit.chip("It opens", { pill: true, press }),
  kit.chip("Opened", { pill: true, press, expanded: true }),
];
