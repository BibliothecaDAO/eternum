import type { MarkOptions } from "@/three/ui/parts/mark";
import type { HudLook } from "@/three/ui/hud-look";
import { iconUrl } from "@/ui/design-system/icon-meaning";

import type { BoonToday } from "../day/boon-face";

export const boonMark = ({ effect, icon, line }: BoonToday, { tone }: HudLook): MarkOptions => ({
  iconUrl: iconUrl(icon),
  label: line,
  tint: effect === "boon" ? tone.good : tone.bane,
  shape: "tile",
  size: 36,
});
