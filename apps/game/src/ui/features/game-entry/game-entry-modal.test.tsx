// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canonicalRealm, getBlockTimestamp } from "@bibliothecadao/eternum";
import { IdentityRequestError } from "@realms-world/identity";
import { aspectName, orders, ordersOfAspect, type AspectId } from "@bibliothecadao/types";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";

const settlement = vi.hoisted(() => ({
  settled: false,
  mode: "frontier" as "frontier" | "blitz",
  startedAgo: 60,
  aspects: false,
  heldRealmId: null as number | null,
  taken: [] as number[],
  calls: [] as unknown[],
  order: [] as string[],
  failSettle: null as Error | null,
  settleHeld: null as Promise<void> | null,
}));

const GAME = { chainId: "0x5245414c4d53", gameId: 8 };
const FOUNDED_HOME = "orh Kulh";
const HELD_REALMS = "/api/value/held-realms";

vi.mock("@/hooks/context/identity-session", async (original) => {
  const identity = await original<typeof import("@/hooks/context/identity-session")>();
  return { ...identity, useIdentitySession: () => identity.useIdentitySessionStore() };
});
vi.mock("@/hooks/use-game-entry", () => ({
  useGameEntry: () => {
    const start = Math.floor(Date.now() / 1000) - settlement.startedAgo;
    const entry = {
      game_id: GAME.gameId,
      name: "frontier-staging",
      mode: settlement.mode,
      dev_mode_on: false,
      quest_bonus_percent: 50,
      aspect_members: settlement.aspects ? { 1: 0, 2: 0, 3: 0, 4: 0 } : null,
      player_state: {
        registered: settlement.settled,
        structures: settlement.settled
          ? [{ entity_id: 7, category: 1, realm_id: 3098, level: 2, name: FOUNDED_HOME }]
          : [],
      },
      clock: {
        start_settling_at: start,
        start_main_at: start,
        scheduled_end_at: start + 3_660,
        end_at: start + 3_660,
      },
    };
    return { data: entry, error: null };
  },
}));
vi.mock("@/runtime/world/herald-pre-session-reader", () => ({
  fetchSettlementSnapshot: async () => ({
    heldRealmId: settlement.heldRealmId,
    takenRealmIds: settlement.taken,
    hasSettlementRecord: settlement.settled,
    hasSettledStructure: settlement.settled,
    settledCount: settlement.settled ? 1 : 0,
  }),
}));

vi.mock("@/services/game-command", () => ({
  submitGameCommand: async (_context: unknown, submit: (client: unknown) => Promise<unknown>) => {
    const result = await submit({
      setup: {
        systemCalls: {
          settle_season: async (props: unknown) => {
            settlement.order.push("settle");
            settlement.calls.push(props);
            if (settlement.failSettle) throw settlement.failSettle;
            await settlement.settleHeld;
            settlement.settled = true;
            return { transaction_hash: "0xabc" };
          },
        },
      },
    });
    return result;
  },
}));
vi.mock("@/shell/value/lords-balance-pill", () => ({ LordsBalancePill: () => null }));
vi.mock("@/shell/value/own-seal", () => ({ useOwnSealHeld: () => false }));
vi.mock("./selected-world-entity-wait", () => ({
  isSelectedWorldEntityWaitAborted: () => false,
  waitForSelectedWorldEntityState: async (input: { read: () => Promise<unknown> }) => input.read(),
}));
import { useAccountStore } from "@/hooks/store/use-account-store";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { setViewportWidth } from "@/shell/frame/test-viewport";
import { readsSettled } from "@/testing/settles";
import { GameEntryModal } from "./game-entry-modal";
import type { Session } from "@realms-world/identity";
import { words } from "@/ui/design-system/kit/words";

/** A signed-in Realms account whose linked wallet is `address` (null: none linked). */
const signedIn = (realmsId: string, address: string | null): Session => ({
  session: { id: `session-${realmsId}`, expiresAt: "2099-01-01T00:00:00Z", userId: realmsId },
  user: { id: realmsId, realmsId, address, name: realmsId, email: `${realmsId}@test` },
});

const ASPECT_INVITE_UNREAD = words.aspectStep.inviteUnread;
const keptOrder = { order: null as number | null };
beforeEach(() => {
  vi.spyOn(identityClient, "getOrderIntent").mockImplementation(async () => ({ order: keptOrder.order, members: {} }));
  vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(null);
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
});

