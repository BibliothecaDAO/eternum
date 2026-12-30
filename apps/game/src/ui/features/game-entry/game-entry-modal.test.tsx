// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canonicalRealm, getBlockTimestamp } from "@bibliothecadao/eternum";
import { IdentityRequestError } from "@realms-world/identity";
import { stoodAt } from "@/testing/stood-at";
import { message, aspectName, aspects, orders, ordersOfAspect, type AspectId } from "@bibliothecadao/types";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";

vi.setConfig({ testTimeout: 30_000 });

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
  chainHeld: null as Promise<void> | null,
}));

const GAME = { chainId: "0x5245414c4d53", gameId: 8 };
const FOUNDED_HOME = "orh Kulh";
const HELD_REALMS = "/api/value/held-realms";
const REGISTER = `/api/value/realm-entry?chainId=${GAME.chainId}`;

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
            return { transaction_hash: "0xabc" };
          },
        },
      },
    });
    await settlement.chainHeld;
    settlement.settled = true;
    return result;
  },
}));
vi.mock("./selected-world-entity-wait", () => ({
  isSelectedWorldEntityWaitAborted: () => false,
  waitForSelectedWorldEntityState: async (input: { read: () => Promise<unknown> }) => input.read(),
}));
import { useAccountStore } from "@/hooks/store/use-account-store";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { buttonSaying, dialogIn, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { buildEntryHref } from "@/play/navigation/play-route";
import { GameEntryModal } from "./game-entry-modal";
import type { Session } from "@realms-world/identity";
import { words } from "@/ui/design-system/kit/words";

const signedIn = (realmsId: string, address: string | null): Session => ({
  session: { id: `session-${realmsId}`, expiresAt: "2099-01-01T00:00:00Z", userId: realmsId },
  user: { id: realmsId, realmsId, address, name: realmsId, email: `${realmsId}@test` },
});

const keptOrder = { order: null as number | null };
beforeEach(() => {
  vi.spyOn(identityClient, "getOrderIntent").mockImplementation(async () => ({ order: keptOrder.order, members: {} }));
  vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(null);
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
});

afterEach(async () => {
  await leaveLauncherPages();
  keptOrder.order = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Object.assign(settlement, {
    settled: false,
    mode: "frontier",
    startedAgo: 60,
    aspects: false,
    heldRealmId: null,
    taken: [],
    calls: [],
    order: [],
    failSettle: null,
    settleHeld: null,
    chainHeld: null,
  });
  useAccountStore.setState({ account: null });
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const { create, change, freeRealm } = words.launcherFounding;
const ENTRY = "/play/frontier";
const REALM_REFUSED = message("notice.realmRefused");

const openEntry = async ({
  width,
  spectating = false,
  picked = null,
  changesKept = false,
}: { width?: number; spectating?: boolean; picked?: AspectId | null; changesKept?: boolean } = {}) => {
  const { page } = await openLauncherPage(
    { [ENTRY]: <GameEntryModal isOpen game={GAME} isSpectateMode={spectating} /> },
    { at: `${ENTRY}${new URL(buildEntryHref(GAME, picked, changesKept), location.origin).search}`, width, land: false },
  );
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  const createButton = () => buttonSaying(page, create);
  const createReady = () => settled(() => expect(createButton()?.disabled).toBe(false));
  const found = async () => {
    await createReady();
    await press(page, create);
  };
  const pickHome = async (home: string) => {
    await press(page, change);
    await press(dialogIn(page)!, home);
  };
  const address = () => page.querySelector("[data-where]")?.textContent ?? null;
  return { page, says, createButton, found, pickHome, address };
};

const name = (realmId: number) => canonicalRealm(realmId)!.name;
const held = (...realmIds: number[]) =>
  Response.json({
    realms: realmIds,
    held: realmIds.map((realmId) => ({ realmId, map: `https://index.test/maps/${realmId}.svg` })),
  });
const relay = (holdings: () => Response | Promise<Response>) => {
  const registered: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === HELD_REALMS) return holdings();
    if (url !== REGISTER) return Response.json({});
    settlement.order.push("register");
    registered.push(JSON.parse(String(init.body)));
    return Response.json({});
  });
  return registered;
};
const unreadable = () => Response.json({ error: "realm_holdings_unavailable" }, { status: 503 });
const asksAgainSoon = () => vi.spyOn(Math, "random").mockReturnValue(0);
const signIn = (address: string | null) => {
  useAccountStore.setState({ account: { address: "0x123" } as never });
  useIdentitySessionStore.setState({ status: "signed-in", session: signedIn("0x2", address) });
};

