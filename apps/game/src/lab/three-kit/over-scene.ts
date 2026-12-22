import { column } from "@/three/ui/ui-node";

import type { PartSamples } from "./gallery";

const LINE = "Over a scene";
const press = () => {};

export const bigButtonSamples: PartSamples = ({ kit, phone }) => [
  kit.bigButton({ word: "Begin", press }, { phone }),
  kit.bigButton({ word: "Begin", note: "What it opens", press }, { phone }),
  kit.bigButton({ word: "Begin", press: null }, { phone }),
];

export const shadeSamples: PartSamples = ({ kit, width }) => [
  column([kit.shade(width, 60, "top", 0.7)], { width, height: 60, scroll: {} }),
  column([kit.shade(width, 60, "foot", 0.7)], { width, height: 60, scroll: {} }),
];

export const bigTitleSamples: PartSamples = ({ kit }) => [
  kit.bigTitle(LINE, { phone: true, tint: "gold" }),
  kit.bigTitle(LINE, { phone: true, tint: "lilac" }),
  ...[360, 1440].map((barWidth) => kit.bigTitle(LINE, { barWidth })),
];
