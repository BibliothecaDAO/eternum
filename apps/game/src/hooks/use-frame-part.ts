import { useLayoutEffect, useRef } from "react";

import { type FramePart, type FramePlaceName, framePlaces } from "@/three/game-ui/frame-places";

export const useFramePart = (place: FramePlaceName, part: FramePart | null): void => {
  const leave = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    const previous = leave.current;
    leave.current = part ? framePlaces.stand(place, part) : undefined;
    previous?.();
  }, [place, part]);
  useLayoutEffect(() => {
    return () => {
      leave.current?.();
      leave.current = undefined;
    };
  }, []);
};
