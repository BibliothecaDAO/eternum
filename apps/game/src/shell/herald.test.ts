import { SEASON_ONE_ACCOUNT_CLASS_HASH } from "@realms-world/identity/account";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => undefined,
}));
const hashes = vi.hoisted(() => ({ count: 0 }));
vi.mock("@realms-world/identity/account", async (original) => {
  const account = await original<typeof import("@realms-world/identity/account")>();
  return {
    ...account,
    realmsAccountAddress: (...inputs: Parameters<typeof account.realmsAccountAddress>) => {
      hashes.count += 1;
      return account.realmsAccountAddress(...inputs);
    },
  };
});

import { ALDRIC, CORWIN, DAGNA, openChatServer, said } from "@/testing/chat-server";
import { startChat } from "@/testing/chat-window-page";
import { useChatPlayersKnown } from "@/ui/features/social/realtime-chat/hooks/use-chat-players-known";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useStandingPlace } from "@/launcher/standing";
import { useDirectory, fetchDirectories, GUARDIAN_QUERY, realmsPlayerOf } from "./herald";

const requests: string[] = [];
vi.stubGlobal("fetch", async (input: string) => {
  requests.push(input);
  return Response.json({
    shard: {
      url: "https://shard-a.test",
      chainId: "0xa",
      games: [{ game_id: 1, mode: "blitz", status: "Live", player_state: { registered: true } }],
      held_realm_id: null,
      has_home_source: false,
      taken_realm_ids: [],
      fragments: null,
      ancient_seal: false,
    },
  });
});

it("asks our directory for the signed-in player's state on every shard, and for nothing when signed out", async () => {
  // The player is the session's account on our shards, known before any game is joined.
  const guardian = {
    approver: "0x20b94f1f60aabd0d7538bc5d78b95829603d1c969220385992772be5283ca76",
    accountClassHash: SEASON_ONE_ACCOUNT_CLASS_HASH,
  };
  const player = realmsPlayerOf("0x4dcca33a9dcd23f3d11f33c2082297968809f3600f2ea26493e52000233bac8", guardian);
  expect(player).toBe("0x7135b0375449f4d4ba792fb0ed683f501002ec64aa8c742dc90071b5f014992");
  expect(realmsPlayerOf(undefined, guardian)).toBeNull();
  const signedIn = await fetchDirectories(player);
  expect(requests).toEqual([`/api/directory?player=${player}`]);
  expect(signedIn.games.map((game) => [game.chainId, game.game_id, game.player_state?.registered])).toEqual([
    ["0xa", 1, true],
  ]);

  requests.splice(0);
  await fetchDirectories(null);
  expect(requests).toEqual(["/api/directory"]);
});

it("gives each signed-in player and guardian their own account, asked in any order", () => {
  const guardian = {
    approver: "0x20b94f1f60aabd0d7538bc5d78b95829603d1c969220385992772be5283ca76",
    accountClassHash: SEASON_ONE_ACCOUNT_CLASS_HASH,
  };
  const first = "0x4dcca33a9dcd23f3d11f33c2082297968809f3600f2ea26493e52000233bac8";
  const player = "0x7135b0375449f4d4ba792fb0ed683f501002ec64aa8c742dc90071b5f014992";

  expect(realmsPlayerOf(first, guardian)).toBe(player);
  const other = realmsPlayerOf("0x1234", guardian);
  const otherGuardian = realmsPlayerOf(first, { ...guardian, approver: "0x99" });
  expect(new Set([player, other, otherGuardian]).size).toBe(3);
  expect(realmsPlayerOf("0x1234", guardian)).toBe(other);
  expect(realmsPlayerOf(first, guardian)).toBe(player);
});

it("works out each player's account once, however many players a room asks for in turn", () => {
  const guardian = { approver: "0x77", accountClassHash: SEASON_ONE_ACCOUNT_CLASS_HASH };
  const speakers = Array.from({ length: 8 }, (_, index) => `0x${(0x500 + index).toString(16)}`);
  const hashedBefore = hashes.count;

  const rounds = [0, 1, 2].map(() => speakers.map((speaker) => realmsPlayerOf(speaker, guardian)));

  expect(hashes.count - hashedBefore).toBe(8);
  expect(new Set(rounds[0]).size).toBe(8);
  expect(rounds[2]).toEqual(rounds[0]);
});

it("works out each chat player's account as they speak or come online, one at a time, with chat closed", async () => {
  vi.useFakeTimers();
  const server = openChatServer();
  server.room = () => ({
    messages: [
      said("m3", [ALDRIC, "Aldric"], "and at dusk", 3),
      said("m2", [CORWIN, "Corwin"], "at dawn", 2),
      said("m1", [ALDRIC, "Aldric"], "when?", 1),
    ],
    nextCursor: null,
  });
  const client = new QueryClient();
  client.setQueryData(GUARDIAN_QUERY.queryKey, { approver: "0x88", accountClassHash: SEASON_ONE_ACCOUNT_CLASS_HASH });
  const ClosedChat = () => {
    useChatPlayersKnown();
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(ClosedChat))));
  const before = hashes.count;
  await startChat(server);
  expect(hashes.count - before).toBe(0);
  await act(async () => vi.advanceTimersToNextTimer());
  expect(hashes.count - before).toBe(1);
  await act(async () => vi.advanceTimersByTime(20));
  expect(hashes.count - before).toBe(2);
  await server.inbox().receive({
    type: "presence:update",
    player: { playerId: DAGNA, displayName: "Dagna", isOnline: true, isTypingInThreadIds: [] },
  });
  await act(async () => vi.advanceTimersByTime(20));
  expect(hashes.count - before).toBe(3);
  await act(async () => root.unmount());
  server.close();
  vi.useRealTimers();
});

it("shares one directory through a slow opening then polls while Home stands", async () => {
  vi.useFakeTimers();
  const client = new QueryClient();
  const root = createRoot(document.createElement("div"));
  const Reader = () => {
    useDirectory();
    return null;
  };
  const paint = (second: boolean) =>
    act(async () => {
      root.render(
        createElement(QueryClientProvider, { client }, createElement(Reader), second && createElement(Reader)),
      );
    });
  const identity = useIdentitySessionStore.getState();
  const standing = useStandingPlace.getState();
  try {
    useIdentitySessionStore.setState({ status: "anonymous" });
    useStandingPlace.setState({ wanted: "home", opened: false });
    requests.length = 0;
    await paint(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    await paint(true);
    expect(requests.filter((path) => path === "/api/directory")).toEqual(["/api/directory"]);
    await act(async () => useStandingPlace.setState({ opened: true }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(requests.filter((path) => path === "/api/directory")).toEqual(["/api/directory", "/api/directory"]);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    useIdentitySessionStore.setState(identity);
    useStandingPlace.setState(standing);
    vi.useRealTimers();
  }
});
