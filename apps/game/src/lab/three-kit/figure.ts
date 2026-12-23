import type { PartSamples } from "./gallery";

const LAYOUTS = ["stacked", "beside", "inline"] as const;
const SIZES = ["small", "regular", "large", "huge"] as const;
const press = () => {};

export const figureSamples: PartSamples = ({ kit, iconUrl }) => [
  ...SIZES.flatMap((size) =>
    LAYOUTS.map((layout) => kit.figure({ value: "1,250", caption: "+6/min", iconUrl, size, layout })),
  ),
  kit.figure({ value: "1,250", caption: "It burns", iconUrl, size: "large", burning: true }),
  kit.figure({ value: "3/7", caption: "In a well", tint: "gold", well: true }),
  kit.figure({ value: "450", caption: "It opens", captionTint: "good", iconUrl, press, expanded: false }),
  kit.figure({ value: "450", caption: "Opened", captionTint: "good", iconUrl, press, expanded: true }),
];
