import { useState } from "react";

import type { TroopRange } from "./deploy-plan";

export const useTroopCount = (range: TroopRange) => {
  const [chosen, choose] = useState<number | null>(null);
  return {
    count: chosen === null ? range.max : Math.min(chosen, range.wheatMax),
    choose,
    backToMax: () => choose(null),
  };
};
