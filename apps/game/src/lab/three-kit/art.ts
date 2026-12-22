import { column, row } from "@/three/ui/ui-node";

import type { PartSamples } from "./gallery";

export const artSamples: PartSamples = ({ kit, look, pictureUrl, width }) => [
  column([kit.art(pictureUrl, { width: Math.min(width, 400), height: 160 })], { paint: look.surface.card.rest }),
  row([
    column([kit.art(pictureUrl, { width: 160, height: 160, focus: [0.5, 0] })], {
      paint: { fill: look.tone.raised, radius: look.radius.panel },
    }),
  ]),
];
