import { expect, it } from "vitest";

import type { StoreKind } from "../stores";
import { type StoreReading, storeLine } from "./status-strip";
import { keepWhileStoresReadTheSame } from "./stores-read-the-same";

const wheat = (reading: Partial<StoreReading>) =>
  ({
    wheat: { kind: "wheat", limit: 20_000, perHour: 3_600, tone: "calm", flyTarget: "wheat", ...reading },
  }) as Record<StoreKind, StoreReading>;

const short = ({ wheat }: Record<StoreKind, StoreReading>) => ({ wheat: { ...wheat, isShort: true } });
const exact = ({ wheat }: Record<StoreKind, StoreReading>) => ({ wheat: { ...wheat, isShort: false } });

it("keeps a filling stock's reading while its short count and its minutes to full stay the same", () => {
  const keep = keepWhileStoresReadTheSame();
  const first = keep(wheat({ amount: 10_012, fullIn: 9_988 }));
  expect(storeLine(first.wheat)).toBe(
    storeLine(wheat({ amount: 10_012, fullIn: 9_988 }).wheat).replace("10,012", "10K"),
  );
  expect(keep(wheat({ amount: 10_020, fullIn: 9_980 }))).toBe(first);
  expect(keep(wheat({ amount: 10_039, fullIn: 9_961 }))).toBe(first);
  const nextMinute = wheat({ amount: 10_041, fullIn: 9_959 });
  expect(keep(nextMinute)).toEqual(short(nextMinute));
  const moreShown = wheat({ amount: 10_060, fullIn: 9_940 });
  expect(keep(moreShown)).toEqual(short(moreShown));
});

it("reads a stock that does not fill to its last unit, and a new rate at once", () => {
  const keep = keepWhileStoresReadTheSame();
  const held = keep(wheat({ amount: 10_012, perHour: 0 }));
  expect(keep(wheat({ amount: 10_012, perHour: 0 }))).toBe(held);
  const spent = wheat({ amount: 10_011, perHour: 0 });
  expect(keep(spent)).toEqual(exact(spent));
  const faster = wheat({ amount: 10_011, perHour: 60 });
  expect(keep(faster)).toEqual(exact(faster));
});