afterEach(() => {
  keptOrder.order = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  settlement.settled = false;
  settlement.mode = "frontier";
  settlement.startedAgo = 60;
  settlement.aspects = false;
  settlement.heldRealmId = null;
  settlement.taken = [];
  settlement.calls = [];
  settlement.order = [];
  settlement.failSettle = null;
  settlement.settleHeld = null;
  useAccountStore.setState({ account: null });
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const Address = () => {
  const { pathname, search } = useLocation();
  return <p data-address={`${pathname}${search}`} />;
};

/** The entry modal on its game, with Settings beside it for the wallet link's detour. */
const openEntry = async () => {
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <QueryClientProvider client={query}>
        <MemoryRouter initialEntries={["/play/frontier"]}>
          <Address />
          <Routes>
            <Route path="/profile/settings" element={<p>Settings page</p>} />
            <Route path="*" element={<GameEntryModal isOpen game={GAME} />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  /** The home the step stands on: the large card's name. */
  const featured = () => host.querySelector(".home-picker__featured h3")?.textContent ?? null;
  /** The strip's choices by name, the picked one marked with a star. */
  const strip = () =>
    [...host.querySelectorAll(".home-picker__strip .home-picker__choice")].map(
      (choice) => `${choice.getAttribute("aria-label")}${choice.getAttribute("aria-pressed") === "true" ? " *" : ""}`,
    );
  /**
   * Clicks a control once a player could: on screen and enabled. A disabled button ignores the click, and the step
   * turns Create your realm on a render after it names the home, so a click on the first sign would do nothing.
   */
  const click = async (find: () => HTMLButtonElement | null | undefined) => {
    const control = await vi.waitFor(() => {
      const found = find();
      expect(found?.disabled).toBe(false);
      return found!;
    });
    await act(async () => control.click());
  };
  const pick = async (label: string) =>
    click(() => host.querySelector<HTMLButtonElement>(`.home-picker__choice[aria-label="${label}"]`));
  const press = async (text: string) =>
    click(() => [...host.querySelectorAll("button")].find((button) => button.textContent === text));
  const close = async () => {
    await act(async () => root.unmount());
    query.clear();
  };
  const found = () =>
    [...host.querySelectorAll("button")].find((button) => button.textContent === words.countdown.create)!;
  /** The tiles wearing the chosen mark (its check), by name. */
  const checked = () =>
    [...host.querySelectorAll(".home-picker__choice")]
      .filter((choice) => choice.querySelector(".home-picker__check"))
      .map((choice) => choice.getAttribute("aria-label"));
  /** The holdings asked again, as a later read of the step does (a refetch, a remount). */
  const askHoldingsAgain = async () => act(async () => query.invalidateQueries({ queryKey: ["held-realms"] }));
  const address = () => host.querySelector<HTMLElement>("[data-address]")!.dataset.address;
  return { host, query, address, featured, strip, checked, pick, press, found, askHoldingsAgain, close };
};

it("renders spectator entry before any head without reading the chain clock", async () => {
  useChainTimeStore.setState({ nowMs: null });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <GameEntryModal isOpen game={GAME} isSpectateMode />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  try {
    expect(container.querySelector("[aria-label='Entering the game']")).not.toBeNull();
    expect(useChainTimeStore.getState().nowMs).toBeNull();
    expect(() => getBlockTimestamp()).toThrow("Chain time is not known yet");
  } finally {
    await act(async () => root.unmount());
  }
});

/** Held Realms as the relay answers them: their numbers, and each one with the index's map of it. */
const held = (...realmIds: number[]) =>
  Response.json({
    realms: realmIds,
    held: realmIds.map((realmId) => ({ realmId, map: `https://index.test/maps/${realmId}.svg` })),
  });
/** A held Realm's choice as the step names it: its number and its name. */
const realmChoice = (realmId: number) => `${realmId} · ${canonicalRealm(realmId)!.name}`;
const name = (realmId: number) => canonicalRealm(realmId)!.name;
/** The relay answers held Realms from `holdings`, and records every home source registered. */
const relay = (holdings: () => Response) => {
  const registered: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === HELD_REALMS) return holdings();
    settlement.order.push("register");
    registered.push(JSON.parse(String(init.body)));
    return Response.json({});
  });
  return registered;
};
const signIn = (address: string | null) => {
  useAccountStore.setState({ account: { address: "0x123" } as never });
  useIdentitySessionStore.setState({ status: "signed-in", session: signedIn("0x2", address) });
};

it("starts a holder on their first Realm, wonders first, and founds with it", async () => {
  setViewportWidth(1440);
  signIn("0x456");
  const registered = relay(() => held(3, 538));
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
    expect(entry.strip()).toEqual([`${realmChoice(538)} *`, realmChoice(3)]);
    expect(entry.host.textContent).toContain("The Glowing Geyser");
    expect(entry.host.textContent).toContain(words.homeStep.questBonus(50));
    expect(entry.host.querySelector('input[aria-label="Realm number"]')).toBeNull();
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(settlement.settled).toBe(true));
    expect(registered).toEqual([{ gameId: 8, realmId: 538 }]);
  } finally {
    await entry.close();
  }
});

it("lets a refused Realm claimant found with another Realm", async () => {
  setViewportWidth(1440);
  signIn("0x456");
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === HELD_REALMS) return held(711, 712);
    const { realmId } = JSON.parse(String(init.body));
    sent.push(realmId);
    return realmId === 711
      ? Response.json({ error: "realm_registration_refused" }, { status: 409 })
      : Response.json({ realmId });
  });
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.strip()).toHaveLength(2));
    await entry.pick(realmChoice(711));
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(entry.host.textContent).toContain("This Realm cannot create your home."));
    expect(settlement.calls).toEqual([]);
    await entry.pick(realmChoice(712));
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(settlement.settled).toBe(true));
    expect(sent).toEqual([711, 712]);
  } finally {
    await entry.close();
  }
});

it("shows each account its own Realms in the same tab, and lets a pick of another wallet go to the new first Realm", async () => {
  setViewportWidth(1440);
  signIn("0x456");
  /** The relay answers for whichever account the session cookie names, by its linked wallet. */
  const holdings: Record<string, number[]> = { "0x456": [711, 712], "0x789": [934], "0xabc": [12] };
  const asked: string[] = [];
  const registered = relay(() => {
    const wallet = useIdentitySessionStore.getState().session!.user.address!;
    asked.push(wallet);
    return held(...holdings[wallet]!);
  });
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.strip()).toHaveLength(2));
    await entry.pick(realmChoice(712));
    expect(entry.featured()).toBe(name(712));
    await act(async () => useIdentitySessionStore.setState({ session: signedIn("0x3", "0x789") }));
    await vi.waitFor(() => expect(entry.featured()).toBe(name(934)));
    await act(async () => useIdentitySessionStore.setState({ session: signedIn("0x3", "0xabc") }));
    await vi.waitFor(() => expect(entry.featured()).toBe(name(12)));
    expect(asked).toEqual(["0x456", "0x789", "0xabc"]);
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(settlement.settled).toBe(true));
    expect(registered).toEqual([{ gameId: 8, realmId: 12 }]);
  } finally {
    await entry.close();
  }
});

it.each([
  { holds: "no linked wallet", wallet: null },
  { holds: "a wallet holding no Realm", wallet: "0x456" },
])("creates the realm of an account holding $holds without asking: nothing to choose", async ({ wallet }) => {
  signIn(wallet);
  const asked: string[] = [];
  const registered: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(url);
    if (url === HELD_REALMS) return held();
    settlement.order.push("register");
    registered.push(JSON.parse(String(init.body)));
    return Response.json({});
  });
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(settlement.order).toEqual(["settle"]));
    expect(registered).toEqual([]);
    expect(asked.includes(HELD_REALMS)).toBe(wallet !== null);
    // No picker and no press: the step never asked.
    expect(entry.featured()).toBeNull();
    expect(entry.host.textContent).not.toContain(words.countdown.create);
  } finally {
    await entry.close();
  }
});

