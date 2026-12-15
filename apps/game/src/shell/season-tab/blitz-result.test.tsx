import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { VICTORY_POINTS_MULTIPLIER } from "@bibliothecadao/types";
import { realmsAccountAddress } from "@realms-world/identity/account";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { words } from "@/ui/design-system/kit/words";

vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => ({ url: "https://herald.test" }),
}));

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { ResultsPage } from "./results-page";

const CHAIN = "0x5245414c4d53";
const REALMS_ID = "0x2";
const GUARDIAN = { accountClassHash: "0x4", approver: "0x3" };
const OWN = realmsAccountAddress(REALMS_ID, GUARDIAN.accountClassHash, GUARDIAN.approver);
const SEATED = ["0xa1", OWN, "0xc3"];
const shown = { status: "Settled", points: {} as Record<string, bigint> };

const directory = () => ({
  shard: {
    url: "https://herald.test",
    chainId: CHAIN,
    manifest: null,
    games: [
      {
        game_id: 10,
        mode: "blitz",
        status: shown.status,
        clock: { start_settling_at: 0, start_main_at: 300, end_at: 3900, scheduled_end_at: 3900 },
      },
    ],
  },
});

const rows = (values: object[]) => values.map((value, index) => ({ key: String(index), value }));
const snapshot = () => ({
  game_id: "10",
  confirmed_block: 1,
  models: [
    { model: "PlayerEntry", rows: rows(SEATED.map((player) => ({ game_id: "0xa", owner: player, player }))) },
    {
      model: "BlitzPoints",
      rows: rows(
        Object.entries(shown.points).map(([player, points]) => ({
          game_id: "0xa",
          player,
          points: `0x${points.toString(16)}`,
        })),
      ),
    },
  ],
});

let unmount: (() => Promise<void>) | null = null;

beforeEach(() => {
  shown.status = "Settled";
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: REALMS_ID },
      user: { id: REALMS_ID, realmsId: REALMS_ID, address: null, name: "player", email: "player@test" },
    },
  });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const answers: Record<string, () => object> = {
      "/api/directory": directory,
      "/api/directory/history": () => ({ games: [], next: null, failures: [] }),
      "/api/guardian": () => GUARDIAN,
      "/games/10/snapshot": snapshot,
    };
    return Response.json(answers[pathname]?.() ?? { profiles: {} });
  });
});

afterEach(async () => {
  await unmount?.();
  vi.unstubAllGlobals();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const open = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[`/results/${CHAIN}-10`]}>
          <Routes>
            <Route path="/results/:id" element={<ResultsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  unmount = () => act(async () => root.unmount());
  return container;
};

const board = (container: HTMLElement) =>
  [...container.querySelectorAll("li")].map((row) => ({
    own: row.hasAttribute("data-own"),
    points: row.querySelector(`[title="${words.result.points}"]`)?.textContent,
    rank: row.textContent?.match(/^\d+/)?.[0],
  }));

it("ranks every seated player of a settled match by points, equal points on one rank, the player's own row lit", async () => {
  const unit = BigInt(VICTORY_POINTS_MULTIPLIER);
  shown.points = { "0xa1": 250n * unit, [OWN]: 1_255n * unit };
  const container = await open();
  await vi.waitFor(() =>
    expect(board(container)).toEqual([
      { rank: "1", points: `1,255 ${words.result.points}`, own: true },
      { rank: "2", points: `250 ${words.result.points}`, own: false },
      { rank: "3", points: `0 ${words.result.points}`, own: false },
    ]),
  );
  await unmount?.();
  shown.points = { "0xa1": 5n * unit, [OWN]: 5n * unit };
  const tied = await open();
  await vi.waitFor(() => expect(board(tied).map(({ rank }) => rank)).toEqual(["1", "1", "3"]));
});

it("gives no medal to a player who scored nothing, though all share the first rank", async () => {
  shown.points = {};
  const container = await open();
  await vi.waitFor(() => expect(board(container).map(({ rank }) => rank)).toEqual(["1", "1", "1"]));
  expect(container.querySelectorAll("[data-medal]")).toHaveLength(0);
});

it("waits for an ended match to settle, as its last points are paid then", async () => {
  shown.status = "Ended";
  const container = await open();
  await vi.waitFor(() => expect(container.textContent).toContain(words.result.counting));
  expect(board(container)).toEqual([]);
});
