import playerAccount from "../../../../contracts/l3/player-account/class-hash.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const shardReads = vi.hoisted(() => ({
  open: vi.fn(async () => ({ url: "https://herald.test/" })),
}));
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: shardReads.open,
}));

// Staging's guardian and account class, and a Realms id whose account they place at `PLAYER`.
const GUARDIAN = {
  publicKey: "0x20b94f1f60aabd0d7538bc5d78b95829603d1c969220385992772be5283ca76",
  accountClassHash: playerAccount.accountClassHash,
};
const REALMS_ID = "0x4dcca33a9dcd23f3d11f33c2082297968809f3600f2ea26493e52000233bac8";
const PLAYER = "0x7135b0375449f4d4ba792fb0ed683f501002ec64aa8c742dc90071b5f014992";

const requests: string[] = [];
type ShardState = "settled" | "ended" | "settled, shared listing behind" | "unreadable";
const shard = vi.hoisted(() => ({ state: "settled" as ShardState }));
const guardianAnswer = vi.hoisted(() => ({ release: () => {} }));
vi.stubGlobal("fetch", async (input: string) => {
  requests.push(input);
  if (input === "/api/guardian") {
    // The guardian answers late, as it does on a cold load.
    await new Promise<void>((resolve) => (guardianAnswer.release = resolve));
    return Response.json(GUARDIAN);
  }
  if (input.startsWith("/api/directory/history?") && shard.state === "unreadable") {
    return Response.json({ games: [], next: null, failures: [{ url: "https://herald.test", error: "unavailable" }] });
  }
  const sharedListing = !input.includes("player=");
  if (
    input.startsWith("/api/directory/history?") &&
    (shard.state === "ended" || (sharedListing && shard.state === "settled, shared listing behind"))
  ) {
    return Response.json({ games: [], next: null, failures: [] });
  }
  if (input.startsWith("/api/directory/history?")) {
    return Response.json({
      games: [{ game_id: 7, chainId: "0x1", mode: "frontier", status: "Settled" }],
      next: null,
      failures: [],
    });
  }
  if (input.startsWith("/api/directory") && shard.state === "unreadable") {
    return Response.json({ shard: { chainId: "0x1", url: "", manifest: null, games: null, error: "unavailable" } });
  }
  if (input.startsWith("/api/directory") && shard.state === "ended") {
    return Response.json({
      shard: { chainId: "0x1", url: "", manifest: null, games: [{ game_id: 7, mode: "frontier", status: "Ended" }] },
    });
  }
  if (input.startsWith("/api/directory")) return Response.json({ shard: null });
  if (input === "https://herald.test/games/4/leaderboard") {
    return Response.json({ error: "season_one_ranks_aspects" }, { status: 404 });
  }
  if (input === "https://herald.test/games/5/leaderboard") {
    return new Response("", { status: 503 });
  }
  return new Response(null, { status: 401 });
});

import type { GameRef } from "@bibliothecadao/eternum/shard";
import type { Session } from "@realms-world/identity";
import { retryTransientRead } from "@/runtime/app-api";
import type { DirectoryGame } from "./herald";

let identityClient: typeof import("@/hooks/context/identity-session").identityClient;
let useIdentitySessionStore: typeof import("@/hooks/context/identity-session").useIdentitySessionStore;
let useDirectory: typeof import("./herald").useDirectory;
let useLeaderboard: typeof import("./herald").useLeaderboard;
let useRecentResults: typeof import("./herald").useRecentResults;
let useSettledGames: typeof import("./herald").useSettledGames;

// The app's first session load keeps whatever session a test set.
const answerSessionTestSet = async () => useIdentitySessionStore.getState().session;

beforeEach(async () => {
  vi.resetModules();
  ({ identityClient, useIdentitySessionStore } = await import("@/hooks/context/identity-session"));
  ({ useDirectory, useLeaderboard, useRecentResults, useSettledGames } = await import("./herald"));
  vi.spyOn(identityClient, "getSession").mockImplementation(answerSessionTestSet);
});

