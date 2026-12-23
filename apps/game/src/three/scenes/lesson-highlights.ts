import { type ActionHighlightDescriptor, ActionType } from "@bibliothecadao/eternum";
import type { HexPosition } from "@bibliothecadao/types";
import type { MapLesson } from "@/hooks/store/use-map-lesson-store";

export const lessonHighlights = (
  descriptors: ActionHighlightDescriptor[],
  lesson: MapLesson | null,
  isNearHome: (hex: HexPosition) => boolean,
): ActionHighlightDescriptor[] => {
  if (lesson?.kind !== "explore") return descriptors;
  const nearHome = descriptors.filter(({ actionType, hex }) => actionType === ActionType.Explore && isNearHome(hex));
  return nearHome.length > 0 ? nearHome : descriptors;
};
