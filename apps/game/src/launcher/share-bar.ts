import { bar } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";

export const FIRST_SCREEN_BAR = { width: 262, height: 10 } as const;

export const shareBar = (label: string, percent: number): UiBox =>
  bar({ label, value: percent, max: 100, tint: "gold", ...FIRST_SCREEN_BAR });
