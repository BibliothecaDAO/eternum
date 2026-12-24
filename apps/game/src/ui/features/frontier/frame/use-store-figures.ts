import { useLandingHolds } from "@/ui/motion/landing-hold";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { formatShort } from "@bibliothecadao/types";
import { useEffect, useRef } from "react";

import { type StoreReading, storeLine, storeRateText, storeText } from "../hud/status-strip";
import { FRONTIER_STORES } from "../stores";
import type { BaneCut } from "./bane-cut";
import type { StoreFigure } from "./store-figures";

const JOLT_MS = 450;
const joltOf = (flyTarget: string): string => `${flyTarget}:landed`;

export const useRolledStores = (stores: readonly StoreReading[], roll: FigureRoll): void => {
  const holds = useLandingHolds();
  const wasHeld = useRef(holds);
  useEffect(() => {
    const before = wasHeld.current;
    wasHeld.current = holds;
    for (const { flyTarget, amount } of stores) {
      if (before[flyTarget] && !holds[flyTarget]) roll.play(joltOf(flyTarget), performance.now(), JOLT_MS);
      if (amount === undefined) roll.forget(flyTarget);
      else if (!holds[flyTarget]) roll.aim(flyTarget, amount, { reads: storeText });
    }
  }, [stores, holds, roll]);
};

export const storeFigure = (store: StoreReading, roll: FigureRoll, cut: BaneCut | undefined): StoreFigure => ({
  kind: store.kind,
  icon: FRONTIER_STORES[store.kind].icon,
  value: store.amount === undefined ? formatShort(undefined) : storeText(roll.shown(store.flyTarget) ?? store.amount),
  line: storeLine(store),
  tone: store.tone,
  flyTarget: store.flyTarget,
  jolt: roll.shown(joltOf(store.flyTarget)),
  rate: storeRateText(store) ?? undefined,
  cut: store.castleOnly ? undefined : cut,
});
