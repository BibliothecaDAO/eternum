import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { ordersOfAspect } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  settled: false,
  entryLoading: false,
  /** What each founding asked the chain for: settle_season's props, the signer left out. */
  founded: [] as { order?: number; selectedRealm?: number }[],
  refused: false,
  closed: false,
  navigate: vi.fn(),
  milestone: vi.fn(),
  entry: {
    game_id: 8,
    name: "frontier",
    mode: "frontier",
    dev_mode_on: false,
    clock: { start_settling_at: 1, start_main_at: 1, scheduled_end_at: 9999999999, end_at: 9999999999 },
    aspect_members: undefined as Record<number, number> | undefined,
  },
}));
const chainAnswer = vi.hoisted(() => (hash: string) => {
  if (state.refused) return { hash, block: 3, status: "REJECTED", revertReason: "realm already settled" };
  state.settled = true;
  return { hash, block: 3, status: "SUCCEEDED" };
});
vi.mock("react-router-dom", async (original) => ({
  ...(await original<typeof import("react-router-dom")>()),
  useNavigate: () => state.navigate,
}));
vi.mock("@/hooks/context/identity-session", async (original) => {
  const identity = await original<typeof import("@/hooks/context/identity-session")>();
  return { ...identity, useIdentitySession: () => identity.useIdentitySessionStore() };
});
vi.mock("@/hooks/use-game-entry", () => ({
  useGameEntry: () => ({ data: state.entryLoading ? undefined : state.entry, error: null }),
}));
vi.mock("@/runtime/world/herald-pre-session-reader", () => ({
  fetchSettlementSnapshot: async () => ({
    heldRealmId: null,
    hasSettlementRecord: state.settled,
    hasSettledStructure: state.settled,
    settledCount: state.settled ? 1 : 0,
  }),
}));
// The indexer answers a moment after the founding, as it does live: the page draws what each read learns meanwhile.
vi.mock("./selected-world-entity-wait", () => ({
  waitForSelectedWorldEntityState: async ({ read }: { read: () => Promise<unknown> }) => {
    const observation = await read();
    await new Promise((indexed) => setTimeout(indexed, 50));
    return observation;
  },
  isSelectedWorldEntityWaitAborted: () => false,
}));
vi.mock("@/init/bootstrap", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/init/bootstrap")>()),
  attachGameClient: async () => ({
    shard: { worldAddress: "0x1ab" },
    setup: {
      network: { provider: { provider: {} } },
      systemCalls: {
        settle_season: async ({ order, selectedRealm }: { order?: number; selectedRealm?: number }) => {
          state.founded.push({ order, selectedRealm });
          return { transaction_hash: "0xf" };
        },
      },
    },
    waitForAction: async (hash: string) => {
      if (state.closed) throw new Error("Game client disposed");
      return chainAnswer(hash);
    },
  }),
}));
vi.mock("@bibliothecadao/eternum/game-client", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/eternum/game-client")>()),
  waitForConfirmedActionReceipt: async (_provider: unknown, _world: string, hash: string) => chainAnswer(hash),
}));
vi.mock("@/ui/layouts/game-entry-timeline", () => ({ markGameEntryMilestone: state.milestone }));

import { useAccountStore } from "@/hooks/store/use-account-store";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { ActionNotAppliedError } from "@/sync/action-outcome";
import { GameEntryModal } from "./game-entry-modal";
import { ASPECT_STEP_WORDS, COUNTDOWN_WORDS } from "@/ui/design-system/kit/words";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  state.refused = false;
  state.closed = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
/** Opens the entry for a Frontier account with nothing to choose; returns its page and a way to close it. */
const openEntry = async (entryIntent: "play" | "settle") => {
  state.navigate.mockClear();
  state.milestone.mockClear();
  useAccountStore.setState({ account: { address: "0x111" } as never });
  // An account with no linked wallet and no ticket: nothing to choose, so its free home is created without a press.
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: "u" },
      user: { id: "u", realmsId: "0x2", address: null, name: "u", email: "u@test" },
    } as never,
  });
  // The relay registers the home's source before founding: this account names no Realm and holds no ticket.
  vi.stubGlobal("fetch", async () => Response.json({}));
  const host = document.createElement("div");
  const root = createRoot(host);
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={query}>
        <MemoryRouter>
          <GameEntryModal isOpen game={{ chainId: "0xa1", gameId: 8 }} entryIntent={entryIntent} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await act(async () => vi.advanceTimersByTimeAsync(0));
  await act(async () => vi.advanceTimersByTimeAsync(100));
  return {
    host,
    close: async () => {
      await act(async () => root.unmount());
      query.clear();
    },
  };
};

const enteredAt = () => String(state.navigate.mock.calls[0]?.[0]);

