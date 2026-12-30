import { message } from "@bibliothecadao/types";
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, notifyManager } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { readsSettled, stateSettles } from "@/testing/settles";

/** Identity, held until a test answers it: a name, none, or a failure. */
const pending = vi.hoisted(() => ({
  answer: undefined as undefined | ((name: string | null, fail?: boolean) => void),
}));
vi.mock("@realms-world/identity", async (original) => ({
  ...(await original<typeof import("@realms-world/identity")>()),
  fetchIdentityProfiles: (_origin: string, accounts: string[]) =>
    new Promise((resolve, reject) => {
      pending.answer = (name, fail) =>
        fail
          ? reject(new Error("identity 503"))
          : resolve(Object.fromEntries(accounts.map((account) => [account, { name, portrait: null }])));
    }),
}));
vi.mock("@bibliothecadao/eternum/game-client", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/eternum/game-client")>()),
  requireShard: () => ({ url: "http://herald.test", chainId: "0x1", worldAddress: "0xabc" }),
  fetchHeraldGameHistory: async () => ({ items: [], complete_through_block: 35, limit: 10, next_cursor: null }),
}));
vi.mock("@bibliothecadao/eternum", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/eternum")>()),
  configManager: { getActiveGameId: () => 1 },
}));

import { acceptGameSyncStoryEvent, resetGameSyncStoryEvents, useStoryEvents } from "./use-story-events-store";
import { getPlayerDisplayName } from "@/services/identity/player-profiles";
import { labBattleEvent, labBattleSide } from "@/testing/frontier/facts";
import { holdFightFigures } from "@/three/combat/fight-hold";
import { InGame } from "@/testing/in-game";
import { useOwnActs, usePlayerDay } from "@/ui/features/frontier/log/player-day";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";

const EMPTY_GAME = new NativeFactStore();

// Each account is new to the profile service, so its name is asked once, with nothing else in the batch.
it.each([
  ["0x5eed0abc", "Maelis", false, "Maelis"],
  ["0x5eed0abd", null, true, "—"],
  ["0x5eed0abe", null, false, "Lord 0abe"],
] as const)(
  "writes a story's player again once identity answers, with no game event after (%s → %s)",
  async (account, name, failed, expected) => {
    notifyManager.setNotifyFunction((notify) => act(notify));
    resetGameSyncStoryEvents();
    const host = document.createElement("div");
    const root = createRoot(host);
    const client = new QueryClient();
    const Log = () => <p>{useStoryEvents(10).data[0]?.presentation.title ?? "no story"}</p>;
    const render = () =>
      act(async () =>
        root.render(
          <InGame store={EMPTY_GAME}>
            <QueryClientProvider client={client}>
              <Log />
            </QueryClientProvider>
          </InGame>,
        ),
      );
    try {
      acceptGameSyncStoryEvent(
        {
          model: "StoryEvent",
          key: "0xabc",
          value: {
            game_id: "0x1",
            order: "0x1",
            index: "0x0",
            owner: account,
            entity_id: "0x0",
            tx_hash: "0xbeef",
            story: { LordsWithdrawn: { account, amount: "0x32" } },
            timestamp: "0x64",
            event_position: { block_number: 35, transaction_hash: "0xbeef", transaction_index: 0, event_index: 0 },
          },
        } as never,
        { chainId: "0x1", worldAddress: "0xabc", gameId: 1 },
        { block: 35, preconfirmed: false },
      );
      await render();
      await vi.waitFor(() =>
        expect(host.textContent).toBe(message("story.formatters.LordsWithdrawn.title.2", { event: "…" })),
      );
      await vi.waitFor(() => expect(pending.answer).toBeDefined());
      // The history read settles first: nothing about the game changes after identity answers.
      await readsSettled(client);
      await act(async () => pending.answer!(name, failed));
      await stateSettles(() => expect(host.textContent).toBe(`${expected} withdrew LORDS`));
      expect(getPlayerDisplayName(account)).toBe(expected);
    } finally {
      await act(async () => root.unmount());
      client.clear();
      resetGameSyncStoryEvents();
      pending.answer = undefined;
      notifyManager.setNotifyFunction((notify) => notify());
    }
  },
);

const tell = (account: string, order: number) =>
  act(async () =>
    acceptGameSyncStoryEvent(
      {
        model: "StoryEvent",
        key: `0xab${order}`,
        value: {
          game_id: "0x1",
          order: `0x${order}`,
          index: "0x0",
          owner: account,
          entity_id: "0x0",
          tx_hash: `0xbee${order}`,
          story: { LordsWithdrawn: { account, amount: "0x32" } },
          timestamp: `0x${(100 + order).toString(16)}`,
          event_position: {
            block_number: 35 + order,
            transaction_hash: `0xbee${order}`,
            transaction_index: 0,
            event_index: 0,
          },
        },
      } as never,
      { chainId: "0x1", worldAddress: "0xabc", gameId: 1 },
      { block: 35 + order, preconfirmed: false },
    ),
  );

