import type { MarkOptions } from "@/three/ui/parts/mark";
import type { HudLook } from "@/three/ui/hud-look";
import { iconUrl } from "@/ui/design-system/icon-meaning";

import type { BoonToday } from "../day/boon-face";

export const boonMarks = (boons: readonly BoonToday[], { tone }: HudLook): MarkOptions[] =>
  boons.map(({ effect, icon, line }) => ({
    iconUrl: iconUrl(icon),
    label: line,
    tint: effect === "boon" ? tone.good : tone.bane,
    shape: "hexagon",
    size: 36,
  }));