it("asks with the failure said when a realm created without asking is refused, and tries no more by itself", async () => {
  signIn(null);
  let tries = 0;
  vi.stubGlobal("fetch", async () => {
    tries += 1;
    return Response.json({});
  });
  settlement.failSettle = new Error("Settlement rejected.");
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.featured()).toBe("A free home"));
    expect(entry.host.textContent).toContain("Settlement rejected.");
    expect(entry.found().disabled).toBe(false);
    expect(tries).toBe(0);
    expect(settlement.calls).toHaveLength(1);
  } finally {
    await entry.close();
  }
});

it.each([{ width: 1440 }, { width: 390 }])(
  "founds nothing while the Realms cannot be read, then founds the Realm once Try again answers ($width px)",
  async ({ width }) => {
    setViewportWidth(width);
    signIn("0x456");
    let up = false;
    const registered = relay(() =>
      up ? held(711) : Response.json({ error: "realm_holdings_unavailable" }, { status: 503 }),
    );
    const entry = await openEntry();
    try {
      const notice = words.heldRealmsUnreadable;
      await vi.waitFor(() => expect(entry.host.textContent).toContain(notice));
      // No home is offered around the failed read: neither a free home nor a lesser default, and nothing founds.
      expect(entry.featured()).toBeNull();
      expect(entry.found().disabled).toBe(true);
      expect(entry.host.querySelector('input[aria-label="Realm number"]')).toBeNull();
      await act(async () => entry.found().click());
      expect([registered, settlement.calls]).toEqual([[], []]);
      up = true;
      await entry.press("Try again");
      await vi.waitFor(() => expect(entry.featured()).toBe(name(711)));
      expect(entry.host.textContent).not.toContain(notice);
      await entry.press(words.countdown.create);
      await vi.waitFor(() => expect(settlement.settled).toBe(true));
      expect(registered).toEqual([{ gameId: 8, realmId: 711 }]);
    } finally {
      await entry.close();
    }
  },
);

it("waits to found until it knows what the account holds, then shows their Realm at once, never a free home first", async () => {
  signIn("0x456");
  let answer: (response: Response) => void = () => undefined;
  const registered = relay(() => new Promise<Response>((resolve) => (answer = resolve)) as never);
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.host.querySelector(".home-picker__waiting")).not.toBeNull());
    // The step says what it waits for; Found is faint, not busy.
    expect(entry.host.querySelector('.home-picker__waiting [role="status"]')?.textContent).toBe(words.homeStep.loading);
    expect(entry.found().disabled).toBe(true);
    expect(entry.found().getAttribute("aria-busy")).toBeNull();
    const drawn: string[] = [];
    const watch = new MutationObserver((records) =>
      records.forEach((record) => record.addedNodes.forEach((node) => drawn.push(node.textContent ?? ""))),
    );
    watch.observe(entry.host, { childList: true, subtree: true });
    await act(async () => answer(held(711)));
    await vi.waitFor(() => expect(entry.featured()).toBe(name(711)));
    watch.disconnect();
    expect(drawn.some((text) => text.includes(words.homeStep.freeHome))).toBe(false);
    expect(entry.found().disabled).toBe(false);
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(settlement.settled).toBe(true));
    expect(registered).toEqual([{ gameId: 8, realmId: 711 }]);
  } finally {
    await entry.close();
  }
});

it("spins while the realm is founded and says so, at full strength, until the founding answers", async () => {
  signIn("0x456");
  // The relay holds its answer to the home's registration, the founding's first leg, with the step still on screen.
  const registered: unknown[] = [];
  let answer: () => void = () => undefined;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === HELD_REALMS) return held(711);
    registered.push(JSON.parse(String(init.body)));
    await new Promise<void>((resolve) => (answer = resolve));
    return Response.json({});
  });
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.featured()).toBe(name(711)));
    await entry.press(words.countdown.create);
    const founding = await vi.waitFor(() => {
      const button = [...entry.host.querySelectorAll("button")].find(
        (candidate) => candidate.textContent === words.homeStep.founding,
      );
      expect(button?.getAttribute("aria-busy")).toBe("true");
      return button!;
    });
    expect(founding.querySelector(".ui-spinner")).not.toBeNull();
    await vi.waitFor(() => expect(registered).toEqual([{ gameId: 8, realmId: 711 }]));
    await act(async () => answer());
    await vi.waitFor(() => expect(settlement.settled).toBe(true));
  } finally {
    await entry.close();
  }
});

it.each([
  { width: 1440, strip: 3 },
  { width: 390, strip: 2 },
])(
  "serves a holder of 61 Realms at $width px: a strip of $strip, then All with search and lazy maps",
  async ({ width, strip }) => {
    setViewportWidth(width);
    signIn("0x456");
    const many = [...Array.from({ length: 60 }, (_, index) => index + 1), 538];
    const registered = relay(() => held(...many));
    const entry = await openEntry();
    try {
      await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
      expect(entry.strip()).toHaveLength(strip);
      // A Wonder's tile wears the chosen mark too.
      expect(entry.checked()).toEqual([realmChoice(538)]);
      await entry.press(`All ${many.length}`);
      const grid = () => [...entry.host.querySelectorAll(".home-picker__grid .home-picker__choice")];
      expect(grid()).toHaveLength(many.length);
      expect(grid()[0]!.getAttribute("aria-label")).toBe(realmChoice(538));
      // Only the chosen home's map loads at once; every card's waits until it nears the screen.
      expect(
        [...entry.host.querySelectorAll(".home-picker__grid .home-art__map")].every(
          (map) => map.getAttribute("loading") === "lazy",
        ),
      ).toBe(true);
      expect(entry.host.querySelector(".home-picker__featured .home-art__map")?.getAttribute("loading")).toBe("eager");
      const search = entry.host.querySelector<HTMLInputElement>(".home-picker__search input")!;
      const type = async (text: string) =>
        act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, text);
          search.dispatchEvent(new Event("input", { bubbles: true }));
        });
      await type("zzzz");
      expect(entry.host.textContent).toContain(words.homeStep.noMatch);
      await type("42");
      expect(grid().map((choice) => choice.getAttribute("aria-label"))).toEqual([realmChoice(42)]);
      await type(name(17).slice(0, 5));
      expect(grid().map((choice) => choice.getAttribute("aria-label"))).toContain(realmChoice(17));
      await entry.pick(realmChoice(17));
      expect(entry.featured()).toBe(name(17));
      expect(grid()).toHaveLength(0);
      await entry.press(words.countdown.create);
      await vi.waitFor(() => expect(settlement.settled).toBe(true));
      expect(registered).toEqual([{ gameId: 8, realmId: 17 }]);
    } finally {
      await entry.close();
    }
  },
);

