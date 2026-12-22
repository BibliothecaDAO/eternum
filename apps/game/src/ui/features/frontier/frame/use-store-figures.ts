import { useLandingHolds } from "@/ui/motion/landing-hold";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { formatShort } from "@bibliothecadao/types";
import { useEffect } from "react";

import { type StoreReading, storeLine, storeRateText } from "../hud/status-strip";
import { FRONTIER_STORES } from "../stores";
import type { BaneCut } from "./bane-cut";
import type { Landing } from "./landings";
import type { StoreFigure } from "./store-figures";

export const useRolledStores = (stores: readonly StoreReading[], roll: FigureRoll): void => {
  const holds = useLandingHolds();
  useEffect(() => {
    for (const { flyTarget, amount } of stores) {
      if (amount === undefined) roll.forget(flyTarget);
      else if (!holds[flyTarget]) roll.aim(flyTarget, amount);
    }
  }, [stores, holds, roll]);
};

export interface StoreMarks {
  cut: BaneCut | undefined;
  landingOn: (target: string) => Landing | undefined;
}

export const storeFigure = (store: StoreReading, roll: FigureRoll, { cut, landingOn }: StoreMarks): StoreFigure => ({
  kind: store.kind,
  icon: FRONTIER_STORES[store.kind].icon,
  value: formatShort(store.amount === undefined ? undefined : Math.round(roll.shown(store.flyTarget) ?? store.amount)),
  line: storeLine(store),
  tone: store.tone,
  flyTarget: store.flyTarget,
  rate: storeRateText(store) ?? undefined,
  cut: store.castleOnly ? undefined : cut,
  landing: landingOn(store.flyTarget),
});
