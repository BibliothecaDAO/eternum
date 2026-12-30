import { sameValue } from "@/hooks/use-kept";

import { nearFullShare } from "../realm-stores";
import type { StoreKind } from "../stores";
import { toShownMinute } from "./shown-minute";
import { type StoreReading, storeText } from "./status-strip";

type StoreReadings = Record<StoreKind, StoreReading>;

export const keepWhileStoresReadTheSame = (): ((next: StoreReadings) => StoreReadings) => {
  let kept: StoreReadings | null = null;
  return (exact) => {
    const next = Object.fromEntries(
      Object.entries(exact).map(([kind, reading]) => [kind, { ...reading, isShort: isFilling(reading) }]),
    ) as StoreReadings;
    if (!kept || !sameValue(whatTheyRead(kept), whatTheyRead(next))) kept = next;
    return kept;
  };
};

const isFilling = ({ fullIn }: StoreReading): boolean => fullIn !== undefined && fullIn > 0;

const whatTheyRead = (readings: StoreReadings) => Object.values(readings).map(whatItReads);

const whatItReads = ({ amount, filled, fullIn, ...rest }: StoreReading) => ({
  ...rest,
  amount: rest.isShort && amount !== undefined ? storeText(amount) : amount,
  share: rest.tone === "amber" ? nearFullShare(filled, rest.limit) : undefined,
  fullIn: toShownMinute(fullIn),
});