it("keeps the Realm already registered for this game, shown alone and locked, whatever the holdings then say", async () => {
  settlement.heldRealmId = 711;
  signIn("0x456");
  const registered = relay(() => held(3));
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.featured()).toBe(name(711)));
    expect(entry.host.textContent).toContain(words.homeStep.registered);
    expect(entry.strip()).toEqual([]);
    await act(async () => useIdentitySessionStore.setState({ session: signedIn("0x2", null) }));
    await entry.askHoldingsAgain();
    expect(entry.featured()).toBe(name(711));
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(settlement.settled).toBe(true));
    expect(registered).toEqual([]);
    expect(settlement.order).toEqual(["settle"]);
  } finally {
    await entry.close();
  }
});

it("names no realm while the home is founded, and then the founded home by its own name, never the Realm it was founded with", async () => {
  settlement.heldRealmId = 711;
  signIn("0x456");
  relay(() => held(3));
  const entry = await openEntry();
  const headings = new Set<string>();
  const observer = new MutationObserver(() => {
    for (const heading of entry.host.querySelectorAll("h1")) headings.add(heading.textContent ?? "");
  });
  observer.observe(entry.host, { subtree: true, childList: true, characterData: true });
  try {
    await vi.waitFor(() => expect(entry.featured()).toBe(name(711)));
    let found = () => {};
    settlement.settleHeld = new Promise((resolve) => (found = resolve));
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(settlement.calls).toHaveLength(1));
    await act(async () => {});
    await act(async () => found());
    await vi.waitFor(() =>
      expect(entry.host.querySelector("h1")?.textContent).toBe(words.doorway.enteringRealm(FOUNDED_HOME)),
    );
    expect([...headings]).toEqual([words.doorway.enteringRealm(FOUNDED_HOME)]);
  } finally {
    observer.disconnect();
    await entry.close();
  }
});

it("marks a Realm already used in the game Taken, starts on another and founds with that one", async () => {
  settlement.taken = [711];
  signIn("0x456");
  const registered = relay(() => held(711, 712));
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.featured()).toBe(name(712)));
    const taken = [...entry.host.querySelectorAll("button")].find(
      (button) => button.getAttribute("aria-label") === realmChoice(711),
    );
    expect(taken?.disabled).toBe(true);
    expect(taken?.textContent).toContain(words.homeStep.taken);
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(settlement.settled).toBe(true));
    expect(registered).toEqual([{ gameId: 8, realmId: 712 }]);
  } finally {
    await entry.close();
  }
});

it("takes a founded home straight to the map, offering none of the Realms its wallet holds", async () => {
  for (const realms of [[711], [538], [711, 712]]) {
    settlement.settled = true;
    signIn("0x456");
    const registered = relay(() => held(...realms));
    const entry = await openEntry();
    try {
      await vi.waitFor(() => expect(entry.host.textContent).toContain(words.doorway.map));
      expect(entry.host.querySelector("[data-home-picker]")).toBeNull();
      expect(registered).toEqual([]);
      expect(settlement.calls).toEqual([]);
    } finally {
      await entry.close();
    }
  }
});

