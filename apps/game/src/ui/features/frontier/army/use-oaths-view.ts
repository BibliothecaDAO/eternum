import { useState } from "react";

import type { ArmyOathsView } from "./army-oaths-screen";
import { heroText } from "./oath-details";
import { useHeldOaths } from "./use-held-oaths";

export const useOathsView = (explorerId: number): ArmyOathsView | null => {
  const held = useHeldOaths(explorerId);
  const [hint, setHint] = useState(false);
  if (!held) return null;
  return {
    held: held.oaths.map(({ icon, name, effect, badge }) => ({
      icon,
      name,
      effect,
      figure: heroText(badge.hero),
      unit: badge.unit,
    })),
    slots: held.slots,
    most: held.most,
    hint,
    toggleHint: () => setHint((shown) => !shown),
  };
};
