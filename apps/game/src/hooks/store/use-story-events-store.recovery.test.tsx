import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { defaultScheduler, notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeraldHistoryEvent, HeraldHistoryPage } from "@bibliothecadao/eternum/game-sync";
import type { AspectId } from "@bibliothecadao/types";

const history = vi.hoisted(() =>
  vi.fn(
    async (): Promise<HeraldHistoryPage> => ({
      items: [] as HeraldHistoryEvent[],
      complete_through_block: 0,
      limit: 1,
      offset: 0,
      total: 0,
    }),
  ),
);

// Names are not what these reads are about: no player has one, and none ever lands.
const NAMES = vi.hoisted(() => ({ text: () => "", reading: () => ({ state: "waiting" as const, text: "…" }) }));
vi.mock("@/hooks/use-player-profile", () => ({ usePlayerNames: () => NAMES }));
const PLAYER_ASPECTS = vi.hoisted(() => new Map<bigint, AspectId>());
vi.mock("@/hooks/use-player-aspect", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-player-aspect")>()),
  readPlayerAspects: () => PLAYER_ASPECTS,
}));
vi.mock("@bibliothecadao/eternum/game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum/game-client")>()),
  fetchHeraldGameHistory: history,
  requireShard: () => ({ url: "http://herald.test", chainId: "0x1", worldAddress: "0xabc" }),
}));
vi.mock("@bibliothecadao/eternum", () => ({
  buildStoryEventPresentation: () => ({}),
  configManager: { getActiveGameId: () => 1 },
  hasStoryPresentation: () => true,
}));

import { readsSettled } from "@/testing/settles";
import { useConnectionStore } from "./use-connection-store";
import {
  acceptGameSyncStoryEvent,
  resetGameSyncStoryEvents,
  useStoryEvents,
  useStoryReads,
} from "./use-story-events-store";
import { InGame } from "@/testing/in-game";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";

const EMPTY_GAME = new NativeFactStore();

const scope = { chainId: "0x1", worldAddress: "0xabc", gameId: 1 };

/** A streamed story at its place on the chain: block (null while pre-confirmed), transaction and event index. */
const storyAt = (
  index: number,
  variant: Record<string, unknown>,
  place: { block: number | null; transaction: number; event?: number; timestamp?: number },
  owner = "0x0",
) =>
  acceptGameSyncStoryEvent(
    {
      model: "StoryEvent",
      key: `0xstory${index}`,
      value: {
        game_id: "0x1",
        order: `0x${index.toString(16)}`,
        index: "0x0",
        owner,
        entity_id: "0x0",
        tx_hash: `0x${(index + 1).toString(16)}`,
        story: variant,
        timestamp: `0x${(place.timestamp ?? 100 + index).toString(16)}`,
        event_position: {
          block_number: place.block,
          transaction_hash: `0x${(index + 1).toString(16)}`,
          transaction_index: place.transaction,
          event_index: place.event ?? 0,
        },
      },
    },
    scope,
    { block: place.block, preconfirmed: place.block === null },
  );
const story = (index: number, variant: Record<string, unknown>, owner = "0x0") =>
  storyAt(index, variant, { block: index, transaction: 0 }, owner);

const Finalized = () => {
  const owner = useStoryEvents(1, "BlitzFinalized").data[0]?.owner;
  return <p>{owner ? BigInt(owner).toString(16) : "none"}</p>;
};
const Log = () => (
  <ol>
    {useStoryEvents(10).data.map((event) => (
      <li key={event.id}>{event.story}</li>
    ))}
  </ol>
);

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  notifyManager.setScheduler(queueMicrotask);
  notifyManager.setNotifyFunction((notify) => act(notify));
  history.mockClear();
  resetGameSyncStoryEvents();
  host = document.createElement("div");
  root = createRoot(host);
  await act(async () =>
    root.render(
      <InGame store={EMPTY_GAME}>
        <QueryClientProvider client={new QueryClient()}>
          <Finalized />
        </QueryClientProvider>
      </InGame>,
    ),
  );
});

afterEach(() => {
  history.mockReset();
  history.mockResolvedValue({ items: [], complete_through_block: 0, limit: 1, offset: 0, total: 0 });
  act(() => root.unmount());
  notifyManager.setNotifyFunction((notify) => notify());
  notifyManager.setScheduler(defaultScheduler);
});

