import { type ActionHighlightDescriptor, ActionType } from "@bibliothecadao/eternum";
import type { HexPosition } from "@bibliothecadao/types";
import type { MapLesson } from "@/hooks/store/use-map-lesson-store";
import type { ScreenArea } from "@/three/utils/labels/hud-clearance";

export const lessonHighlights = (
  descriptors: ActionHighlightDescriptor[],
  lesson: MapLesson | null,
  isNearHome: (hex: HexPosition) => boolean,
): ActionHighlightDescriptor[] => {
  if (lesson?.kind !== "explore") return descriptors;
  const nearHome = descriptors.filter(({ actionType, hex }) => actionType === ActionType.Explore && isNearHome(hex));
  return nearHome.length > 0 ? nearHome : descriptors;
};

export const needsReframing = (lit: { x: number; y: number }[], open: ScreenArea): boolean =>
  lit.length > 0 && !lit.some(({ x, y }) => x >= open.left && x <= open.right && y >= open.top && y <= open.bottom);