it("walks a spectator to the gate before any head, without reading the chain clock", async () => {
  useChainTimeStore.setState({ nowMs: null });
  const { address } = await openEntry({ spectating: true });
  await settled(() => expect(address()).toBe(`/g/${GAME.chainId}/${GAME.gameId}/map?spectate=true`));
  expect(useChainTimeStore.getState().nowMs).toBeNull();
  expect(() => getBlockTimestamp()).toThrow("Chain time is not known yet");
});

it.each([1440, 390])(
  "starts a holder on their first Realm, wonders first, and founds with it at %s wide",
  async (width) => {
    signIn("0x456");
    const registered = relay(() => held(3, 538));
    const { page, says, found } = await openEntry({ width });
    await says(name(538));
    await says(canonicalRealm(538)!.wonder!);
    await says(words.homeStep.questBonus(50));
    expect(page.textContent).not.toContain(name(3));
    await found();
    await settled(() => expect(settlement.settled).toBe(true));
    expect(registered).toEqual([{ gameId: 8, realmId: 538 }]);
  },
);

it("lets a refused Realm claimant found with another Realm", async () => {
  signIn("0x456");
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === HELD_REALMS) return held(711, 712);
    if (url !== REGISTER) return Response.json({});
    const { realmId } = JSON.parse(String(init.body));
    sent.push(realmId);
    return realmId === 711
      ? Response.json({ error: "realm_registration_refused" }, { status: 409 })
      : Response.json({ realmId });
  });
  const { page, says, found, pickHome } = await openEntry();
  await says(create);
  await settled(() => expect(buttonSaying(page, change)).toBeDefined());
  await pickHome(name(711));
  await found();
  await says(REALM_REFUSED);
  expect(settlement.calls).toEqual([]);
  await pickHome(name(712));
  expect(page.textContent).not.toContain(REALM_REFUSED);
  await found();
  await settled(() => expect(settlement.settled).toBe(true));
  expect(sent).toEqual([711, 712]);
});

it("shows each account its own Realms in the same tab, and lets a pick of another wallet go to the new first Realm", async () => {
  signIn("0x456");
  const holdings: Record<string, number[]> = { "0x456": [711, 712], "0x789": [934], "0xabc": [12] };
  const asked: string[] = [];
  const registered = relay(() => {
    const wallet = useIdentitySessionStore.getState().session!.user.address!;
    asked.push(wallet);
    return held(...holdings[wallet]!);
  });
  const { page, says, found, pickHome } = await openEntry();
  await settled(() => expect(buttonSaying(page, change)).toBeDefined());
  await pickHome(name(712));
  await says(name(712));
  await act(async () => useIdentitySessionStore.setState({ session: signedIn("0x3", "0x789") }));
  await says(name(934));
  await act(async () => useIdentitySessionStore.setState({ session: signedIn("0x3", "0xabc") }));
  await says(name(12));
  expect(asked).toEqual(["0x456", "0x789", "0xabc"]);
  await found();
  await settled(() => expect(settlement.settled).toBe(true));
  expect(registered).toEqual([{ gameId: 8, realmId: 12 }]);
});

it.each([
  { holds: "no linked wallet", wallet: null },
  { holds: "a wallet holding no Realm", wallet: "0x456" },
])("creates the realm of an account holding $holds without asking: nothing to choose", async ({ wallet }) => {
  signIn(wallet);
  const registered = relay(() => held());
  const { createButton } = await openEntry();
  await settled(() => expect(settlement.order).toEqual(["settle"]));
  expect(registered).toEqual([]);
  expect(createButton()).toBeUndefined();
});