/** A streamed battle: `striker`'s army against `holder`'s structure 7. */
const battleStreamed = (index: number, striker: string, holder: string) =>
  acceptGameSyncStoryEvent(
    {
      model: "BattleEvent",
      key: `0xbattle${index}`,
      value: {
        game_id: "0x1",
        attacker_id: "0x384",
        defender_id: "0x7",
        attacker: { player: striker },
        defender: { player: holder },
        timestamp: `0x${(100 + index).toString(16)}`,
        event_position: {
          block_number: index,
          transaction_hash: `0xb${index.toString(16)}`,
          transaction_index: 0,
          event_index: 0,
        },
      },
    },
    scope,
    { block: index, preconfirmed: false },
  );

const PlayerBattles = () => (
  <ol>
    {useStoryEvents(10, "BattleEvent", "0x0a").data.map((event) => (
      <li key={event.id}>{String((event.storyPayload.attacker as { player: string }).player)}</li>
    ))}
  </ol>
);

/** A streamed capture of structure `structure`, block `index`. */
const captureStreamed = (index: number, structure: number) =>
  acceptGameSyncStoryEvent(
    {
      model: "StoryEvent",
      key: `0xcapture${index}`,
      value: {
        game_id: "0x1",
        order: `0x${index.toString(16)}`,
        index: "0x0",
        owner: "0x0e",
        entity_id: `0x${structure.toString(16)}`,
        tx_hash: `0xc${index.toString(16)}`,
        story: { StructureCapturedStory: { previous_owner: "0x0f", new_owner: "0x0e" } },
        timestamp: `0x${(100 + index).toString(16)}`,
        event_position: {
          block_number: index,
          transaction_hash: `0xc${index.toString(16)}`,
          transaction_index: 0,
          event_index: 0,
        },
      },
    },
    scope,
    { block: index, preconfirmed: false },
  );

const PlayerFightsAndStructureCaptures = () => (
  <ol>
    {useStoryReads([
      { limit: 2, story: "BattleEvent", owner: "0x0a" },
      { limit: 2, story: "StructureCapturedStory", entityId: 7 },
    ]).data.map((event) => (
      <li key={event.id}>{`${event.story}@${event.position.block}`}</li>
    ))}
  </ol>
);

const AspectFights = () => (
  <ol>
    {useStoryReads([{ limit: 10, aspect: 2 }]).data.map((event) => (
      <li key={event.id}>{`${event.story}@${event.position.block}`}</li>
    ))}
  </ol>
);