describe("a friend's Aspect invite at a Season 1 home's founding", () => {
  const invite = (game: { chainId: string; gameId: number }, kind: "aspect" | "frontier-day" = "aspect") => ({
    kind,
    chainId: game.chainId,
    gameId: game.gameId,
    moment: 2,
    name: "Linden",
  });
  const seasonOneHome = (joined: ReturnType<typeof invite> | null) => {
    settlement.aspects = true;
    signIn(null);
    relay(() => held());
    return vi.spyOn(identityClient, "joinedShare").mockResolvedValue(joined);
  };
  const cards = (host: HTMLElement) =>
    [...host.querySelectorAll<HTMLButtonElement>(".app-aspect-card")].map((card) => ({
      label: card.getAttribute("aria-label"),
      invite: card.querySelector("[data-aspect-invited]")?.textContent ?? null,
    }));
  const join = async (host: HTMLElement, aspect: string) => {
    const open = (selector: string) =>
      vi.waitFor(() => {
        const found = host.querySelector<HTMLButtonElement>(selector);
        expect(found?.disabled).toBe(false);
        return found!;
      });
    const findCreate = () =>
      [...host.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === words.homeStep.found,
      );
    const card = await open(`.app-aspect-card[aria-label="Join ${aspect}"]`);
    await act(async () => card.click());
    expect(findCreate()?.disabled).toBe(true);
    const order = await open(".aspect-picker__order");
    await act(async () => order.click());
    expect(order.getAttribute("aria-pressed")).toBe("true");
    expect(settlement.calls).toEqual([]);
    const create = await vi.waitFor(() => {
      const button = findCreate();
      expect(button?.disabled).toBe(false);
      return button!;
    });
    await act(async () => create.click());
  };
  const firstOrderOf = (aspect: AspectId) => expect.objectContaining({ order: ordersOfAspect(aspect)[0]!.orderId });
  const plainOrder = [
    { label: "Join Prowess", invite: null },
    { label: "Join Luminary", invite: null },
    { label: "Join Havoc", invite: null },
    { label: "Join Insight", invite: null },
  ];

  it("offers the invited Aspect first, naming its sender, and founds into the Aspect tapped", async () => {
    const joined = seasonOneHome(invite(GAME));
    const entry = await openEntry();
    try {
      await vi.waitFor(() =>
        expect(cards(entry.host)).toEqual([
          { label: "Join Luminary", invite: "Invited" },
          { label: "Join Prowess", invite: null },
          { label: "Join Havoc", invite: null },
          { label: "Join Insight", invite: null },
        ]),
      );
      expect(entry.host.querySelector(".aspect-picker__invited")?.textContent).toBe(
        words.aspectStep.invitedTo("Linden", "Luminary"),
      );
      await join(entry.host, "Luminary");
      await vi.waitFor(() => expect(settlement.calls).toEqual([firstOrderOf(2)]));
      expect(joined).toHaveBeenCalledTimes(1);
    } finally {
      await entry.close();
    }
  });

  const aspectCards = (host: HTMLElement) =>
    [...host.querySelectorAll<HTMLButtonElement>(".app-aspect-card")].map((card) => ({
      label: card.getAttribute("aria-label"),
      open: !card.disabled,
      chosen: card.getAttribute("aria-pressed") === "true",
    }));
  const pressedOrder = (host: HTMLElement) =>
    host.querySelector('.aspect-picker__order[aria-pressed="true"]')?.getAttribute("data-order") ?? null;

  it("opens every Aspect to an account that chose one before the season, its Order chosen until another is tapped", async () => {
    seasonOneHome(invite(GAME));
    keptOrder.order = 13;
    const entry = await openEntry();
    try {
      await vi.waitFor(() => expect(pressedOrder(entry.host)).toBe("13"));
      expect(entry.host.textContent).toContain(words.aspectStep.keptAspect("Prowess"));
      expect(cards(entry.host)).toEqual(plainOrder);
      expect(aspectCards(entry.host)).toEqual([
        { label: "Join Prowess", open: true, chosen: true },
        { label: "Join Luminary", open: true, chosen: false },
        { label: "Join Havoc", open: true, chosen: false },
        { label: "Join Insight", open: true, chosen: false },
      ]);
      await join(entry.host, "Luminary");
      await vi.waitFor(() => expect(settlement.calls).toEqual([firstOrderOf(2)]));
    } finally {
      await entry.close();
    }
  });

  it("founds in the Order chosen before the season when the account keeps it", async () => {
    seasonOneHome(null);
    keptOrder.order = 13;
    const entry = await openEntry();
    try {
      await vi.waitFor(() => expect(pressedOrder(entry.host)).toBe("13"));
      await entry.press(words.homeStep.found);
      await vi.waitFor(() => expect(settlement.calls).toEqual([expect.objectContaining({ order: 13 })]));
    } finally {
      await entry.close();
    }
  });

  it("holds every card shut while the Order kept before the season cannot be read, and opens them once it answers", async () => {
    seasonOneHome(invite(GAME));
    const read = vi
      .spyOn(identityClient, "getOrderIntent")
      .mockRejectedValueOnce(new IdentityRequestError(503, "order_intent_unavailable"));
    const entry = await openEntry();
    try {
      await vi.waitFor(() => expect(entry.host.textContent).toContain(words.aspectStep.keptUnread));
      const shut = () =>
        [...entry.host.querySelectorAll<HTMLButtonElement>(".app-aspect-card")].map((card) => card.disabled);
      expect(shut()).toEqual([true, true, true, true]);
      read.mockResolvedValue({ order: null, members: {} });
      await entry.press("Try again");
      await vi.waitFor(() => expect(shut()).toEqual([false, false, false, false]));
    } finally {
      await entry.close();
    }
  });

  describe("a held Realm of another Aspect", () => {
    const realmHolder = (joined: ReturnType<typeof invite> | null) => {
      settlement.aspects = true;
      signIn("0x456");
      vi.spyOn(identityClient, "joinedShare").mockResolvedValue(joined);
      return relay(() => held(538));
    };
    const warning = (host: HTMLElement) => host.querySelector("[data-realm-side-warning]");

    it("warns once that a friend plays another Aspect, and founds with the Realm on Play my Realm", async () => {
      const registered = realmHolder(invite(GAME));
      const entry = await openEntry();
      try {
        await vi.waitFor(() => expect(warning(entry.host)).not.toBeNull());
        expect(warning(entry.host)?.querySelector("h2")?.textContent).toBe(
          words.realmSide.invited("Linden", "Luminary", "Havoc"),
        );
        expect(warning(entry.host)?.textContent).toContain(name(538));
        expect(warning(entry.host)?.textContent).toContain(
          `${words.realmSide.keeps} ${words.realmSide.apart("Linden")}`,
        );
        expect(warning(entry.host)?.textContent).toContain(words.realmSide.loses);
        await entry.press(words.realmSide.playRealm);
        expect(warning(entry.host)).toBeNull();
        await entry.press(words.countdown.create);
        await vi.waitFor(() => expect(settlement.settled).toBe(true));
        expect(registered).toEqual([{ gameId: 8, realmId: 538 }]);
        expect(settlement.calls).toEqual([expect.objectContaining({ order: undefined })]);
      } finally {
        await entry.close();
      }
    });

    it("opens every Aspect for a free home on Play Free, the one chosen before the season first, with no Realm sent", async () => {
      keptOrder.order = 13;
      const registered = realmHolder(null);
      const entry = await openEntry();
      try {
        await vi.waitFor(() => expect(warning(entry.host)).not.toBeNull());
        expect(warning(entry.host)?.querySelector("h2")?.textContent).toBe(words.realmSide.kept("Prowess", "Havoc"));
        await entry.press(words.homeStep.playFreeTab);
        expect(warning(entry.host)).toBeNull();
        expect(entry.host.querySelector(".home-picker__featured")).toBeNull();
        await vi.waitFor(() => expect(pressedOrder(entry.host)).toBe("13"));
        expect(aspectCards(entry.host).map(({ open, chosen }) => ({ open, chosen }))).toEqual([
          { open: true, chosen: true },
          { open: true, chosen: false },
          { open: true, chosen: false },
          { open: true, chosen: false },
        ]);
        await join(entry.host, "Insight");
        await vi.waitFor(() => expect(settlement.calls).toEqual([firstOrderOf(4)]));
        expect(registered).toEqual([]);
      } finally {
        await entry.close();
      }
    });

    it("keeps Create your realm off while the Order kept before the season cannot be read, so the warning is never skipped", async () => {
      const read = vi
        .spyOn(identityClient, "getOrderIntent")
        .mockRejectedValueOnce(new IdentityRequestError(503, "order_intent_unavailable"));
      realmHolder(null);
      const entry = await openEntry();
      try {
        await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
        await vi.waitFor(() => expect(entry.host.textContent).toContain(words.aspectStep.keptUnread));
        expect(entry.found().disabled).toBe(true);
        read.mockResolvedValue({ order: 13, members: {} });
        await entry.press("Try again");
        await vi.waitFor(() => expect(warning(entry.host)).not.toBeNull());
        expect(settlement.calls).toEqual([]);
      } finally {
        await entry.close();
      }
    });

    it("keeps Create your realm off while a friend's invite cannot be read, and warns once it answers", async () => {
      realmHolder(null);
      const joined = vi
        .spyOn(identityClient, "joinedShare")
        .mockRejectedValueOnce(new Error("unavailable"))
        .mockRejectedValueOnce(new Error("unavailable"));
      const entry = await openEntry();
      try {
        await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
        await vi.waitFor(() => expect(entry.host.textContent).toContain(ASPECT_INVITE_UNREAD));
        expect(entry.found().disabled).toBe(true);
        joined.mockResolvedValue(invite(GAME));
        await entry.press("Try again");
        await vi.waitFor(() => expect(warning(entry.host)).not.toBeNull());
        expect(settlement.calls).toEqual([]);
      } finally {
        await entry.close();
      }
    });

    it("asks nothing of a Realm in the invited Aspect", async () => {
      realmHolder({ ...invite(GAME), moment: 3 });
      const entry = await openEntry();
      try {
        await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
        expect(warning(entry.host)).toBeNull();
      } finally {
        await entry.close();
      }
    });

    it("explains the quest bonus, hides redundant Aspect cards and PlaysAs, and lets a holder play free without a Realm", async () => {
      const registered = realmHolder(null);
      const entry = await openEntry();
      try {
        await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
        expect(entry.host.textContent).toContain(words.homeStep.questBonus(50));
        expect(entry.host.textContent).not.toContain("Your Realm holds the quest bonus");
        expect(entry.host.textContent).not.toContain("You play as");
        expect(entry.host.querySelectorAll(".app-aspect-card")).toHaveLength(0);
        expect(entry.host.textContent).not.toContain("Play free (without a Realm)");
        expect(entry.host.querySelector('[data-entry-mode-switch] [role="tablist"]')?.textContent).toBe(
          `${words.homeStep.myRealmTab(1)}${words.homeStep.playFreeTab}`,
        );

        await entry.press(words.homeStep.playFreeTab);
        await vi.waitFor(() => expect(entry.host.querySelectorAll(".app-aspect-card")).toHaveLength(4));
        expect(entry.host.querySelector(".home-picker__featured")).toBeNull();
        expect(entry.host.textContent).toContain(words.homeStep.playFreeNote(50));
        expect(entry.host.textContent).not.toContain("Use one of my Realms instead");

        await entry.press(words.homeStep.myRealmTab(1));
        await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
        expect(entry.host.querySelectorAll(".app-aspect-card")).toHaveLength(0);

        await entry.press(words.homeStep.playFreeTab);
        await join(entry.host, "Luminary");
        await vi.waitFor(() => expect(settlement.calls).toEqual([firstOrderOf(2)]));
        expect(registered).toEqual([]);
      } finally {
        await entry.close();
      }
    });

    it.each([
      ["desktop", 1440],
      ["phone", 390],
    ] as const)(
      "keeps the mode toggle first above the realm crest and in the same leading slot across mode switches on %s",
      async (_layout, viewportWidth) => {
        const previousWidth = window.innerWidth;
        setViewportWidth(viewportWidth);
        realmHolder(null);
        const entry = await openEntry();
        try {
          await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
          const modeSwitch = entry.host.querySelector("[data-entry-mode-switch]")!;
          const realmRising = entry.host.querySelector("[data-realm-rising]")!;
          const homePicker = entry.host.querySelector("[data-home-picker]")!;
          expect(modeSwitch).not.toBeNull();
          expect(realmRising).not.toBeNull();
          expect(entry.host.querySelectorAll("[data-realm-rising]")).toHaveLength(1);
          expect(realmRising.textContent).toContain(name(538));
          expect(modeSwitch.parentElement?.firstElementChild).toBe(modeSwitch);
          expect(modeSwitch.compareDocumentPosition(realmRising) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
          expect(realmRising.compareDocumentPosition(homePicker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

          const leadingParent = modeSwitch.parentElement;
          await entry.press(words.homeStep.playFreeTab);
          await vi.waitFor(() => expect(entry.host.querySelectorAll(".app-aspect-card")).toHaveLength(4));
          const freeSwitch = entry.host.querySelector("[data-entry-mode-switch]")!;
          expect(entry.host.querySelector("[data-realm-rising]")).toBeNull();
          expect(freeSwitch.parentElement).toBe(leadingParent);
          expect(freeSwitch.parentElement?.firstElementChild).toBe(freeSwitch);

          await entry.press(words.homeStep.myRealmTab(1));
          await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
          const backSwitch = entry.host.querySelector("[data-entry-mode-switch]")!;
          const backRising = entry.host.querySelector("[data-realm-rising]")!;
          expect(backSwitch.parentElement).toBe(leadingParent);
          expect(backSwitch.parentElement?.firstElementChild).toBe(backSwitch);
          expect(backSwitch.compareDocumentPosition(backRising) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        } finally {
          await entry.close();
          setViewportWidth(previousWidth);
        }
      },
    );

    it("keeps the realm crest at the top when no mode toggle is shown for a side warning or registered realm", async () => {
      realmHolder(invite(GAME));
      const warned = await openEntry();
      try {
        await vi.waitFor(() => expect(warning(warned.host)).not.toBeNull());
        expect(warned.host.querySelector("[data-entry-mode-switch]")).toBeNull();
        const warnedRising = warned.host.querySelector("[data-realm-rising]")!;
        expect(warnedRising.textContent).toContain(name(538));
        expect(warnedRising.parentElement?.firstElementChild).toBe(warnedRising);
      } finally {
        await warned.close();
      }

      settlement.heldRealmId = 538;
      realmHolder(null);
      const locked = await openEntry();
      try {
        await vi.waitFor(() => expect(locked.featured()).toBe(name(538)));
        expect(locked.host.querySelector("[data-entry-mode-switch]")).toBeNull();
        const lockedRising = locked.host.querySelector("[data-realm-rising]")!;
        expect(lockedRising.textContent).toContain(name(538));
        expect(lockedRising.parentElement?.firstElementChild).toBe(lockedRising);
      } finally {
        await locked.close();
      }
    });

    it("disables the Realm / Play Free switch while settlement is in progress", async () => {
      settlement.aspects = true;
      signIn("0x456");
      vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
      let finishRegister: () => void = () => undefined;
      vi.stubGlobal("fetch", async (url: string) => {
        if (url === HELD_REALMS) return held(538);
        await new Promise<void>((resolve) => (finishRegister = resolve));
        return Response.json({});
      });
      const entry = await openEntry();
      try {
        await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
        await entry.press(words.countdown.create);
        await vi.waitFor(() => {
          const tabs = [...entry.host.querySelectorAll<HTMLButtonElement>('[data-entry-mode-switch] [role="tab"]')];
          expect(tabs.map((tab) => tab.disabled)).toEqual([true, true]);
        });
        await act(async () => finishRegister());
        await vi.waitFor(() => expect(settlement.settled).toBe(true));
      } finally {
        await entry.close();
      }
    });
  });

  it("leaves every other Aspect open to an invited player", async () => {
    seasonOneHome(invite(GAME));
    const entry = await openEntry();
    try {
      await vi.waitFor(() => expect(cards(entry.host)[0]?.invite).toBe("Invited"));
      await join(entry.host, "Insight");
      await vi.waitFor(() => expect(settlement.calls).toEqual([firstOrderOf(4)]));
    } finally {
      await entry.close();
    }
  });

  it("keeps every card shut until the account's invite is read, even when the home is settled first", async () => {
    const joined = seasonOneHome(null);
    let answer!: (link: ReturnType<typeof invite>) => void;
    joined.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const entry = await openEntry();
    try {
      // The home step is done and the cards are drawn, but the invite is on its way: none can found yet.
      await vi.waitFor(() => expect(cards(entry.host)).toHaveLength(4));
      await readsSettled(entry.query, 1);
      const shut = [...entry.host.querySelectorAll<HTMLButtonElement>(".app-aspect-card")].map((card) => card.disabled);
      expect(shut).toEqual([true, true, true, true]);
      expect(settlement.calls).toEqual([]);
      await act(async () => answer(invite(GAME)));
      await vi.waitFor(() => expect(cards(entry.host)[0]).toEqual({ label: "Join Luminary", invite: "Invited" }));
      await join(entry.host, "Luminary");
      await vi.waitFor(() => expect(settlement.calls).toEqual([firstOrderOf(2)]));
    } finally {
      await entry.close();
    }
  });

  it("says when the invite could not be read, leaves the Aspects open, and offers it again on a retry", async () => {
    const joined = seasonOneHome(null);
    joined.mockRejectedValueOnce(new Error("unavailable")).mockRejectedValueOnce(new Error("unavailable"));
    joined.mockResolvedValue(invite(GAME));
    const entry = await openEntry();
    try {
      // The read is tried once more after a second before it is called unreadable.
      await vi.waitFor(() => expect(entry.host.textContent).toContain("Could not load your friend's invite"));
      expect(cards(entry.host)).toEqual(plainOrder);
      await act(async () =>
        [...entry.host.querySelectorAll("button")].find((button) => button.textContent === "Try again")!.click(),
      );
      await vi.waitFor(() => expect(cards(entry.host)[0]).toEqual({ label: "Join Luminary", invite: "Invited" }));
    } finally {
      await entry.close();
    }
  });

  it("drops the offer when another account signs in on the same app", async () => {
    const joined = seasonOneHome(invite(GAME));
    joined.mockResolvedValueOnce(invite(GAME)).mockResolvedValueOnce(null);
    const entry = await openEntry();
    try {
      await vi.waitFor(() => expect(cards(entry.host)[0]?.invite).toBe("Invited"));
      await act(async () => useIdentitySessionStore.setState({ status: "signed-in", session: signedIn("0x3", null) }));
      await vi.waitFor(() => expect(cards(entry.host)).toEqual(plainOrder));
      expect(joined).toHaveBeenCalledTimes(2);
    } finally {
      await entry.close();
    }
  });

  it.each([
    ["an invite to another game", invite({ chainId: GAME.chainId, gameId: GAME.gameId + 1 })],
    ["an invite on another chain", invite({ chainId: "0x534e5f5345504f4c4941", gameId: GAME.gameId })],
    ["a link of another kind", invite(GAME, "frontier-day")],
    ["no link at all", null],
  ])("keeps the plain order for %s, and founds into the Aspect tapped", async (_case, joined) => {
    seasonOneHome(joined);
    const entry = await openEntry();
    try {
      await vi.waitFor(() => expect(cards(entry.host)).toEqual(plainOrder));
      expect(entry.host.querySelector(".aspect-picker__invited")).toBeNull();
      await join(entry.host, "Havoc");
      await vi.waitFor(() => expect(settlement.calls).toEqual([firstOrderOf(3)]));
    } finally {
      await entry.close();
    }
  });
});

it("filters a multi-Realm vault by Aspect on desktop and founds with the chosen Realm", async () => {
  setViewportWidth(1440);
  signIn("0x456");
  const vault = [418, 902, 1241, 2814, 3105, 4490, 5012];
  const registered = relay(() => held(...vault));
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.strip()).toHaveLength(vault.length));
    const targetAspect = orders.find(({ orderId }) => orderId === canonicalRealm(902)!.order)!.aspect!;
    const matching = vault.filter(
      (id) => orders.find(({ orderId }) => orderId === canonicalRealm(id)!.order)!.aspect === targetAspect,
    );
    const filterButton = [...entry.host.querySelectorAll<HTMLButtonElement>(".home-picker__filter")].find((button) =>
      button.textContent?.includes(aspectName(targetAspect)),
    )!;
    await act(async () => filterButton.click());
    expect(entry.strip()).toHaveLength(matching.length);
    await entry.pick(realmChoice(902));
    expect(entry.featured()).toBe(name(902));
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(settlement.settled).toBe(true));
    expect(registered).toEqual([{ gameId: 8, realmId: 902 }]);
  } finally {
    await entry.close();
  }
});