it("asks with the failure said when a realm created without asking is refused, and tries no more by itself", async () => {
  signIn(null);
  settlement.failSettle = new Error("Settlement rejected.");
  const { says, createButton } = await openEntry();
  await says("Settlement rejected.");
  await says(freeRealm);
  expect(createButton()?.disabled).toBe(false);
  expect(settlement.calls).toHaveLength(1);
});

it.each([1440, 390])(
  "offers no founding while the Realms cannot be read, then founds the Realm once Try again answers at %s wide",
  async (width) => {
    asksAgainSoon();
    signIn("0x456");
    let up = false;
    const registered = relay(() => (up ? held(711) : unreadable()));
    const { page, says, createButton, found } = await openEntry({ width });
    await says(words.heldRealmsUnreadable);
    expect(page.textContent).not.toContain(freeRealm);
    expect(page.textContent).not.toContain(words.homeStep.loading);
    expect(createButton()).toBeUndefined();
    expect([registered, settlement.calls]).toEqual([[], []]);
    up = true;
    await press(page, words.tryAgain);
    await says(name(711));
    expect(page.textContent).not.toContain(words.heldRealmsUnreadable);
    await found();
    await settled(() => expect(registered).toEqual([{ gameId: 8, realmId: 711 }]));
  },
);

it("asks once more by itself before it says the Realms cannot be read", async () => {
  asksAgainSoon();
  signIn("0x456");
  const answers = [unreadable, () => held(711)];
  relay(() => answers.shift()!());
  const { page, says } = await openEntry();
  await says(name(711));
  expect(page.textContent).not.toContain(words.heldRealmsUnreadable);
  expect(answers).toEqual([]);
});

describe("a season home's founding by a holder", () => {
  const { myRealm } = words.launcherFounding;
  const { freeIsFinal, loading } = words.homeStep;
  const chosenTab = (page: HTMLElement) => page.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  const holder = (holdings: () => Response | Promise<Response>) => {
    asksAgainSoon();
    settlement.aspects = true;
    signIn("0x456");
    return relay(holdings);
  };

  it.each([390, 820, 1440])("shows the named Wonder only for its Realm at %s wide", async (width) => {
    holder(() => held(538, 3));
    const { page, says, pickHome } = await openEntry({ width });
    const wonder = words.homeStep.wonder(canonicalRealm(538)!.wonder!);
    await says(wonder);
    const panel = () => stoodAt(page.querySelector<HTMLElement>(`div[aria-label="${words.homeStep.title}"]`)!);
    const owned = panel();
    expect(owned.foot).toBeGreaterThan(owned.top);
    await press(page, freeRealm);
    await says(freeIsFinal.wonder);
    expect(panel()).toEqual(owned);
    expect(page.textContent).not.toContain(wonder);
    await press(page, myRealm);
    await says(wonder);
    await pickHome(name(3));
    await says(name(3));
    expect(page.textContent).not.toContain(wonder);
  });

  it.each([1440, 390])("founds a free Realm while the Realms cannot be read at %s wide", async (width) => {
    const registered = holder(unreadable);
    const { page, says, createButton, found } = await openEntry({ width });
    await says(words.heldRealmsUnreadable);
    expect(chosenTab(page)).toContain(myRealm);
    expect(createButton()).toBeUndefined();
    expect(page.textContent).not.toContain(loading);
    await press(page, freeRealm);
    await says(freeIsFinal.unread);
    expect(page.textContent).not.toContain(words.heldRealmsUnreadable);
    await found();
    const { fullOrderName, orderName, orderId } = orders.find((order) =>
      dialogIn(page)!.textContent!.includes(order.fullOrderName),
    )!;
    await press(dialogIn(page)!, fullOrderName);
    await press(dialogIn(page)!, words.preseason.playAs(orderName));
    await settled(() => expect(settlement.calls).toEqual([expect.objectContaining({ order: orderId })]));
    expect(registered).toEqual([]);
  });

  it("fills My Realm when a new try works, and leaves a player who went to a free Realm there", async () => {
    let answer: ((response: Response) => void) | null = null;
    let up = false;
    holder(() => (up ? new Promise<Response>((resolve) => (answer = resolve)) : unreadable()));
    const { page, says } = await openEntry();
    await says(words.heldRealmsUnreadable);
    up = true;
    await press(page, words.tryAgain);
    await press(page, freeRealm);
    await act(async () => answer!(held(711)));
    await says(freeIsFinal.realm);
    expect(chosenTab(page)).toContain(freeRealm);
    expect(page.textContent).not.toContain(name(711));
    await press(page, myRealm);
    await says(name(711));
  });

  it.each([
    { holds: "a Realm", realmId: 3, line: freeIsFinal.realm },
    { holds: "a Wonder", realmId: 538, line: freeIsFinal.wonder },
  ])("says what a holder of $holds loses with a free Realm", async ({ realmId, line }) => {
    holder(() => held(realmId));
    const { page, says } = await openEntry();
    await says(name(realmId));
    expect(page.textContent).not.toContain(line);
    await press(page, freeRealm);
    await says(line);
  });
});

