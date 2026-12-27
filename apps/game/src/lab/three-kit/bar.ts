import type { PartSamples } from "./gallery";

const WIDTH = 160;
const TINTS = ["good", "warn", "bad", "gold", "accent"] as const;

export const barSamples: PartSamples = ({ kit, width }) => [
  ...[null, 0, 48, 120].map((value) => kit.bar({ value, max: 120, width: WIDTH })),
  ...TINTS.map((tint) => kit.bar({ value: 48, max: 120, width: WIDTH, tint })),
  kit.bar({ value: 96, max: 120, width: WIDTH, segment: 30 }),
  kit.bar({ value: 40, max: 130, width: WIDTH, segment: 30 }),
  kit.bar({ value: 40, max: 130, width: WIDTH, segment: 30, gain: 60 }),
  kit.bar({ label: "A taller bar", value: 96, max: 120, width: WIDTH, height: 8 }),
  kit.bar({ label: "A framed bar", value: 40, max: 100, framed: { width: Math.min(width, 342) } }),
];
