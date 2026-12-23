import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { expect, it, vi } from "vitest";

import { wire, wireKey } from "@/testing/frontier/facts";

import { readGloryTier, watchGloryTiers } from "./glory-tier";

const RIVAL = 0x222n;

const wins = (store: NativeFactStore, glory: bigint) =>
  store.applyFacts([
    {
      model: "AccountGlory",
      key: wireKey("AccountGlory", String(RIVAL)),
      value: wire({ account: RIVAL, won: glory * RESOURCE_PRECISION_BIGINT }),
    },
  ]);

it("gives a rival their new tier as soon as their Glory passes it, and wakes the map only then", () => {
  const store = new NativeFactStore();
  const redraw = vi.fn();
  expect(readGloryTier(store, RIVAL)).toBeUndefined();

  const stop = watchGloryTiers(store, redraw);
  wins(store, 1_000n);
  expect(readGloryTier(store, RIVAL)).toBe("bronze");
  expect(redraw).toHaveBeenCalledTimes(1);

  wins(store, 4_999n);
  expect(redraw).toHaveBeenCalledTimes(1);

  wins(store, 5_000n);
  expect(readGloryTier(store, RIVAL)).toBe("silver");
  expect(redraw).toHaveBeenCalledTimes(2);

  stop();
  wins(store, 20_000n);
  expect(redraw).toHaveBeenCalledTimes(2);
});

it("gives a tier to its winner alone, never to nobody", () => {
  const store = new NativeFactStore();
  wins(store, 150_000n);
  expect([RIVAL, 0x333n, 0n, undefined].map((account) => readGloryTier(store, account))).toEqual([
    "legend",
    undefined,
    undefined,
    undefined,
  ]);
});
