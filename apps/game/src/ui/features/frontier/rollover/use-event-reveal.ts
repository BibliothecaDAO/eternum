import { useEffect, useState } from "react";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { FigureRoll } from "@/three/ui/figure-roll";

export const useEventReveal = (scene: string) => {
  const [roll] = useState(() => new FigureRoll(wantsLessMotion));
  useEffect(() => {
    if (!scene || roll.isStill()) return;
    const start = performance.now();
    for (let index = 0; index < 3; index++) roll.play(`opening-${index}`, start + index * 130, 580);
  }, [scene, roll]);
  return roll;
};