describe("an Aspect's story read", () => {
  it("keeps a streamed story naming a member of Herald's roster, wherever they are, or one the game's facts place in the Aspect since", async () => {
    history.mockResolvedValue({
      items: [],
      complete_through_block: 0,
      limit: 10,
      offset: 0,
      total: 0,
      owners: ["0xc"],
    });
    PLAYER_ASPECTS.set(0xdn, 2).set(0xen, 1);
    const log = document.createElement("div");
    const logRoot = createRoot(log);
    await act(async () =>
      logRoot.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={new QueryClient()}>
            <AspectFights />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    expect(history).toHaveBeenLastCalledWith(expect.anything(), 1, expect.objectContaining({ aspect: 2 }));
    await act(async () => {
      battleStreamed(1, "0x0c", "0x0b");
      battleStreamed(2, "0x0d", "0x0b");
      battleStreamed(3, "0x0a", "0x0c");
      battleStreamed(4, "0x0e", "0x0b");
    });
    expect([...log.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
      "BattleEvent@3",
      "BattleEvent@2",
      "BattleEvent@1",
    ]);
    PLAYER_ASPECTS.clear();
    act(() => logRoot.unmount());
  });
});

describe("several story reads", () => {
  it("keep each its own newest, so what one leaves out never takes another's room, all newest on the chain first", async () => {
    const log = document.createElement("div");
    const logRoot = createRoot(log);
    await act(async () =>
      logRoot.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={new QueryClient()}>
            <PlayerFightsAndStructureCaptures />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    await act(async () => {
      battleStreamed(1, "0x0a", "0x0b");
      captureStreamed(2, 7);
      battleStreamed(3, "0x0c", "0x0a");
      for (let index = 10; index < 40; index++) battleStreamed(index, "0x0c", "0x0d");
      for (let index = 40; index < 70; index++) captureStreamed(index, 8);
    });
    expect([...log.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
      "BattleEvent@3",
      "StructureCapturedStory@2",
      "BattleEvent@1",
    ]);
    await act(async () => logRoot.unmount());
  });
});

describe("a story read", () => {
  it("keeps, for a player's read, each streamed story naming the player, as their attacker or their defender", async () => {
    const log = document.createElement("div");
    const logRoot = createRoot(log);
    await act(async () =>
      logRoot.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={new QueryClient()}>
            <PlayerBattles />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    await act(async () => {
      battleStreamed(1, "0x0a", "0x0b");
      battleStreamed(2, "0x0c", "0x0a");
      battleStreamed(3, "0x0c", "0x0d");
    });
    expect([...log.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["0x0c", "0x0a"]);
    await act(async () => logRoot.unmount());
  });

  it("reads Herald's history once per handshake, never once per confirmed block", async () => {
    expect(history).toHaveBeenCalledTimes(1);
    for (let block = 1; block <= 30; block++) {
      await act(async () => useConnectionStore.getState().recordConfirmedHead(block));
    }
    expect(history).toHaveBeenCalledTimes(1);
    await act(async () => useConnectionStore.getState().recordGlobalHandshake());
    expect(history).toHaveBeenCalledTimes(2);
  });

  it("draws its stories again on a new story, never on a confirmed block that brings none", async () => {
    const drawn = vi.fn();
    const Feed = () => {
      const stories = useStoryEvents(350).data;
      drawn(stories.length);
      return <p>{stories.length}</p>;
    };
    const feed = createRoot(document.createElement("div"));
    await act(async () =>
      feed.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={new QueryClient()}>
            <Feed />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    await act(async () => story(1, { ExplorerMove: {} }));
    const draws = drawn.mock.calls.length;
    for (let block = 2; block <= 30; block++) {
      await act(async () => useConnectionStore.getState().recordConfirmedHead(block));
    }
    expect(drawn.mock.calls.length).toBe(draws);
    await act(async () => story(31, { ExplorerMove: {} }));
    expect(drawn.mock.calls.length).toBeGreaterThan(draws);
    expect(drawn).toHaveBeenLastCalledWith(2);
    await act(async () => feed.unmount());
  });

  it("keeps the game's finalization the stream delivered after the stream's ring has moved past it", async () => {
    await act(async () => story(1, { BlitzFinalized: {} }, "0x7"));
    expect(host.textContent).toBe("7");
    await act(async () => {
      for (let index = 2; index < 600; index++) story(index, { ExplorerMove: {} });
    });
    expect(host.textContent).toBe("7");
  });

  it("lists stories newest on the chain first: pre-confirmed above blocks, then block, transaction and event", async () => {
    const log = document.createElement("div");
    const logRoot = createRoot(log);
    await act(async () =>
      logRoot.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={new QueryClient()}>
            <Log />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    // One block's stories share a timestamp; only their place on the chain orders them.
    await act(async () => {
      storyAt(1, { ExplorerMove: {} }, { block: 7, transaction: 2, timestamp: 500 });
      storyAt(2, { BuildingPlaced: {} }, { block: 7, transaction: 0, timestamp: 500 });
      storyAt(3, { RealmCreated: {} }, { block: 7, transaction: 2, event: 1, timestamp: 500 });
      storyAt(4, { ExplorerExplored: {} }, { block: 6, transaction: 9, timestamp: 600 });
      storyAt(5, { ArmyDeployed: {} }, { block: null, transaction: 0, timestamp: 400 });
    });
    expect([...log.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
      "ArmyDeployed",
      "RealmCreated",
      "ExplorerMove",
      "BuildingPlaced",
      "ExplorerExplored",
    ]);
    act(() => logRoot.unmount());
  });
});

describe("a history answer that lands late", () => {
  /** The player's battles read, its history answer held until `finish`, and a reconnect asking it. */
  const holdTheAnswer = async () => {
    const client = new QueryClient();
    await act(async () =>
      root.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={client}>
            <PlayerBattles />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    let finish!: (through: number) => void;
    history.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = (through) => resolve({ items: [], complete_through_block: through, limit: 10, offset: 0, total: 0 });
        }),
    );
    await act(async () => useConnectionStore.getState().recordGlobalHandshake());
    return async (through: number) => {
      await act(async () => finish(through));
      await readsSettled(client);
    };
  };
  /** 599 unrelated moves in one block: the stream's 512-story ring moves past everything before them. */
  const rollTheRing = () =>
    act(async () => {
      for (let index = 1001; index < 1600; index++)
        storyAt(index, { ExplorerMove: {} }, { block: 1001, transaction: index - 1001 });
    });

  it("keeps a delivered battle when an older history read finishes after the mixed ring rolled over", async () => {
    const answer = await holdTheAnswer();
    await act(async () => battleStreamed(1000, "0x0c", "0x0a"));
    expect(host.textContent).toBe("0x0c");
    await rollTheRing();
    expect(host.textContent).toBe("0x0c");
    // History complete through 999 cannot speak for the battle at 1000.
    await answer(999);
    expect(host.textContent).toBe("0x0c");
  });

  it("lets history covering a delivered story's block decide it, and keeps no pre-confirmed story it rolled past", async () => {
    const answer = await holdTheAnswer();
    await act(async () => {
      battleStreamed(1000, "0x0c", "0x0a");
      // A pre-confirmed battle has no block yet: only the stream can confirm it, or let it go.
      acceptGameSyncStoryEvent(
        {
          model: "BattleEvent",
          key: "0xbattlepending",
          value: {
            game_id: "0x1",
            attacker_id: "0x385",
            defender_id: "0x7",
            attacker: { player: "0x0d" },
            defender: { player: "0x0a" },
            timestamp: "0x500",
            event_position: { block_number: null, transaction_hash: "0xbeef", transaction_index: 0, event_index: 0 },
          },
        },
        scope,
        { block: null, preconfirmed: true },
      );
    });
    expect(host.textContent).toBe("0x0d0x0c");
    await rollTheRing();
    // History complete through 1000 holds no battle at 1000: it decides.
    await answer(1000);
    expect(host.textContent).toBe("");
  });
});

it("asks a failed history read again once on each handshake, never on a remount or a render", async () => {
  history.mockClear();
  history.mockRejectedValue(new Error("temporary HTTP 503"));
  const client = new QueryClient();
  const show = () =>
    act(async () =>
      root.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={client}>
            <PlayerBattles />
          </QueryClientProvider>
        </InGame>,
      ),
    );
  await show();
  await readsSettled(client);
  expect(history).toHaveBeenCalledTimes(1);
  // A remount and renders of the same read, under the same handshake: nothing new to ask under.
  await act(async () => root.unmount());
  root = createRoot(host);
  await show();
  await show();
  await readsSettled(client);
  expect(history).toHaveBeenCalledTimes(1);
  // Each new handshake asks it once more, whether it fails again or not.
  for (const asked of [2, 3]) {
    await act(async () => useConnectionStore.getState().recordGlobalHandshake());
    await readsSettled(client);
    expect(history).toHaveBeenCalledTimes(asked);
  }
});

it("reads the world's stories again each time a reader opens, so another player's new story reaches the Log", async () => {
  const explored = (block: number, owner: string) => ({
    model: "StoryEvent",
    game_id: "1",
    block_number: block,
    transaction_hash: `0xc${block}`,
    transaction_index: 0,
    event_index: 0,
    value: {
      game_id: "0x1",
      owner,
      entity_id: "0x9",
      timestamp: `0x${(100 + block).toString(16)}`,
      story: { ExplorerMove: {} },
    },
  });
  const answer = (items: ReturnType<typeof explored>[], through: number) => ({
    items,
    complete_through_block: through,
    limit: 350,
    offset: 0,
    total: items.length,
  });
  history.mockResolvedValue(answer([explored(10, "0xd1")], 10));
  const client = new QueryClient();
  // All's world history: every player's stories, which a Frontier client's stream never carries.
  const World = () => (
    <ol>
      {useStoryEvents(350).data.map((event) => (
        <li key={event.id}>{event.owner}</li>
      ))}
    </ol>
  );
  const open = async () => {
    const log = document.createElement("div");
    const logRoot = createRoot(log);
    await act(async () =>
      logRoot.render(
        <InGame store={EMPTY_GAME}>
          <QueryClientProvider client={client}>
            <World />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    await readsSettled(client);
    const owners = [...log.querySelectorAll("li")].map((row) => row.textContent);
    await act(async () => logRoot.unmount());
    return owners;
  };

  expect(await open()).toEqual(["0xd1"]);
  // Another player opens a chest after the Log closed; nothing streams it to this client.
  history.mockResolvedValue(answer([explored(12, "0xd2"), explored(10, "0xd1")], 12));
  const asked = history.mock.calls.length;

  expect(await open()).toEqual(["0xd2", "0xd1"]);
  expect(history).toHaveBeenCalledTimes(asked + 1);
});