const seen: { pending: boolean[] } = { pending: [] };
const Probe = () => {
  const directory = useDirectory();
  useEffect(() => {
    seen.pending.push(directory.isPending);
  });
  return null;
};

afterEach(() => {
  requests.splice(0);
  seen.pending = [];
  shard.state = "settled";
  shardReads.open.mockClear();
});

/** Lets the read settle on real time, a few seconds at most, however loaded the machine running the test is. */
const settled = () => vi.waitFor(() => expect(seen.pending.at(-1)).toBe(false));

const mount = async () => {
  const root = createRoot(document.createElement("div"));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
  return () => act(async () => root.unmount());
};

it("reads a signed-in player's directory only once their account address is known, never the anonymous one first", async () => {
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: REALMS_ID, name: "NightTester", email: "a@example.invalid" },
    },
  });
  const unmount = await mount();
  try {
    await act(async () => {});
    expect(requests.filter((url) => url.startsWith("/api/directory"))).toEqual([]);
    expect(seen.pending.at(-1)).toBe(true);

    await act(async () => guardianAnswer.release());
    await settled();
    expect(requests.filter((url) => url.startsWith("/api/directory"))).toEqual([`/api/directory?player=${PLAYER}`]);
    expect(seen.pending.at(-1)).toBe(false);
  } finally {
    await unmount();
  }
});

it("waits while session is loading instead of firing a signed-out directory request, then reads the player directory once identity and guardian answer", async () => {
  let answerSession!: (session: Session | null) => void;
  vi.mocked(identityClient.getSession).mockImplementationOnce(
    () => new Promise((resolve) => (answerSession = resolve)),
  );
  const unmount = await mount();
  try {
    await act(async () => {});
    expect(requests.filter((url) => url.startsWith("/api/directory"))).toEqual([]);
    expect(seen.pending.at(-1)).toBe(true);

    await act(async () =>
      answerSession({
        session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
        user: { id: "u", realmsId: REALMS_ID, name: "NightTester", email: "a@example.invalid" },
      }),
    );
    await act(async () => {});
    expect(requests.filter((url) => url.startsWith("/api/directory"))).toEqual([]);
    expect(seen.pending.at(-1)).toBe(true);

    await act(async () => guardianAnswer.release());
    await settled();
    expect(requests.filter((url) => url.startsWith("/api/directory"))).toEqual([`/api/directory?player=${PLAYER}`]);
    expect(seen.pending.at(-1)).toBe(false);
  } finally {
    await unmount();
  }
});