it.each(["play", "settle"] as const)(
  "enters once after founding for %s intent, on the world map, with no delayed navigation after unmount",
  async (entryIntent) => {
    state.settled = false;
    const { host, close } = await openEntry(entryIntent);
    try {
      expect([...host.querySelectorAll("button")].some((button) => button.textContent === COUNTDOWN_WORDS.create)).toBe(
        false,
      );
      expect(state.navigate).toHaveBeenCalledTimes(1);
      expect(enteredAt()).toBe("/g/0xa1/8/map");
      expect(state.milestone.mock.calls.filter(([name]) => name === "enter-game-started")).toHaveLength(1);
    } finally {
      await close();
    }
    await act(async () => vi.advanceTimersByTimeAsync(1001));
    expect(state.navigate).toHaveBeenCalledTimes(1);
  },
);

it("founds a home whose game client closed before its answer by the confirmed receipt, and enters the map", async () => {
  state.settled = false;
  state.closed = true;
  const { host, close } = await openEntry("settle");
  try {
    expect(state.settled).toBe(true);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(enteredAt()).toBe("/g/0xa1/8/map");
  } finally {
    await close();
  }
});

it("shows a founding the game refused as failed and stays off the map", async () => {
  state.settled = false;
  state.refused = true;
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const { host, close } = await openEntry("settle");
  try {
    expect(host.textContent).toContain(new ActionNotAppliedError("realm already settled").message);
    expect(state.navigate).not.toHaveBeenCalled();
  } finally {
    await close();
    errors.mockRestore();
  }
});

it("opens a returning player's session on the map", async () => {
  state.settled = true;
  const { close } = await openEntry("play");
  try {
    expect(state.navigate).toHaveBeenCalledTimes(1);
    expect(enteredAt()).toBe("/g/0xa1/8/map");
  } finally {
    await close();
  }
});

it("asks a Season 1 free home for its Aspect, then its Order, and confirms with Create your Realm onto the map", async () => {
  state.settled = false;
  state.founded = [];
  const joined = vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
  const kept = vi.spyOn(identityClient, "getOrderIntent").mockResolvedValue({ order: null, members: {} });
  state.entry = { ...state.entry, aspect_members: { 1: 12, 2: 9, 3: 0, 4: 31 } };
  const { host, close } = await openEntry("settle");
  try {
    await act(async () => vi.advanceTimersByTimeAsync(100));
    const cards = [...host.querySelectorAll<HTMLButtonElement>(".app-aspect-card")];
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Join Prowess",
      "Join Luminary",
      "Join Havoc",
      "Join Insight",
    ]);
    expect(cards.map((card) => card.querySelector(".aspect-picker__members")?.textContent)).toEqual([
      ASPECT_STEP_WORDS.members(12),
      ASPECT_STEP_WORDS.members(9),
      ASPECT_STEP_WORDS.members(0),
      ASPECT_STEP_WORDS.members(31),
    ]);
    expect(state.founded).toEqual([]);
    expect(state.navigate).not.toHaveBeenCalled();
    const createButton = () =>
      [...host.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === COUNTDOWN_WORDS.create,
      );
    expect(createButton()?.disabled).toBe(true);

    await act(async () => cards[2]!.click());
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(state.founded).toEqual([]);
    expect(createButton()?.disabled).toBe(true);
    const havoc = ordersOfAspect(3);
    const orderButtons = [...host.querySelectorAll<HTMLButtonElement>(".aspect-picker__order")];
    expect(orderButtons.map((button) => Number(button.dataset.order))).toEqual(havoc.map(({ orderId }) => orderId));
    await act(async () => orderButtons[2]!.click());
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(orderButtons[2]!.getAttribute("aria-pressed")).toBe("true");
    expect(state.founded).toEqual([]);
    expect(createButton()?.disabled).toBe(false);

    await act(async () => createButton()!.click());
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(state.founded).toEqual([{ order: havoc[2]!.orderId, selectedRealm: undefined }]);
    expect(state.navigate).toHaveBeenCalledTimes(1);
    expect(enteredAt()).toBe("/g/0xa1/8/map");
  } finally {
    await close();
    joined.mockRestore();
    kept.mockRestore();
    state.entry = { ...state.entry, aspect_members: undefined };
  }
});

it("waits for the game preset without inventing a preset or founding a home", async () => {
  state.entryLoading = true;
  state.settled = false;
  state.founded = [];
  const errors = vi.spyOn(console, "error");
  const { close } = await openEntry("play");
  try {
    expect(state.founded).toEqual([]);
    expect(state.navigate).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
  } finally {
    await close();
    errors.mockRestore();
    state.entryLoading = false;
  }
});
