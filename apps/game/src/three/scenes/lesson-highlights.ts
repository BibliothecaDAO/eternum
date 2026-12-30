import { type ActionHighlightDescriptor, ActionType } from "@bibliothecadao/eternum";
import type { HexPosition } from "@bibliothecadao/types";
import type { MapLesson } from "./worldmap-lesson-request";
import type { ScreenArea } from "@/three/utils/labels/hud-clearance";

export type OrderHighlight = ActionHighlightDescriptor & { suggested?: true };

export const lessonHighlights = (
  descriptors: ActionHighlightDescriptor[],
  lesson: MapLesson | null,
  isNearHome: (hex: HexPosition) => boolean,
): OrderHighlight[] => {
  if (lesson?.kind !== "explore") return descriptors;
  return descriptors.map((order) => {
    if (order.actionType === ActionType.Explore && isNearHome(order.hex)) return { ...order, suggested: true };
    return order;
  });
};

export const needsReframing = (lit: { x: number; y: number }[], open: ScreenArea): boolean =>
  lit.length > 0 && !lit.some(({ x, y }) => x >= open.left && x <= open.right && y >= open.top && y <= open.bottom);
