import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readsSettled } from "@/testing/settles";

const game = vi.hoisted(() => ({
  races: false,
  fetchRanks: vi.fn(async (_shard: unknown, _game: number, day: number) => ({
    entries: [{ address: "0x1", structure_id: "7", rank: day === 3 ? 2 : 5 }],
  })),
}));
vi.mock("@/hooks/store/use-account-store", () => ({
  useAccountStore: (select: (state: { account: { address: string } }) => unknown) =>
    select({ account: { address: "0x1" } }),
}));
vi.mock("@/runtime/world", () => ({ getActiveGame: () => ({ chainId: "0x1" }) }));
vi.mock("@/services/leaderboard/landing-leaderboard-service", () => ({
  normalizeLeaderboardAddress: (a: string) => a,
}));
vi.mock("@bibliothecadao/eternum/game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum/game-client")>()),
  fetchHeraldDayRanks: game.fetchRanks,
  requireShard: () => ({ url: "https://herald.test" }),
}));

import { configManager } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { InGame } from "@/testing/in-game";
import { wire } from "@/testing/frontier/facts";
import { raceRules } from "@/testing/frontier/race-scenario";
import { useClosingRankChange } from "./day-ranks";

const gameThatRaces = (races: boolean) => {
  const store = new NativeFactStore();
  store.setSnapshot({ gameId: 1, complete: true, actor: null, timestamp: 0 });
  if (races) store.applyFacts([{ model: "RaceRules", key: "0xa500", value: wire(raceRules()) }] as never);
  return store;
};

let host: HTMLDivElement;
let root: Root;
let seen: unknown;
beforeEach(() => {
  host = document.createElement("div");
  root = createRoot(host);
  game.fetchRanks.mockClear();
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});

const Reader = ({ day }: { day: number }) => {
  seen = useClosingRankChange(day);
  return null;
};
const read = async () => {
  const client = new QueryClient();
  await act(async () =>
    root.render(
      <InGame store={gameThatRaces(game.races)}>
        <QueryClientProvider client={client}>
          <Reader day={4} />
        </QueryClientProvider>
      </InGame>,
    ),
  );
  await readsSettled(client);
};

it("asks Herald for no rank in a game that races Aspects, and tells no change", async () => {
  game.races = true;
  await read();
  expect(game.fetchRanks).not.toHaveBeenCalled();
  expect(seen).toBeNull();
});

it("tells a legacy game's exact change from the closing ranks of the two days", async () => {
  game.races = false;
  await read();
  expect(game.fetchRanks.mock.calls.map((call) => call[2]).toSorted()).toEqual([2, 3]);
  expect(seen).toEqual({ from: 5, to: 2 });
});