it("shows settlement_not_open accurately and clears stale settlementError when switching mode or Realm", async () => {
  setViewportWidth(1440);
  settlement.aspects = true;
  signIn("0x456");
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === HELD_REALMS) return held(3, 538);
    return Response.json({ error: "settlement_not_open" }, { status: 409 });
  });
  const entry = await openEntry();
  try {
    await vi.waitFor(() => expect(entry.featured()).toBe(name(538)));
    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(entry.host.textContent).toContain(words.homeStep.settlementNotOpen));

    await entry.pick(realmChoice(3));
    await vi.waitFor(() => expect(entry.host.textContent).not.toContain(words.homeStep.settlementNotOpen));

    await entry.press(words.countdown.create);
    await vi.waitFor(() => expect(entry.host.textContent).toContain(words.homeStep.settlementNotOpen));

    await entry.press(words.homeStep.playFreeTab);
    await vi.waitFor(() => expect(entry.host.textContent).not.toContain(words.homeStep.settlementNotOpen));
  } finally {
    await entry.close();
  }
});

const MAP = `/g/${GAME.chainId}/${GAME.gameId}/map`;
const STARTED_AGO = { before: -3_600, during: 1_800, after: 7_200 };
const openGame = (
  mode: typeof settlement.mode,
  time: keyof typeof STARTED_AGO,
  viewer: "a seat" | "no seat" | "signed out",
) => {
  setViewportWidth(1440);
  Object.assign(settlement, { mode, startedAgo: STARTED_AGO[time], settled: viewer === "a seat", aspects: true });
  if (viewer === "signed out") useIdentitySessionStore.setState({ status: "anonymous", session: null });
  else signIn(null);
  return openEntry();
};

