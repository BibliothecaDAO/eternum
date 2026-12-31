import { DESKTOP_RAIL } from "@/three/game-ui/frame-places";
export const DOCKED_CHAT = {
  launcher: { least: 300, most: 340 },
  match: DESKTOP_RAIL.width,
  height: 460,
  strip: 48,
  minimum: 260,
} as const;
