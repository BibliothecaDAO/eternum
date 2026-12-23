import type { PartSamples } from "./gallery";

const press = () => {};

export const chipSamples: PartSamples = ({ kit, iconUrl }) => [
  kit.chip("450", { iconUrl }),
  kit.chip("Full", { tint: "bad" }),
  kit.chip("Day 12", { pill: true, iconUrl, bar: { value: 0.6, max: 1, tint: "gold" } }),
  kit.chip("Edged", {
    pill: true,
    press,
    edge: "good",
    start: kit.mark({ size: 24, iconUrl, label: "A mark" }),
    end: kit.badge({ word: "2/3" }),
  }),
  kit.chip("It opens", { pill: true, press }),
  kit.chip("Opened", { pill: true, press, expanded: true }),
  kit.chip("Chosen", { pill: true, press, chosen: true }),
  kit.chip("In a strip", { pill: true, joined: true, press }),
  kit.chip("Off", { pill: true, iconUrl, press, disabled: true }),
];
