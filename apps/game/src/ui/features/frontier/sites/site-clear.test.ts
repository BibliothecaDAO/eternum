import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { plays, flights, toasts } = vi.hoisted(() => ({
  plays: [] as string[],
  flights: [] as Array<{ count: number; announce?: number; leaves?: Promise<void> }>,
  toasts: [] as string[],
}));
vi.mock("@/audio/core/AudioManager", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/audio/core/AudioManager")>()),
  AudioManager: {
    getInstance: () => ({
      play: (id: string) => (plays.push(id), Promise.resolve(null)),
      playStinger: (id: string) => (plays.push(`stinger:${id}`), Promise.resolve()),
    }),
  },
}));
vi.mock("@/ui/motion/motion-settings", () => ({ playHaptic: () => {}, useReducedMotion: () => true }));
vi.mock("@/ui/features/event-feed/notify", () => ({ toast: { success: (text: string) => toasts.push(text) } }));
vi.mock("@/three/sound/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/three/sound/utils")>()),
  getResourceSoundId: (id: number) => `collect.${id}`,
}));
vi.mock("@/ui/motion/moments/banked-flight", () => ({
  findBankedCounter: (id: number) => document.querySelector(`[data-fly-target="resource-${id}"]`),
  flyToBankedCounter: (flight: { count: number; announce?: number; leaves?: Promise<void> }) => flights.push(flight),
}));

