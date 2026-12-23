import { MIST_TINTS } from "@/three/ui/ui-mist-look";

import type { PartSamples } from "./gallery";

export const showcaseSamples: PartSamples = ({ kit, iconUrl }) =>
  MIST_TINTS.map((tint) => kit.showcase({ iconUrl, size: 72, tint }));
