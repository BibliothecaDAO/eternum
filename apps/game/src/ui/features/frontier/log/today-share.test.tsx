import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { onGameSecond } from "@/testing/chain-clock";

import { dayBounds } from "../hud/day-clock";
import { RECORDED_DAY } from "../rollover/recorded-day-history";
import { words } from "@/ui/design-system/kit/words";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { wordsDrawn } from "@/three/ui/drawn-words";
import { readsSettled } from "@/testing/settles";
import { InGame } from "@/testing/in-game";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";

beforeEach(() => onGameSecond(RECORDED_DAY.openedAt));

/**
 * Today's page of an earlier day, for a player who missed that day's end (owner, 10 Nov 2026: "I didnt get the recap
 * when I opened the page so no share your day"): prod's Frontier game 1 as its Herald held it on day 3, its leading
 * player's day 2 being 35 reveals and 5 sites cleared.
 */
const herald = vi.hoisted(() => ({
  history: [] as Array<{ block_number: number; transaction_index: number; event_index: number; value: object }>,
}));
/** The account signed in on this device; null for a spectator. */
const viewer = vi.hoisted(() => ({ address: null as string | null }));
/** Identity's shared links: the player's link for a day, and the record of its post. */
const shares = vi.hoisted(() => ({
  createShare: vi.fn(async () => "DAY2LINK"),
  sharePosted: vi.fn(async () => {}),
  shareTally: vi.fn(async () => ({
    links: 1,
    posted: 0,
    visits: 0,
    joined: 0,
    activated: 0,
    friendsPaid: 0,
    fragmentsEarned: 0,
  })),
  uploadShareCard: vi.fn(async () => {}),
}));

vi.mock("@/utils/card-image", async (original) => ({
  ...(await original<typeof import("@/utils/card-image")>()),
  cardJpeg: vi.fn(async () => new Blob(["card"], { type: "image/jpeg" })),
  cardFile: vi.fn(async () => new File(["card"], "day-card.png", { type: "image/png" })),
}));
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-in", session: { user: { realmsId: "0xa11ce" } } }),
  notificationOwnerOf: () => null,
  identityClient: shares,
}));
/** The names reader, one object until a name changes, as the real one is. */
const NAMES_READER = vi.hoisted(() => ({ text: () => "", reading: () => ({ state: "waiting", text: "…" }) }));
vi.mock("@/hooks/use-player-profile", () => ({
  usePlayerNames: () => NAMES_READER,
  usePlayerProfile: () => ({ name: null, portrait: null }),
  usePlayerDisplayName: () => "Ashwalker",
  usePlayerName: () => ({ state: "named", text: "Ashwalker", claimed: true }),
}));
vi.mock("@/runtime/world", () => ({ getActiveGame: () => ({ chainId: "0x1" }) }));
vi.mock("@/runtime/world/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/store")>()),
  getActiveGame: () => ({ chainId: "0x1", gameId: 1 }),
}));
vi.mock("@/hooks/store/use-account-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/store/use-account-store")>()),
  useAccountStore: (select: (state: unknown) => unknown) =>
    select({ account: viewer.address ? { address: viewer.address } : null }),
}));
// Opened on day 3, after the player played on in it.
const GAME_WITHOUT_RACE_RULES = new NativeFactStore();
GAME_WITHOUT_RACE_RULES.setSnapshot({ gameId: 1, complete: true, actor: null, timestamp: 0 });
vi.mock("../hud/dock-armies", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hud/dock-armies")>()),
  useDockArmies: () => [],
}));
vi.mock("@bibliothecadao/eternum", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum")>()),
  // Each story's own line is not what these tests read.
  buildStoryEventPresentation: () => ({ title: "A story" }),
  configManager: { getActiveGameId: () => 1 },
  getStructureName: () => ({ name: "Temtinos", originalName: "Temtinos" }),
}));
vi.mock("@bibliothecadao/eternum/game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum/game-client")>()),
  requireShard: () => ({ url: "https://herald.realms.party", chainId: "0x1", worldAddress: "0xabc" }),
  fetchHeraldGameHistory: async (_shard: unknown, _game: number, read: { limit: number; owner?: string }) => {
    const named = read.owner && BigInt(read.owner).toString(16);
    const items = herald.history.filter((event) => !named || JSON.stringify(event.value).includes(named));
    return { items: items.slice(0, read.limit), complete_through_block: 166_316, limit: read.limit, next_cursor: null };
  },
  // Prod's closing ranks: the player led both days.
  fetchHeraldDayRanks: async () => ({ entries: [{ rank: 1, address: RECORDED_DAY.player }] }),
}));