import { ResourceManager, WorldUpdateListener } from "@bibliothecadao/eternum";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { ResourcesIds, StructureType, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { campBeside, reloadSiteFacts, SITE, SITE_TILE } from "./site-fixture";
import { playSiteClear } from "./site-clear-moment";
import { payoutSprites, type SiteClear } from "./site-outcome";
import { readClearedSite, SiteReceipt } from "./site-receipt";
import { renderToStaticMarkup } from "react-dom/server";
import { InGame } from "@/testing/in-game";

const CAMP: SiteClear = {
  siteId: 9,
  kind: "Camp",
  reward: { resourceId: ResourcesIds.Labor, amount: 550 },
  troopsLost: 325,
};

beforeEach(() => {
  vi.useFakeTimers();
  plays.length = 0;
  flights.length = 0;
  toasts.length = 0;
  document.body.innerHTML = "";
});
afterEach(() => vi.useRealTimers());

describe("a cleared site", () => {
  it("sends six to twenty icons home, more for larger payouts", () => {
    expect([10, 550, 3_000, 10_000_000].map(payoutSprites)).toEqual([6, 11, 14, 20]);
  });
});

describe("the site-cleared moment", () => {
  it.each([137, 80, 0])(
    "applies a Beasts receipt of %s Labor to the live moment and keeps the confirmed stores",
    async (amount) => {
      const { store, site } = campBeside("Beasts");
      const reward = { resource_type: ResourcesIds.Labor, amount: BigInt(amount) * RESOURCE_PRECISION_BIGINT };
      const balance = (1000n + BigInt(amount)) * RESOURCE_PRECISION_BIGINT;
      const counter = document.createElement("span");
      counter.dataset.flyTarget = `resource-${ResourcesIds.Labor}`;
      document.body.append(counter);
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const burst = vi.fn();
      const listener = new WorldUpdateListener({ store } as GameClientSetup);
      const stop = listener.SitePayouts.onSitePayout((clear) =>
        playSiteClear({ clear, at: { x: 1, y: 1 }, blow: Promise.resolve(), burst }),
      );
      const position = (event_index: number) => ({
        block_number: 9,
        transaction_hash: "0xab",
        transaction_index: 0,
        event_index,
      });
      try {
        // Herald delivers the credited balance and clear receipt before the transaction's events.
        store.applyFacts([
          { model: "Structure", key: "0x71", value: null },
          { model: "Guard", key: "0x73", value: null },
          {
            model: "ExpeditionSite",
            key: "0x72",
            value: { ...site, clear: { explorer_id: 201n, home_id: 7n, reward } },
          },
          {
            model: "ResourceBalance",
            key: "0x79",
            value: { game_id: 1, entity_id: 7, resource_type: ResourcesIds.Labor, balance },
          },
        ]);
        store.applyEvent({
          model: "StoryEvent",
          key: "payout",
          value: {
            game_id: 1,
            owner: "0x111",
            timestamp: 350,
            event_position: position(4),
            story: {
              SitePayout: { structure_id: 7, explorer_id: 201, site_id: SITE, category: StructureType.Beasts, reward },
            },
          },
        });
        expect(burst).not.toHaveBeenCalled();
        store.applyEvent({
          model: "BattleEvent",
          key: "battle",
          value: {
            game_id: 1,
            defender_id: SITE,
            coord: { x: SITE_TILE.col, y: SITE_TILE.row },
            attacker: { before: "758000000000", after: "728000000000" },
            defender: { before: "81000000000", after: "0" },
            event_position: position(5),
          },
        });
        expect(errors).not.toHaveBeenCalled();
        expect(flights).toEqual([expect.objectContaining({ resourceId: ResourcesIds.Labor, announce: amount })]);
        await flights[0]!.leaves;
        expect(burst).toHaveBeenCalledTimes(1);
        expect(plays).toEqual([]);
        expect(toasts).toEqual([]);
        const restored = reloadSiteFacts(store);
        restored.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
        for (const facts of [store, restored]) {
          expect(new ResourceManager(facts, 7, 1).balance(ResourcesIds.Labor)).toBe(balance);
          const selected = readClearedSite(facts, 1, SITE_TILE)!;
          expect(selected.site.clear?.reward).toEqual(reward);
          const receipt = renderToStaticMarkup(
            createElement(InGame, { store: facts, children: createElement(SiteReceipt, { selected }) }),
          );
          expect(receipt).toContain(`<strong>${amount}</strong>`);
          expect(receipt).toContain("Labor");
        }
      } finally {
        stop();
        errors.mockRestore();
      }
    },
  );

  it("keeps a cleared ruin's receipt without a LORDS flight or cash chest", async () => {
    const { store, site } = campBeside("Ruin");
    store.applyFacts([
      {
        model: "ExpeditionSite",
        key: "0x72",
        value: {
          ...site,
          clear: { explorer_id: 201n, home_id: 7n, reward: null },
        },
      },
    ]);
    const burst = vi.fn();
    const requested: unknown[] = [];
    const onRequest = (event: Event) => requested.push(event);
    window.addEventListener("rewardChestRequest", onRequest);
    try {
      const blow = Promise.resolve();
      playSiteClear({
        clear: { siteId: SITE, kind: "Ruin", reward: null, troopsLost: 0 },
        at: { x: 1, y: 1 },
        blow,
        burst,
      });
      await blow;
      expect(burst).toHaveBeenCalledOnce();
      expect(plays).toEqual([]);
      expect(flights).toEqual([]);
      expect(toasts).toEqual([]);
      expect(requested).toEqual([]);
      for (const facts of [store, reloadSiteFacts(store)]) {
        const selected = readClearedSite(facts, 1, SITE_TILE)!;
        expect(selected.site.clear?.reward).toBeNull();
        const receipt = renderToStaticMarkup(
          createElement(InGame, { store: facts, children: createElement(SiteReceipt, { selected }) }),
        );
        expect(receipt).toContain("Cleared");
        expect(receipt).toContain("Cleared");
        expect(receipt).not.toContain("LORDS");
      }
    } finally {
      window.removeEventListener("rewardChestRequest", onRequest);
    }
  });

  it("holds the payout's counter as the clear arrives, and fells the guard and flies the payout home at the blow", async () => {
    const counter = document.createElement("span");
    counter.dataset.flyTarget = `resource-${ResourcesIds.Labor}`;
    document.body.append(counter);
    const burst = vi.fn();
    let land = () => {};
    const blow = new Promise<void>((landed) => (land = landed));
    playSiteClear({ clear: CAMP, at: { x: 1, y: 1 }, blow, burst });
    expect(flights).toEqual([expect.objectContaining({ count: 11, announce: 550, leaves: blow })]);
    await Promise.resolve();
    expect(burst).not.toHaveBeenCalled();
    land();
    await blow;
    expect(burst).toHaveBeenCalledTimes(1);
    expect(plays).toEqual([]);
    expect(toasts).toEqual([]);
  });

  it("says it in a toast at the blow only when no counter is on screen", async () => {
    let land = () => {};
    const blow = new Promise<void>((landed) => (land = landed));
    playSiteClear({ clear: CAMP, at: { x: 1, y: 1 }, blow, burst: () => {} });
    await Promise.resolve();
    expect(toasts).toEqual([]);
    land();
    await blow;
    await Promise.resolve();
    expect(flights).toEqual([]);
    expect(toasts).toEqual(["+550 Labor"]);
  });
});
