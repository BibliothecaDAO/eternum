import { useEffect, useState } from "react";

import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { FigureRoll } from "@/three/ui/figure-roll";
import type { CountdownParts } from "@/ui/design-system/kit/words";

const GONE = "gone";
const GOES_MS = 400;

const emptyInFront = ({ days, hours, minutes }: CountdownParts): number => {
  const firstFilled = [days, hours, minutes].findIndex((figure) => Number(figure) > 0);
  return firstFilled === -1 ? 3 : firstFilled;
};

export const useGoneUnits = (left: CountdownParts | null): number => {
  const [roll] = useState(() => new FigureRoll(wantsLessMotion));
  const [, redraw] = useState({});
  const gone = left && emptyInFront(left);
  useEffect(() => {
    return roll.follow(() => redraw({}));
  }, [roll]);
  useEffect(() => {
    if (gone !== null) roll.aim(GONE, gone, { lastsMs: GOES_MS });
  }, [roll, gone]);
  return roll.shown(GONE) ?? gone ?? 0;
};