it("waits to found until it knows what the account holds, and never shows a free home first", async () => {
  signIn("0x456");
  let answer: (response: Response) => void = () => undefined;
  const registered = relay(() => new Promise<Response>((resolve) => (answer = resolve)));
  const { page, says, createButton, found } = await openEntry();
  await says(words.homeStep.loading);
  createButton()!.click();
  expect(page.textContent).not.toContain(freeRealm);
  await act(async () => answer(held(711)));
  await says(name(711));
  await found();
  await settled(() => expect(settlement.settled).toBe(true));
  expect(registered).toEqual([{ gameId: 8, realmId: 711 }]);
});

it("says the realm is being created until the founding answers, and takes no second press", async () => {
  signIn("0x456");
  let answer: () => void = () => undefined;
  let registrations = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === HELD_REALMS) return held(711);
    if (url !== REGISTER) return Response.json({});
    registrations += 1;
    await new Promise<void>((resolve) => (answer = resolve));
    return Response.json({});
  });
  const { says, createButton, found } = await openEntry();
  await says(name(711));
  await found();
  await says(words.homeStep.founding);
  createButton()!.click();
  await act(async () => answer());
  await settled(() => expect(settlement.settled).toBe(true));
  expect(registrations).toBe(1);
});

describe("a founding on its way", () => {
  const { tooLong, realm } = words.doorway;
  const THREE_MINUTES_MS = 180_000;
  const foundOnce = async () => {
    signIn("0x456");
    relay(() => held(711));
    const entry = await openEntry();
    await entry.says(name(711));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await entry.found();
    await settled(() => expect(settlement.calls).toHaveLength(1));
    await act(async () => vi.advanceTimersByTime(THREE_MINUTES_MS));
    return entry;
  };
  const connection = (onLine: boolean) =>
    act(async () => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(onLine);
      window.dispatchEvent(new Event(onLine ? "online" : "offline"));
    });

  it("waits as long as the game needs once it took the founding, and offers Try again only while offline", async () => {
    let answer: () => void = () => undefined;
    settlement.chainHeld = new Promise((resolve) => (answer = resolve));
    const { page, says, address } = await foundOnce();
    expect(buttonSaying(page, words.tryAgain)).toBeUndefined();
    expect(page.textContent).not.toContain(tooLong(realm));
    await connection(false);
    await says(tooLong(realm));
    await connection(true);
    await settled(() => expect(buttonSaying(page, words.tryAgain)).toBeUndefined());
    await act(async () => answer());
    await settled(() => expect(address()).toContain(`/g/${GAME.chainId}/${GAME.gameId}/`));
    expect(settlement.calls).toHaveLength(1);
  });

  it("offers Try again when no answer says the game took the founding", async () => {
    settlement.settleHeld = new Promise(() => {});
    const { page, says } = await foundOnce();
    await says(tooLong(realm));
    expect(buttonSaying(page, words.tryAgain)).toBeDefined();
  });
});

