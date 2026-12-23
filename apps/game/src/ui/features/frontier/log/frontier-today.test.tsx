import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

const OWNER = 0x5eed0154n;
const NOW = 60;
const asked = vi.hoisted(() => ({ owners: [] as Array<string | undefined>, failed: false }));

vi.mock("@/hooks/store/use-story-events-store", () => ({
  useStoryEvents: (_limit: number, _story: string | undefined, owner: string | undefined) => {
    asked.owners.push(owner);
    if (asked.failed) return { data: [], isPending: false, isSuccess: false, isError: true, refetch: vi.fn() };
    const theirs = owner !== undefined && BigInt(owner) === OWNER;
    return {
      data: theirs
        ? [
            {
              id: "reveal",
              event_id: "reveal",
              story: "ExplorationReward",
              owner: `0x${OWNER.toString(16)}`,
              timestampMs: 30_000,
              storyPayload: { resource_type: ResourcesIds.Essence, amount: String(1_200n * RESOURCE_PRECISION_BIGINT) },
            },
          ]
        : [],
      isPending: false,
      isSuccess: true,
      isError: false,
      holdsSince: 0,
      refetch: vi.fn(),
    };
  },
}));

const { words } = await import("@/ui/design-system/kit/words");
const { FrontierToday } = await import("./frontier-today");
const { DrawnSheet } = await import("@/testing/frontier/drawn-sheet");
const { InGame } = await import("@/testing/in-game");
const { useChainTimeStore } = await import("@/hooks/store/use-chain-time-store");

const RULES = {
  dayUnitSeconds: 100,
  seed: 1n,
  startMainAt: 0,
  scheduledEndAt: 21 * 20 * 14_400,
  endAt: 21 * 20 * 14_400,
} as never;
const WATCHED = { game_id: 1, entity_id: 7, owner: OWNER } as never;

const inGame = (today: ReactNode) => (
  <InGame store={new NativeFactStore()}>
    <DrawnSheet place="underBar" />
    <QueryClientProvider client={new QueryClient()}>{today}</QueryClientProvider>
  </InGame>
);

const draw = () => {
  useChainTimeStore.getState().anchor({ timestamp: NOW * 1_000 });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(inGame(<FrontierToday rules={RULES} realm={WATCHED} onClose={() => undefined} />)));
  const gains = () => [...host.querySelectorAll("[data-total]")].map((cell) => cell.getAttribute("aria-label"));
  return {
    host,
    gains,
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
};

afterEach(() => {
  asked.failed = false;
});

it("shows a spectator what the watched realm's day earned, read from its owner's history", () => {
  const today = draw();
  expect(BigInt(asked.owners.at(-1)!)).toBe(OWNER);
  expect(today.gains()).toEqual(["Essence +1.2K", "Labor +0", "Glory —"]);
  expect(today.host.querySelector(`[aria-label="${words.opening.week}"]`)).toBeNull();
  today.unmount();
});

it("leaves each gain unknown when the history read fails, never a zero", () => {
  asked.failed = true;
  const today = draw();
  expect(today.gains()).toEqual(["Essence —", "Labor —", "Glory —"]);
  today.unmount();
});