const mountLeaderboard = async (game: GameRef | DirectoryGame | null) => {
  let latest: ReturnType<typeof useLeaderboard> | undefined;
  const LeaderboardProbe = () => {
    latest = useLeaderboard(game);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  const client = new QueryClient({ defaultOptions: { queries: { retry: retryTransientRead, retryDelay: 0 } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <LeaderboardProbe />
      </QueryClientProvider>,
    ),
  );
  const wait = () => vi.waitFor(() => expect(latest?.fetchStatus).not.toBe("fetching"));
  return { read: () => latest!, wait, unmount: () => act(async () => root.unmount()) };
};

it("skips the Season 0 leaderboard for an Aspect directory game without opening a shard", async () => {
  const aspectSeason: DirectoryGame = {
    chainId: "0x1",
    game_id: 4,
    mode: "frontier",
    name: "Frontier",
    status: "Live",
    clock_scale: 1,
    dev_mode_on: false,
    expedition: null,
    clock: { start_main_at: 100, start_settling_at: 90, scheduled_end_at: 200, end_at: 200 },
    registration: { count: 10, max: 100, start_at: 80 },
    player_count: 10,
    settled_realms_count: 10,
    settled_villages_count: 0,
    settlement: null,
    season_number: 1,
    aspect_members: { 1: 3, 2: 3, 3: 2, 4: 2 },
    aspect_race: {
      finish_height: 7_500,
      season_days: 30,
      heights: { 1: 100, 2: 0, 3: 0, 4: 0 },
      triumph_percents: { 1: 150, 2: 200, 3: 50, 4: 200 },
    },
    player_state: null,
  };
  const probe = await mountLeaderboard(aspectSeason);
  try {
    await probe.wait();
    expect(shardReads.open).not.toHaveBeenCalled();
    expect(requests).toEqual([]);
    expect(probe.read().data).toBeUndefined();
    expect(probe.read().isError).toBe(false);
  } finally {
    await probe.unmount();
  }
});

it("resolves null without retrying when a bare GameRef hits Herald's season_one_ranks_aspects 404", async () => {
  const probe = await mountLeaderboard({ chainId: "0x1", gameId: 4 });
  try {
    await probe.wait();
    expect(requests.filter((url) => url.endsWith("/games/4/leaderboard"))).toHaveLength(1);
    expect(probe.read().data).toBeNull();
    expect(probe.read().isError).toBe(false);
  } finally {
    await probe.unmount();
  }
});

it("surfaces an error when a bare GameRef leaderboard fails with 503", async () => {
  const probe = await mountLeaderboard({ chainId: "0x1", gameId: 5 });
  try {
    await probe.wait();
    expect(requests.filter((url) => url.endsWith("/games/5/leaderboard"))).toHaveLength(2);
    expect(probe.read().isError).toBe(true);
  } finally {
    await probe.unmount();
  }
});

it("requests Frontier history in a single query with mode=frontier", async () => {
  let latest: ReturnType<typeof useRecentResults> | undefined;
  const HistoryProbe = () => {
    latest = useRecentResults(8, PLAYER, true, "frontier");
    return null;
  };
  const root = createRoot(document.createElement("div"));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <HistoryProbe />
      </QueryClientProvider>,
    ),
  );
  try {
    await vi.waitFor(() => expect(latest?.isPending).toBe(false));
    expect(latest?.data?.games.map((game) => game.game_id)).toEqual([7]);
    expect(requests.filter((url) => url.startsWith("/api/directory/history?"))).toEqual([
      `/api/directory/history?limit=8&player=${PLAYER}&mode=frontier`,
    ]);
  } finally {
    await act(async () => root.unmount());
  }
});

const mountSeason = async () => {
  let directory: ReturnType<typeof useDirectory>;
  let history: ReturnType<typeof useSettledGames>;
  const shown: (string | undefined)[] = [];
  const SeasonProbe = () => {
    directory = useDirectory();
    history = useSettledGames();
    useEffect(() => {
      if (!directory.data || !history.data) return;
      const season = [...history.data, ...directory.data.games].find(({ game_id }) => game_id === 7);
      shown.push(season?.status);
    });
    return null;
  };
  const root = createRoot(document.createElement("div"));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <SeasonProbe />
      </QueryClientProvider>,
    ),
  );
  return {
    shown,
    reads: () => ({ directory, history }),
    poll: () => act(async () => void (await directory.refetch())),
    unmount: () => act(async () => root.unmount()),
  };
};

it("never loses a game on a player's open page as it settles, though the listing all players share is behind", async () => {
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: REALMS_ID, name: "NightTester", email: "a@example.invalid" },
    },
  });
  shard.state = "ended";
  const page = await mountSeason();
  try {
    await act(async () => guardianAnswer.release());
    await vi.waitFor(() => expect(page.shown.at(-1)).toBe("Ended"));
    shard.state = "settled, shared listing behind";
    await page.poll();
    await page.poll();
    expect(page.shown.at(-1)).toBe("Ended");
    shard.state = "settled";
    await page.poll();
    await vi.waitFor(() => expect(page.shown.at(-1)).toBe("Settled"));
    expect([...new Set(page.shown)]).toEqual(["Ended", "Settled"]);
    expect(page.reads().directory.data?.games).toEqual([]);
  } finally {
    await page.unmount();
  }
});

it("fails the live and the finished games when their shard cannot be read, never an empty list", async () => {
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  shard.state = "unreadable";
  const page = await mountSeason();
  try {
    await vi.waitFor(() => {
      expect(page.reads().directory.isError).toBe(true);
      expect(page.reads().history.isError).toBe(true);
    });
    expect(page.reads().directory.data).toBeUndefined();
    expect(page.reads().history.data).toBeUndefined();
  } finally {
    await page.unmount();
  }
});