it.each([1440, 390])("finds a Realm among 61 by its number, its name or its Aspect at %s wide", async (width) => {
  signIn("0x456");
  const many = [...Array.from({ length: 60 }, (_, index) => index + 1), 538];
  const registered = relay(() => held(...many));
  const { page, says, found } = await openEntry({ width });
  await says(name(538));
  await press(page, change);
  const listed = () =>
    many.filter((realmId) => buttonSaying(dialogIn(page)!, name(realmId))?.textContent?.includes(name(realmId)));
  const type = (asked: string) =>
    act(async () => {
      const search = dialogIn(page)!.querySelector("input")!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, asked);
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
  await type("zzzz");
  await says(words.homeStep.noMatch);
  await type("42");
  expect(listed()).toEqual([42]);
  await type("");
  const aspectOf = (realmId: number) =>
    orders.find(({ orderId }) => orderId === canonicalRealm(realmId)!.order)!.aspect!;
  await press(dialogIn(page)!, aspectName(aspectOf(17)));
  expect(listed()).not.toContain(many.find((realmId) => aspectOf(realmId) !== aspectOf(17)));
  await type(name(17));
  await press(dialogIn(page)!, name(17));
  expect(dialogIn(page)).toBeNull();
  await found();
  await settled(() => expect(registered).toEqual([{ gameId: 8, realmId: 17 }]));
});

it("keeps the Realm already registered for this game, with no other to change it for", async () => {
  settlement.heldRealmId = 711;
  signIn("0x456");
  const registered = relay(() => held(3, 4));
  const { page, says, found } = await openEntry();
  await says(name(711));
  await says(words.homeStep.registered);
  expect(buttonSaying(page, change)).toBeUndefined();
  await found();
  await settled(() => expect(settlement.settled).toBe(true));
  expect(registered).toEqual([]);
});

it("marks a Realm already used in the game Taken, starts on another and founds with that one", async () => {
  settlement.taken = [711];
  signIn("0x456");
  const registered = relay(() => held(711, 712));
  const { page, says, found } = await openEntry();
  await says(name(712));
  await press(page, change);
  expect(dialogIn(page)!.textContent).toContain(words.homeStep.taken);
  expect(buttonSaying(dialogIn(page)!, name(711))).toBeUndefined();
  await press(dialogIn(page)!, name(712));
  await found();
  await settled(() => expect(registered).toEqual([{ gameId: 8, realmId: 712 }]));
});

it("takes a founded home straight to the map, offering none of the Realms its wallet holds", async () => {
  settlement.settled = true;
  signIn("0x456");
  const registered = relay(() => held(711, 712));
  const { address, createButton } = await openEntry();
  await settled(() => expect(address()).toContain(MAP));
  expect(createButton()).toBeUndefined();
  expect([registered, settlement.calls]).toEqual([[], []]);
});

describe("a friend's Aspect invite at a season home's founding", () => {
  const invite = (game: { chainId: string; gameId: number }, kind: "aspect" | "frontier-day" = "aspect") => ({
    kind,
    chainId: game.chainId,
    gameId: game.gameId,
    moment: 2,
    name: "Linden",
  });
  const seasonHome = (joined: ReturnType<typeof invite> | null) => {
    settlement.aspects = true;
    signIn(null);
    relay(() => held());
    return vi.spyOn(identityClient, "joinedShare").mockResolvedValue(joined);
  };
  const cards = (page: HTMLElement) =>
    [...page.querySelectorAll("button[aria-pressed], article")].filter((card) =>
      aspects.some(({ name: aspect }) => aspect === card.getAttribute("aria-label")),
    );
  const named = (page: HTMLElement) => cards(page).map((card) => card.getAttribute("aria-label"));
  const chosen = (page: HTMLElement) =>
    cards(page)
      .filter((card) => card.getAttribute("aria-pressed") === "true")
      .map((card) => card.getAttribute("aria-label"));
  const open = (page: HTMLElement) => cards(page).filter((card) => card.matches("button:enabled")).length;
  const allOpen = (page: HTMLElement) => settled(() => expect(open(page)).toBe(aspects.length));
  const INVITED = words.aspectStep.invitedBy("Linden");
  const firstOrder = (aspect: AspectId) => ordersOfAspect(aspect)[0]!;
  const join = async (page: HTMLElement, aspect: AspectId) => {
    await allOpen(page);
    await press(page, aspectName(aspect));
    const { fullOrderName, orderName } = firstOrder(aspect);
    await press(dialogIn(page)!, fullOrderName);
    expect(settlement.calls).toEqual([]);
    expect(dialogIn(page)!.textContent).toContain(words.aspectStep.orderBinds);
    await press(dialogIn(page)!, words.preseason.playAs(orderName));
    await settled(() =>
      expect(settlement.calls).toEqual([expect.objectContaining({ order: firstOrder(aspect).orderId })]),
    );
  };
  const PLAIN = aspects.map(({ name: aspect }) => aspect);

  it("offers the invited Aspect first and chosen, naming its sender, and founds into it", async () => {
    seasonHome(invite(GAME));
    const { page, says } = await openEntry();
    await says(INVITED);
    expect(named(page)[0]).toBe(aspectName(2));
    expect(chosen(page)).toEqual([aspectName(2)]);
    await join(page, 2);
  });

  it("leaves every other Aspect open to an invited player", async () => {
    seasonHome(invite(GAME));
    const { page, says } = await openEntry();
    await says(INVITED);
    await join(page, 4);
  });

  it("asks for the Order before it founds, whichever button is pressed first", async () => {
    seasonHome(invite(GAME));
    const { page, says } = await openEntry();
    await says(INVITED);
    await press(page, create);
    expect(dialogIn(page)!.textContent).toContain(words.preseason.orderLine(aspectName(2)));
    expect(settlement.calls).toEqual([]);
  });

  it("lets a player who chose an Order before the season take another until they press Play as", async () => {
    seasonHome(null);
    keptOrder.order = 13;
    const { page } = await openEntry();
    await join(page, 4);
  });

  it("founds in the Order chosen before the season when the account keeps it", async () => {
    seasonHome(null);
    keptOrder.order = 13;
    const { page, found } = await openEntry();
    await allOpen(page);
    await found();
    await settled(() => expect(settlement.calls).toEqual([expect.objectContaining({ order: 13 })]));
  });

  it("opens every Aspect to an account that chose one before the season, its own chosen until another is", async () => {
    seasonHome(invite(GAME));
    keptOrder.order = ordersOfAspect(1)[0]!.orderId;
    const { page } = await openEntry();
    await allOpen(page);
    expect(chosen(page)).toEqual([aspectName(1)]);
    await join(page, 2);
  });

  it("keeps a player who chose before the season in their own Aspect when a link led them in with another", async () => {
    seasonHome(null);
    keptOrder.order = ordersOfAspect(1)[0]!.orderId;
    const { page } = await openEntry({ picked: 3 });
    await allOpen(page);
    expect(chosen(page)).toEqual([aspectName(1)]);
    await leaveLauncherPages();
    const changed = await openEntry({ picked: 3, changesKept: true });
    await allOpen(changed.page);
    expect(chosen(changed.page)).toEqual([aspectName(3)]);
  });

  it("holds every Aspect shut while the Order kept before the season cannot be read, and opens them once it answers", async () => {
    seasonHome(null);
    const read = vi
      .spyOn(identityClient, "getOrderIntent")
      .mockRejectedValueOnce(new IdentityRequestError(503, "order_intent_unavailable"));
    const { page, says } = await openEntry();
    await says(words.aspectStep.keptUnread);
    expect(open(page)).toBe(0);
    read.mockResolvedValue({ order: null, members: {} });
    await press(page, words.tryAgain);
    await allOpen(page);
  });

  it("keeps every Aspect shut until the account's invite is read", async () => {
    let answer!: (link: ReturnType<typeof invite>) => void;
    seasonHome(null).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { page, says } = await openEntry();
    await settled(() => expect(cards(page)).toHaveLength(aspects.length));
    expect(open(page)).toBe(0);
    await act(async () => answer(invite(GAME)));
    await says(INVITED);
    await allOpen(page);
  });

  it("says when the invite could not be read, leaves the Aspects open, and offers it again on a retry", async () => {
    const joined = seasonHome(null);
    joined.mockRejectedValueOnce(new Error("unavailable")).mockRejectedValueOnce(new Error("unavailable"));
    joined.mockResolvedValue(invite(GAME));
    const { page, says } = await openEntry();
    await says(words.aspectStep.inviteUnread);
    expect(named(page)).toEqual(PLAIN);
    await allOpen(page);
    await press(page, words.tryAgain);
    await says(INVITED);
  });

  it("drops the offer when another account signs in on the same app", async () => {
    seasonHome(invite(GAME)).mockResolvedValueOnce(invite(GAME)).mockResolvedValueOnce(null);
    const { page, says } = await openEntry();
    await says(INVITED);
    await act(async () => useIdentitySessionStore.setState({ status: "signed-in", session: signedIn("0x3", null) }));
    await settled(() => expect(named(page)).toEqual(PLAIN));
    expect(page.textContent).not.toContain(INVITED);
  });

  it.each([
    ["an invite to another game", invite({ chainId: GAME.chainId, gameId: GAME.gameId + 1 })],
    ["an invite on another chain", invite({ chainId: "0x534e5f5345504f4c4941", gameId: GAME.gameId })],
    ["a link of another kind", invite(GAME, "frontier-day")],
    ["no link at all", null],
  ])("keeps the plain order for %s, and founds into the Aspect pressed", async (_case, joined) => {
    seasonHome(joined);
    const { page } = await openEntry();
    await allOpen(page);
    expect(named(page)).toEqual(PLAIN);
    expect(page.textContent).not.toContain(INVITED);
    await join(page, 3);
  });

  it("lights the Faction pressed on the friend's link, not the friend's own", async () => {
    seasonHome(invite(GAME));
    const { page } = await openEntry({ picked: 4 });
    await allOpen(page);
    expect(chosen(page)).toEqual([aspectName(4)]);
  });

  describe("a held Realm of another Aspect", () => {
    const warning = words.realmSide.invited("Linden", aspectName(2), aspectName(3));
    const realmHolder = () => {
      seasonHome(invite(GAME));
      signIn("0x456");
      return relay(() => held(538));
    };

    it("warns once that a friend plays another Aspect, and founds with the Realm on Play my Realm", async () => {
      const registered = realmHolder();
      const { page, says, found } = await openEntry();
      await says(warning);
      await press(dialogIn(page)!, words.realmSide.playRealm);
      expect(dialogIn(page)).toBeNull();
      await found();
      await settled(() => expect(registered).toEqual([{ gameId: 8, realmId: 538 }]));
    });

    it("keeps Create off while the friend's invite cannot be read, and warns once it answers", async () => {
      const registered = realmHolder();
      const joined = vi.mocked(identityClient.joinedShare);
      joined.mockRejectedValueOnce(new Error("unavailable")).mockRejectedValueOnce(new Error("unavailable"));
      const { page, says, createButton } = await openEntry();
      await says(name(538));
      await says(words.aspectStep.inviteUnread);
      expect(createButton()?.disabled).toBe(true);
      await press(page, words.tryAgain);
      await says(warning);
      expect(registered).toEqual([]);
    });

    it("warns of the Faction pressed on the friend's link, and opens it on a free Realm", async () => {
      realmHolder();
      const { page, says } = await openEntry({ picked: 4 });
      await says(words.realmSide.picked(aspectName(4), aspectName(3)));
      await press(dialogIn(page)!, freeRealm);
      await allOpen(page);
      expect(chosen(page)).toEqual([aspectName(4)]);
    });

    it("joins the friend's Aspect with a free Realm instead", async () => {
      const registered = realmHolder();
      const { page, says } = await openEntry();
      await says(warning);
      await press(dialogIn(page)!, freeRealm);
      await join(page, 2);
      expect(registered).toEqual([]);
    });
  });
});

it("says a game is not open for founding yet, and clears it when another Realm or a free one is picked", async () => {
  settlement.aspects = true;
  signIn("0x456");
  vi.stubGlobal("fetch", async (url: string) =>
    url === HELD_REALMS ? held(3, 538) : Response.json({ error: "settlement_not_open" }, { status: 409 }),
  );
  const { page, says, found, pickHome } = await openEntry();
  await says(name(538));
  await found();
  await says(words.homeStep.settlementNotOpen);
  await pickHome(name(3));
  expect(page.textContent).not.toContain(words.homeStep.settlementNotOpen);
  await found();
  await says(words.homeStep.settlementNotOpen);
  await press(page, freeRealm);
  expect(page.textContent).not.toContain(words.homeStep.settlementNotOpen);
});

const MAP = `/g/${GAME.chainId}/${GAME.gameId}/map`;
const STARTED_AGO = { before: -3_600, during: 1_800, after: 7_200 };
const openGame = (
  mode: typeof settlement.mode,
  time: keyof typeof STARTED_AGO,
  viewer: "a seat" | "no seat" | "signed out",
) => {
  Object.assign(settlement, { mode, startedAgo: STARTED_AGO[time], settled: viewer === "a seat", aspects: true });
  if (viewer === "signed out") useIdentitySessionStore.setState({ status: "anonymous", session: null });
  else signIn(null);
  return openEntry();
};
const entersPlaying = (address: () => string | null) =>
  settled(() => expect(address()).toMatch(new RegExp(`^${MAP}(?!.*spectate)`)));

const HELD_BEFORE_THE_START = {
  blitz: ["no seat", "signed out"],
  frontier: ["a seat", "no seat", "signed out"],
} as const;

describe.each(["blitz", "frontier"] as const)("the link to a %s game", (mode) => {
  it.each(HELD_BEFORE_THE_START[mode])("says when the game starts, before it: %s", async (viewer) => {
    const { page, says } = await openGame(mode, "before", viewer);
    await says(words.doorway.notStarted);
    expect(page.textContent).toMatch(/Starts \d\d:\d\d/);
    expect(page.textContent).not.toContain(words.doorway.signInToPlay);
  });

  it.each(["during", "after"] as const)("opens the map for a player with a seat: %s", async (time) => {
    const { address } = await openGame(mode, time, "a seat");
    await entersPlaying(address);
  });

  it("asks a signed-out visitor to sign in during the match", async () => {
    const { says } = await openGame(mode, "during", "signed out");
    await says(words.doorway.signInToPlay);
  });

  it.each(["no seat", "signed out"] as const)("leads to Results after the end: %s", async (viewer) => {
    const { page, says, address } = await openGame(mode, "after", viewer);
    await says(words.doorway.ended);
    await press(dialogIn(page)!, words.app.results);
    expect(address()).toBe(`/results/${GAME.chainId}-${GAME.gameId}`);
  });
});

it("opens a Blitz match's map to a seated player before its start, which waits for its players to enter", async () => {
  const { address } = await openGame("blitz", "before", "a seat");
  await entersPlaying(address);
});

it("tells a player with no seat so during a Blitz match, and lets them watch it", async () => {
  const { page, says, address } = await openGame("blitz", "during", "no seat");
  await says(words.doorway.noSeat);
  await press(dialogIn(page)!, words.app.watch);
  expect(address()).toBe(`${MAP}?spectate=true`);
});

it("offers a player with no home the Aspects to found one in during a Frontier season", async () => {
  const { page, says } = await openGame("frontier", "during", "no seat");
  await says(words.aspectStep.line);
  expect(page.textContent).not.toContain(words.doorway.noSeat);
});