it("leaves a player's read as it was when a story of another player arrives, and takes one of theirs", async () => {
  notifyManager.setNotifyFunction((notify) => act(notify));
  resetGameSyncStoryEvents();
  const host = document.createElement("div");
  const root = createRoot(host);
  const client = new QueryClient();
  const reads: unknown[] = [];
  const Log = () => {
    const { data } = useStoryEvents(500, undefined, "0x5eed0b01");
    reads.push(data);
    return <p>{data.length}</p>;
  };
  try {
    await tell("0x5eed0b01", 1);
    await act(async () =>
      root.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={client}>
            <Log />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    await readsSettled(client);
    await stateSettles(() => expect(host.textContent).toBe("1"));
    const before = reads.at(-1);
    await tell("0x5eed0b02", 2);
    await tell("0x5eed0b03", 3);
    expect(reads.at(-1)).toBe(before);
    await tell("0x5eed0b01", 4);
    await stateSettles(() => expect(host.textContent).toBe("2"));
  } finally {
    await act(async () => root.unmount());
    client.clear();
    resetGameSyncStoryEvents();
    notifyManager.setNotifyFunction((notify) => notify());
  }
});

it("hands back a player's day and acts unchanged while their stories hold, through a draw and another player's story", async () => {
  notifyManager.setNotifyFunction((notify) => act(notify));
  resetGameSyncStoryEvents();
  const host = document.createElement("div");
  const root = createRoot(host);
  const client = new QueryClient();
  const days: unknown[] = [];
  const acts: unknown[] = [];
  const Day = () => {
    days.push(usePlayerDay("0x5eed0b01", { start: 0, end: 200 }, null));
    acts.push(useOwnActs("0x5eed0b01"));
    return null;
  };
  const draw = () =>
    act(async () =>
      root.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={client}>
            <Day />
          </QueryClientProvider>
        </InGame>,
      ),
    );
  try {
    await tell("0x5eed0b01", 1);
    await draw();
    await readsSettled(client);
    const day = days.at(-1);
    const acted = acts.at(-1);
    const drawn = days.length;
    await draw();
    await tell("0x5eed0b02", 2);
    expect(days.length).toBeGreaterThan(drawn);
    expect(days.at(-1)).toBe(day);
    expect(acts.at(-1)).toBe(acted);
    await tell("0x5eed0b01", 3);
    await stateSettles(() => expect(acts.at(-1)).toEqual([103, 101]));
  } finally {
    await act(async () => root.unmount());
    client.clear();
    resetGameSyncStoryEvents();
    notifyManager.setNotifyFunction((notify) => notify());
  }
});

it("tells a fight's story only once the map has shown its blow", async () => {
  notifyManager.setNotifyFunction((notify) => act(notify));
  resetGameSyncStoryEvents();
  const [army, camp] = [201, 710];
  const host = document.createElement("div");
  const root = createRoot(host);
  const client = new QueryClient();
  const Feed = () => <p>{useStoryEvents(10).data.map(({ story }) => story)}</p>;
  try {
    await act(async () =>
      root.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={client}>
            <Feed />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    await readsSettled(client);
    const { letGo: blowLands } = holdFightFigures([army, camp]);
    const knight = { category: "Knight", tier: "T1" };
    const fight = labBattleEvent({
      attackerId: army,
      defenderId: camp,
      attackerOwner: 7,
      defenderOwner: 0,
      winnerId: 0,
      coord: { x: 4, y: 5 },
      attacker: labBattleSide("0x5eed0b01", knight, 250n, 0n),
      defender: labBattleSide("0x0", knight, 900n, 817n),
      timestamp: 100,
    });
    const event_position = { block_number: 35, transaction_hash: "0xf1", transaction_index: 0, event_index: 0 };
    await act(async () =>
      acceptGameSyncStoryEvent(
        { ...fight, value: { ...(fight.value as object), event_position } } as never,
        { chainId: "0x1", worldAddress: "0xabc", gameId: 1 },
        { block: 35, preconfirmed: false },
      ),
    );
    expect(host.textContent).toBe("");
    act(blowLands);
    expect(host.textContent).toBe("BattleEvent");
  } finally {
    await act(async () => root.unmount());
    client.clear();
    resetGameSyncStoryEvents();
    notifyManager.setNotifyFunction((notify) => notify());
  }
});