const HELD_BEFORE_THE_START = {
  blitz: ["no seat", "signed out"],
  frontier: ["a seat", "no seat", "signed out"],
} as const;

describe.each(["blitz", "frontier"] as const)("the link to a %s game", (mode) => {
  it.each(HELD_BEFORE_THE_START[mode])("says when the game starts, before it: %s", async (viewer) => {
    const entry = await openGame(mode, "before", viewer);
    try {
      expect(entry.host.textContent).toContain(words.doorway.notStarted);
      expect(entry.host.textContent).toMatch(/Starts \d\d:\d\d/);
      expect(entry.host.textContent).not.toContain(words.doorway.signInToPlay);
    } finally {
      await entry.close();
    }
  });

  it.each(["during", "after"] as const)("opens the map for a player with a seat: %s", async (time) => {
    const entry = await openGame(mode, time, "a seat");
    try {
      await vi.waitFor(() => expect(entry.address()).toMatch(new RegExp(`^${MAP}(?!.*spectate)`)));
    } finally {
      await entry.close();
    }
  });

  it("asks a signed-out visitor to sign in during the match", async () => {
    const entry = await openGame(mode, "during", "signed out");
    try {
      expect(entry.host.textContent).toContain(words.doorway.signInToPlay);
    } finally {
      await entry.close();
    }
  });

  it.each(["no seat", "signed out"] as const)("leads to Results after the end: %s", async (viewer) => {
    const entry = await openGame(mode, "after", viewer);
    try {
      expect(entry.host.textContent).toContain(words.doorway.ended);
      await entry.press(words.app.results);
      expect(entry.address()).toBe(`/results/${GAME.chainId}-${GAME.gameId}`);
    } finally {
      await entry.close();
    }
  });
});

it("opens a Blitz match's map to a seated player before its start, which waits for its players to enter", async () => {
  const entry = await openGame("blitz", "before", "a seat");
  try {
    await vi.waitFor(() => expect(entry.address()).toMatch(new RegExp(`^${MAP}(?!.*spectate)`)));
    expect(entry.host.textContent).not.toContain(words.doorway.notStarted);
  } finally {
    await entry.close();
  }
});

it("tells a player with no seat so during a Blitz match, and lets them watch it", async () => {
  const entry = await openGame("blitz", "during", "no seat");
  try {
    expect(entry.host.textContent).toContain(words.doorway.noSeat);
    await entry.press(words.app.watch);
    expect(entry.address()).toBe(`${MAP}?spectate=true`);
  } finally {
    await entry.close();
  }
});

it("offers a player with no home the Aspects to found one in during a Frontier season", async () => {
  const entry = await openGame("frontier", "during", "no seat");
  try {
    await vi.waitFor(() => expect(entry.found()).toBeDefined());
    expect(entry.host.textContent).not.toContain(words.doorway.noSeat);
  } finally {
    await entry.close();
  }
});
