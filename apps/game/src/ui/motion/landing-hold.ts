import { useRef } from "react";
import { create } from "zustand";

/**
 * Counters a sprite is flying to. A held counter keeps the number it showed until the sprite lands, so its roll starts
 * on the landing, never before it. A counter is named by its `data-fly-target`.
 */
interface LandingHold {
  flights: number;
  landed: number;
}

const FREE: LandingHold = { flights: 0, landed: 0 };

const useHolds = create<Record<string, LandingHold>>(() => ({}));

const afterLanding = ({ flights, landed }: LandingHold, amount: number): LandingHold =>
  flights > 1 ? { flights: flights - 1, landed: landed + amount } : FREE;

/** Holds a counter until the returned release runs; releasing twice is harmless. */
export const holdUntilLanding = (target: string, amount: number): (() => void) => {
  useHolds.setState((holds) => {
    const { flights, landed } = holds[target] ?? FREE;
    return { [target]: { flights: flights + 1, landed } };
  });
  let released = false;
  return () => {
    if (released) return;
    released = true;
    useHolds.setState((holds) => ({ [target]: afterLanding(holds[target] ?? FREE, amount) }));
  };
};

export const useLandingHolds = (): Readonly<Record<string, LandingHold>> => useHolds();

export const landedValue = (hold: LandingHold | undefined, before: number, live: number): number =>
  hold && hold.flights > 0 ? Math.min(Math.max(before, live), before + hold.landed) : live;

export const useLandedValue = (target: string, value: number | undefined): number | undefined => {
  const hold = useHolds((holds) => holds[target]);
  const before = useRef(value);
  if (!hold?.flights) before.current = value;
  return value === undefined || before.current === undefined ? value : landedValue(hold, before.current, value);
};
