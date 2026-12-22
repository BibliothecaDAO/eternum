import { SEASON_ONE_PLAYERS_PATH } from "@realms-world/identity";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { appQueryClient } from "@/runtime/query-client";

import { useOwnSeasonOne, useSeasonOne } from "./herald";
import { seasonRealm } from "./season-pick";

const REALMS_ID = "0x2";
const names = { answer: () => new Response(null, { status: 404 }) };
const board = { opened: 0 };
let page: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  board.opened = 0;
  appQueryClient.clear();
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: REALMS_ID },
      user: { id: REALMS_ID, realmsId: REALMS_ID, address: null, name: "player", email: "player@test" },
    },
  });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    if (pathname !== SEASON_ONE_PLAYERS_PATH) return new Response(null, { status: 404 });
    return names.answer();
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const Board = () => {
  const own = seasonRealm(useSeasonOne());
  useEffect(() => {
    board.opened += 1;
  }, []);
  return <p>{own ? `realm ${own.entity_id}` : "board"}</p>;
};

const Results = () => (useOwnSeasonOne() ? <Board /> : null);

const openResults = async () => {
  page = document.createElement("div");
  root = createRoot(page);
  await act(async () =>
    root.render(
      <QueryClientProvider client={appQueryClient}>
        <Results />
      </QueryClientProvider>,
    ),
  );
};

const pass = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));

it("opens Season 1's results once and keeps them open when the players' names do not answer", async () => {
  names.answer = () => new Response(null, { status: 404 });
  await openResults();
  await pass(5_000);
  expect(page.textContent).toBe("board");
  await pass(30_000);
  expect(page.textContent).toBe("board");
  expect(board.opened).toBe(1);
});

it("opens Season 1's results with the player's own realm once their row is read", async () => {
  names.answer = () => Response.json({ profiles: {}, own: 2 });
  await openResults();
  await pass(1_000);
  await pass(1_000);
  expect(page.textContent).toBe("realm 2");
  expect(board.opened).toBe(1);
});
