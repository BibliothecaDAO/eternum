import clsx from "clsx";

import { isSeasonEnding, useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";

export const LabelLayer = () => (
  <div
    id="labelrenderer"
    className={clsx(
      "absolute top-0 pointer-events-none z-10 transition-opacity",
      useSeasonEndingStore((ending) => isSeasonEnding(ending.phase))
        ? "opacity-0 duration-150"
        : "delay-300 duration-300",
    )}
  />
);
