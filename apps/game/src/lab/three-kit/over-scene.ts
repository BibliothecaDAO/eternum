import type { PartSamples } from "./gallery";

const LINE = "Over a scene";

export const shadeSamples: PartSamples = ({ kit, width }) => [
  kit.shade(width, 60, "top", 0.7),
  kit.shade(width, 60, "foot", 0.7),
];

export const placeTitleSamples: PartSamples = ({ kit }) => [kit.placeTitle(LINE, 360), kit.placeTitle(LINE, 1440)];

export const bigTitleSamples: PartSamples = ({ kit }) => [
  kit.bigTitle(LINE, { phone: true, tint: "gold" }),
  kit.bigTitle(LINE, { phone: true, tint: "lilac" }),
];
