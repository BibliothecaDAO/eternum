import { useLayoutEffect } from "react";

import { type FramePart, type FramePlaceName, framePlaces } from "@/three/game-ui/frame-places";

export const useFramePart = (place: FramePlaceName, part: FramePart | null): void => {
  useLayoutEffect(() => (part ? framePlaces.stand(place, part) : undefined));
};