const { buttonSeen, DrawnSheet } = await import("@/testing/frontier/drawn-sheet");
const { FrontierToday } = await import("./frontier-today");
const { cardFile } = vi.mocked(await import("@/utils/card-image"));

const RULES = RECORDED_DAY.calendar as never;
/** The player's realm, as Today is handed it. */
const REALM = { entity_id: 7, owner: BigInt(RECORDED_DAY.player), metadata: { order: 5 } } as never;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  standGameInterfaceInTestPage();
  notifyManager.setNotifyFunction((notify) => act(notify));
  herald.history = RECORDED_DAY.history;
  viewer.address = RECORDED_DAY.player;
  for (const call of Object.values(shares)) call.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  notifyManager.setNotifyFunction((notify) => notify());
});

const buttons = (within: ParentNode = host) => [...within.querySelectorAll<HTMLButtonElement>("button")];

/** Opens Today on day 3 and waits for the player's history to answer. */
const openToday = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <InGame store={GAME_WITHOUT_RACE_RULES}>
        <DrawnSheet place="underBar" />
        <QueryClientProvider client={client}>
          <FrontierToday rules={RULES} realm={REALM} onClose={() => undefined} />
        </QueryClientProvider>
      </InGame>,
    ),
  );
  await readsSettled(client);
  return client;
};

const RECAP = words.today.yesterdaysRecap;

it("opens yesterday's card from Today, as the day-done card does: its card, its post and its link", async () => {
  const client = await openToday();
  await act(async () =>
    buttons()
      .find((button) => button.textContent === RECAP)!
      .click(),
  );
  const sheet = document.body.querySelector("section[aria-label='Share your day']")!;
  await vi.waitFor(() => expect(wordsDrawn(cardFile.mock.lastCall![0])).toContain(`${words.day} 2`));
  expect(shares.createShare).toHaveBeenCalledWith({ kind: "frontier-day", chainId: "0x1", gameId: 1, moment: 2 });

  await readsSettled(client);
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  await act(async () => buttonSeen(sheet, words.share.post)!.click());
  const intent = new URL(String(open.mock.calls[0]![0]));
  expect(intent.searchParams.get("url")).toBe(`${window.location.origin}/s/DAY2LINK?via=x`);
  expect(intent.searchParams.get("text")).toBe("Frontier · Day 2 · #1\n🧭 35 · 🚩 5\n🐺🐺🛡️🌀🛡️🌀🐺");
  open.mockRestore();

  await act(async () =>
    buttons(sheet)
      .find((button) => button.getAttribute("aria-label") === "Close")!
      .click(),
  );
  expect(document.body.querySelector("section[aria-label='Share your day']")).toBeNull();
  expect(host.textContent).toContain("Day 3 of");
});

it("offers no recap when the player did not play yesterday", async () => {
  const day3 = dayBounds(RECORDED_DAY.calendar, RECORDED_DAY.openedAt, 3)!;
  herald.history = RECORDED_DAY.history.filter(({ value }) => {
    const { timestamp } = value as { timestamp?: string };
    return timestamp !== undefined && Number(BigInt(timestamp)) >= day3.start;
  });
  await openToday();
  expect(buttons().some((button) => button.textContent === RECAP)).toBe(false);
});

it("offers a spectator no recap of the watched player's day", async () => {
  viewer.address = null;
  await openToday();
  expect(buttons().some((button) => button.textContent === RECAP)).toBe(false);
});
