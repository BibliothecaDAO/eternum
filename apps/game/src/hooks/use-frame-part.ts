import { useLayoutEffect, useMemo } from "react";

import { type FramePart, type FramePlaceName, framePlaces } from "@/three/game-ui/frame-places";

import { useLatest } from "./use-latest";

export const useFramePart = (place: FramePlaceName, part: FramePart | null): void => {
  const latest = useLatest(part);
  const present = !!part;
  const standing = useMemo<FramePart>(
    () => ({
      get size() {
        return latest.current?.size;
      },
      get tracker() {
        return latest.current?.tracker;
      },
      build: (space) => latest.current!.build(space),
    }),
    [latest],
  );

  useLayoutEffect(() => {
    if (part && framePlaces.partIn(place) === standing) framePlaces.update(place);
  }, [part, place, standing]);

  useLayoutEffect(() => {
    if (present) return framePlaces.stand(place, standing);
  }, [place, present, standing]);
};
