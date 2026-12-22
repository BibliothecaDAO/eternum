import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { IdentityRequestError, type Session } from "@realms-world/identity";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => vi.stubGlobal("fetch", () => new Promise<Response>(() => {})));

const signedIn = vi.hoisted(() => ({
  session: {
    session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
    user: { id: "u", realmsId: "0x7", name: "Maelis", email: "you@mail.test", image: "04", emailVerified: true },
  } as unknown as Session,
  games: [] as Record<string, unknown>[],
  seasonOneRow: null as number | null,
}));
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-in", session: signedIn.session }),
}));
vi.mock("../herald", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../herald")>()),
  useRealmsPlayer: () => ({ data: "0x5eed0292" }),
  useRecentResults: () => ({ isError: false, isPending: false, data: { games: [] } }),
  useDirectory: () => ({ data: { games: signedIn.games } }),
  useLeaderboard: () => ({ data: undefined }),
  useSeasonOne: () => seasonOneOf(signedIn.seasonOneRow),
}));

import { identityClient } from "@/hooks/context/identity-session";
import { setViewportWidth } from "../frame/test-viewport";
import { SEASON_ONE, seasonOneOf } from "../season-tab/archive/season-one";
import { gameTitle } from "../season-tab/history-row";
import { FRIEND_GLORY, LEADER_PAYOUT_CURRENCY, leaderEarnedCents } from "@bibliothecadao/types";
import { ProfilePage, SettingsRedirect } from "./profile-pages";
import { DELETE_ACCOUNT_ID, DELETE_ACCOUNT_PATH } from "./settings-route";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { ReferralsPage } from "../referrals/referrals-page";
import { REFERRALS_PATH } from "../referrals/referrals-route";

let currentLocation = { pathname: "", search: "", hash: "" };
const TrackLocation = () => {
  const { pathname, search, hash } = useLocation();
  currentLocation = { pathname, search, hash };
  return null;
};

const mounted: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount();
  signedIn.games = [];
  signedIn.seasonOneRow = null;
  vi.restoreAllMocks();
});

const open = async (path: string, width: number) => {
  setViewportWidth(width);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <TrackLocation />
          <Routes>
            <Route path="/profile" element={<ProfilePage />} />
            <Route path={REFERRALS_PATH} element={<ReferralsPage />} />
            <Route path="/profile/settings" element={<SettingsRedirect />} />
            <Route path="*" element={null} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container.querySelector('[data-band="body"]')!;
};

describe.each([1440, 390])("You, signed in, at %i px", (width) => {
  it("opens the player's own card on their name, never on the address's stand-in", async () => {
    const page = await open("/profile", width);
    expect(page.textContent).toContain("Maelis");
    expect(page.textContent).not.toMatch(/Lord/);
  });

  it("never shows Blitz rating, even when a Blitz game is listed", async () => {
    signedIn.games = [{ mode: "blitz", status: "Live" }];
    const active = await open("/profile", width);
    expect(active.textContent).not.toContain("Link a wallet to carry a rating");
    expect(active.textContent).not.toContain(wordTable.reward.rating);
  });

  it("swaps Profile, Wallet, Referral program and Settings inline on /profile and syncs the URL hash", async () => {
    const page = await open("/profile", width);
    const tabs = [...page.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const words = tabs.map((tab) => tab.textContent);
    expect(words).toEqual(
      width >= 1024
        ? [
            wordTable.profile.overviewTab,
            wordTable.profile.walletTab,
            wordTable.profile.referralsTab,
            wordTable.profile.settings,
          ]
        : [
            wordTable.profile.overviewShort,
            wordTable.cosmetics.title,
            wordTable.profile.walletShort,
            wordTable.profile.referralsShort,
            wordTable.profile.settingsShort,
          ],
    );
    expect(page.querySelector("[data-you-tab]")?.getAttribute("data-you-tab")).toBe("overview");
    await act(async () => tabs.at(-1)!.click());
    expect(page.querySelector("[data-you-tab]")?.getAttribute("data-you-tab")).toBe("settings");
    expect(currentLocation).toMatchObject({ pathname: "/profile", hash: "#settings" });
    const settings = page.querySelector("[data-you-tab]")!.textContent!;
    expect(settings).toContain(wordTable.profile.notifications);
    expect(settings).toContain(wordTable.profile.devices);
    expect(settings.trimEnd().endsWith(wordTable.accountDeletion.title)).toBe(true);
  });

  it("puts what the player bought and was credited beside the payout wallet on Wallet", async () => {
    const page = await open("/profile#wallet", width);
    const wallet = page.querySelector("[data-you-tab]")!;
    expect(wallet.getAttribute("data-you-tab")).toBe("wallet");
    const stacks = [...wallet.firstElementChild!.children].map((stack) => stack.textContent ?? "");
    expect(stacks).toHaveLength(2);
    expect(stacks[0]).toContain(wordTable.wallet.payoutWallet);
    expect(stacks[1]).toContain(wordTable.purchases.bought);
    expect(stacks[1]).toContain(wordTable.purchases.credited);
    expect(wallet.textContent).not.toContain(wordTable.profile.devices);
  });
});

it.each([1440, 390])("brings a tab's first line into view when an address leads to it, at %i px", async (width) => {
  const brought = vi.fn();
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
    brought(this);
  });
  const page = await open("/profile#wallet", width);
  expect(brought).toHaveBeenCalledTimes(1);
  const place = brought.mock.calls[0]![0] as Element;
  const below = page.querySelector(width >= 1024 ? "[data-you-tab]" : '[role="tablist"]')!;
  expect(page.contains(place)).toBe(true);
  expect(place.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(place.parentElement!.contains(below)).toBe(true);
});

it("brings the section an address names into view, not the top of its tab", async () => {
  const brought = vi.fn();
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
    brought(this.id);
  });
  await open(DELETE_ACCOUNT_PATH, 390);
  expect(brought.mock.calls).toEqual([[DELETE_ACCOUNT_ID]]);
});

it("opens Cosmetics beside Realms on a phone, from its tab or from the card under Your Realms", async () => {
  const page = await open("/profile", 390);
  const tabs = [...page.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  expect(tabs.slice(0, 2).map((tab) => tab.textContent)).toEqual([
    wordTable.profile.overviewShort,
    wordTable.cosmetics.title,
  ]);
  const shortcut = page.querySelector("[data-cosmetics-shortcut]")!;
  await act(async () => shortcut.querySelector("button")!.click());
  expect(currentLocation).toMatchObject({ pathname: "/profile", hash: "#cosmetics" });
  expect(page.querySelector("[data-you-tab]")?.getAttribute("data-you-tab")).toBe("cosmetics");
  expect(page.querySelector("[data-cosmetics]")).not.toBeNull();
});

it("sends a desktop's You Cosmetics to the Cosmetics place", async () => {
  await open("/profile#cosmetics", 1440);
  expect(currentLocation.pathname).toBe("/cosmetics");
});

it("keeps the desktop's games plate with no finished game, saying they will show there", async () => {
  const page = await open("/profile", 1440);
  const games = [...page.querySelectorAll("section, .plate")].find((element) =>
    element.textContent?.startsWith(wordTable.profile.recentGames),
  );
  expect(games?.textContent).toContain(wordTable.profile.noGamesOwn);
});

it("redirects /profile/settings to /profile#settings and keeps the phone lockup across tabs", async () => {
  const page = await open("/profile/settings", 390);
  expect(currentLocation).toMatchObject({ pathname: "/profile", hash: "#settings" });
  expect(page.querySelector("[data-you-tab]")?.getAttribute("data-you-tab")).toBe("settings");
  expect(document.querySelector('[data-band="top"] h1')).toBeNull();
  const tabs = [...page.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  await act(async () => tabs[0]!.click());
  expect(currentLocation).toMatchObject({ pathname: "/profile", hash: "#realms" });
  expect(page.querySelector("[data-you-tab]")?.getAttribute("data-you-tab")).toBe("overview");
  expect(document.querySelector('[data-band="top"] h1')).toBeNull();
});

it("redirects /profile/settings?next=%2F to Wallet instead of Settings", async () => {
  const page = await open("/profile/settings?next=%2F", 1440);
  expect(currentLocation).toEqual({ pathname: "/profile", search: "?next=%2F", hash: "#wallet" });
  expect(page.querySelector("[data-you-tab]")?.getAttribute("data-you-tab")).toBe("wallet");
  expect(page.querySelector('[data-payout-wallet="none"]')).not.toBeNull();
});

it("opens Wallet inline when sent to link a wallet and keeps the return query across tab switches", async () => {
  const page = await open("/profile?next=%2Fshop#wallet", 1440);
  expect(page.querySelector("[data-you-tab]")?.getAttribute("data-you-tab")).toBe("wallet");
  expect(page.querySelector('[data-payout-wallet="none"]')).not.toBeNull();
  const tabs = [...page.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  await act(async () => tabs[0]!.click());
  expect(currentLocation).toEqual({ pathname: "/profile", search: "?next=%2Fshop", hash: "#realms" });
  expect(page.querySelector("[data-you-tab]")?.getAttribute("data-you-tab")).toBe("overview");
  await act(async () => tabs[1]!.click());
  expect(currentLocation).toEqual({ pathname: "/profile", search: "?next=%2Fshop", hash: "#wallet" });
  expect(page.querySelector("[data-you-tab]")?.getAttribute("data-you-tab")).toBe("wallet");
});

const LIVE_SEASON = {
  chainId: "0x52",
  game_id: 1,
  name: "frontier-100",
  mode: "frontier",
  status: "Live",
  clock_scale: 1,
  clock: { start_main_at: 100, end_at: 9_999_999_999 },
  aspect_race: {
    finish_height: 10_000,
    season_days: 50,
    heights: { 1: 0, 2: 0, 3: 0, 4: 0 },
    triumph_percents: { 1: 150, 2: 200, 3: 50, 4: 200 },
  },
  player_state: { structures: [{ entity_id: 7, category: 1, realm_id: 1, level: 1 }] },
};
const FRIENDS = [
  { id: 3, name: null, joinedAt: 3, glory: 120, state: "reached" as const },
  { id: 2, name: "Rowan", joinedAt: 2, glory: 100, state: "paid" as const },
  { id: 1, name: "Aldric", joinedAt: 1, glory: FRIEND_GLORY - 1, state: "joined" as const },
];
const buttonsNamed = (page: ParentNode, name: string) =>
  [...page.querySelectorAll<HTMLElement>("button, a")].filter((node) => node.textContent === name);

it("opens Referrals from You's tab: the player's link to copy or post, the reward, and each friend with their Glory and how far they went", async () => {
  signedIn.games = [LIVE_SEASON];
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "CODE1234", aspect: 1 });
  vi.spyOn(identityClient, "shareTally").mockResolvedValue({
    links: 1,
    posted: 1,
    visits: 5,
    joined: 3,
    activated: 2,
    friendsPaid: 1,
    fragmentsEarned: 100,
  });
  vi.spyOn(identityClient, "invitedFriends").mockResolvedValue({ friends: FRIENDS, leader: null });
  const you = await open("/profile", 1440);
  const tab = buttonsNamed(you, wordTable.profile.referralsTab)[0]!;
  await act(async () => tab.click());
  expect(currentLocation.pathname).toBe(REFERRALS_PATH);
  const page = await open(REFERRALS_PATH, 1440);
  await vi.waitFor(() => expect(buttonsNamed(page, wordTable.invite.copy)[0]?.hasAttribute("disabled")).toBe(false));
  expect(buttonsNamed(page, wordTable.invite.post)).toHaveLength(1);
  expect(page.textContent).toContain(wordTable.referrals.reward);
  expect(page.textContent).toContain(wordTable.referrals.startsIn("Prowess"));
  await vi.waitFor(() => expect(page.textContent).toContain(wordTable.referrals.earned(100, 1)));
  await vi.waitFor(() => expect(page.querySelectorAll("[data-friend-state]")).toHaveLength(3));
  expect([...page.querySelectorAll("h2")].map((title) => title.textContent)).toContain(
    wordTable.referrals.friendsCount(FRIENDS.length),
  );
  expect([...page.querySelectorAll("[data-friend-state]")].map((row) => row.textContent)).toEqual([
    `${wordTable.referrals.unnamed}${wordTable.referrals.states.reached}${wordTable.referrals.glory(120)}`,
    `Rowan${wordTable.referrals.states.paid}${wordTable.referrals.glory(100)}`,
    `Aldric${wordTable.referrals.states.joined}${wordTable.referrals.glory(FRIEND_GLORY - 1)}`,
  ]);
  expect(page.querySelector("[data-referrals-leader]")).toBeNull();
  expect(buttonsNamed(page, wordTable.referrals.give)).toHaveLength(0);
});

it("gives the player their link before they hold an Aspect, saying friends pick their own, and shows the empty friends state", async () => {
  vi.spyOn(identityClient, "getOrderIntent").mockResolvedValue({ order: null, members: {} });
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "PRE12345", aspect: null });
  vi.spyOn(identityClient, "invitedFriends").mockResolvedValue({ friends: [], leader: null });
  const page = await open(REFERRALS_PATH, 390);
  await vi.waitFor(() => expect(buttonsNamed(page, wordTable.invite.copy)[0]?.hasAttribute("disabled")).toBe(false));
  expect(page.textContent).toContain(wordTable.referrals.picksAspect);
  await vi.waitFor(() =>
    expect(page.querySelector("[data-invited-friends-empty]")?.textContent).toBe(wordTable.referrals.noFriends),
  );
});

it("gives the player their link while their Aspect is not known, naming none and promising no choice", async () => {
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "UNKN1234" });
  vi.spyOn(identityClient, "invitedFriends").mockResolvedValue({ friends: [], leader: null });
  const page = await open(REFERRALS_PATH, 390);
  await vi.waitFor(() => expect(buttonsNamed(page, wordTable.invite.copy)[0]?.hasAttribute("disabled")).toBe(false));
  expect(page.textContent).not.toContain(wordTable.referrals.picksAspect);
});

it("says when the friends cannot be read and asks again, never showing none", async () => {
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "FAIL1234", aspect: 1 });
  vi.spyOn(identityClient, "invitedFriends")
    .mockRejectedValueOnce(new Error("down"))
    .mockResolvedValue({ friends: FRIENDS, leader: null });
  const page = await open(REFERRALS_PATH, 390);
  await vi.waitFor(() => expect(buttonsNamed(page, wordTable.tryAgain)).toHaveLength(1));
  expect(page.querySelector("[data-invited-friends-empty]")).toBeNull();
  await act(async () => (buttonsNamed(page, wordTable.tryAgain)[0] as HTMLElement).click());
  await vi.waitFor(() => expect(page.querySelectorAll("[data-friend-state]")).toHaveLength(3));
});

it("counts no friends in the head once a new read of them fails, as no rows are shown under it", async () => {
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "LOST1234", aspect: 1 });
  vi.spyOn(identityClient, "invitedFriends")
    .mockResolvedValueOnce({ friends: FRIENDS, leader: null })
    .mockRejectedValue(new Error("down"));
  const page = await open(REFERRALS_PATH, 1440);
  const titles = () => [...page.querySelectorAll("h2")].map((title) => title.textContent);
  await vi.waitFor(() => expect(titles()).toContain(wordTable.referrals.friendsCount(FRIENDS.length)));
  act(() => focusManager.setFocused(false));
  act(() => focusManager.setFocused(true));
  await vi.waitFor(() => expect(buttonsNamed(page, wordTable.tryAgain)).toHaveLength(1));
  expect(page.querySelectorAll("[data-friend-state]")).toHaveLength(0);
  expect(titles()).toContain(wordTable.referrals.friends);
  expect(titles()).not.toContain(wordTable.referrals.friendsCount(FRIENDS.length));
  focusManager.setFocused(undefined);
});

it("offers a leader no gift once their season is closed, and still shows what is left", async () => {
  const bank = { open: false, codes: [], bands: [1, 0, 0], earnedCents: 100, leftCents: 100, gifts: 0 };
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "SHUT1234", aspect: 1 });
  vi.spyOn(identityClient, "invitedFriends").mockResolvedValue({ friends: FRIENDS, leader: bank });
  const page = await open(REFERRALS_PATH, 1440);
  await vi.waitFor(() =>
    expect(page.querySelector("[data-referrals-bank]")?.textContent).toBe(wordTable.referrals.bank(100, 100)),
  );
  expect(buttonsNamed(page, wordTable.referrals.give)).toHaveLength(0);
});

it("shows a leader their three bands, their bank in dollars and what is left at the season's end, and gives a friend Fragments from it", async () => {
  const bands = [40, 7, 0];
  const bank = {
    open: true,
    codes: ["award:0x1:1:7"],
    bands,
    earnedCents: leaderEarnedCents(bands),
    leftCents: 300,
    gifts: 4,
  };
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "LEAD1234", aspect: 2 });
  vi.spyOn(identityClient, "invitedFriends").mockResolvedValue({ friends: FRIENDS, leader: bank });
  const gift = { chainId: "0x1", gameId: 1, kind: "seal" as const, redeemed: false, redeemedAt: null };
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({
    gifts: [
      { ...gift, eventId: "award:0x1:1:7", purchaseId: "7", code: "LEAD2345" },
      { ...gift, eventId: "bought:0x1:1:8", purchaseId: "8", code: "BOUGHT23" },
    ],
  });
  const give = vi.spyOn(identityClient, "giveFragments").mockImplementation(async ({ fragments }) => ({
    id: "gift:0x1:5",
    fragments,
    bank: { ...bank, leftCents: 250, gifts: 5 },
  }));
  const page = await open(REFERRALS_PATH, 1440);
  await vi.waitFor(() =>
    expect(page.querySelector("[data-referrals-bank]")?.textContent).toBe(
      wordTable.referrals.bank(bank.earnedCents, 300),
    ),
  );
  expect([...page.querySelectorAll("[data-band-filled]")].map((band) => band.getAttribute("data-band-filled"))).toEqual(
    ["40", "7", "0"],
  );
  expect(page.textContent).toContain(wordTable.referrals.band(41, 80, 200));
  expect(page.textContent).toContain(wordTable.referrals.cashout(LEADER_PAYOUT_CURRENCY));
  await vi.waitFor(() => expect(page.querySelector("[data-referrals-codes]")?.textContent).toContain("LEAD2345"));
  expect([...page.querySelectorAll("[data-referrals-codes] h3")].map((heading) => heading.textContent)).toEqual([
    wordTable.referrals.sealCodes,
  ]);
  expect(page.textContent).not.toContain("BOUGHT23");
  await act(async () => buttonsNamed(page, wordTable.referrals.give)[1]!.click());
  const picker = page.querySelector<HTMLElement>("[data-referrals-give]")!;
  expect(picker.textContent).toContain(wordTable.referrals.giveTo("Rowan"));
  const bundles = [...picker.querySelectorAll<HTMLButtonElement>("button")].slice(0, 3);
  expect(bundles.map((button) => button.disabled)).toEqual([false, false, true]);
  await act(async () => bundles[0]!.click());
  await vi.waitFor(() => expect(picker.textContent).toContain(wordTable.referrals.given(100, "Rowan")));
  expect(give).toHaveBeenCalledWith({ friend: 2, fragments: 100, after: 4 });
});

describe("a leader's gift whose answer was lost", () => {
  const bank = { open: true, codes: [], bands: [6, 0, 0], earnedCents: 600, leftCents: 300, gifts: 4 };
  const spent = { ...bank, leftCents: 250, gifts: 5 };
  const openLeaderPage = async () => {
    vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "LOST1234", aspect: 2 });
    const friends = vi
      .spyOn(identityClient, "invitedFriends")
      .mockResolvedValueOnce({ friends: FRIENDS, leader: bank })
      .mockResolvedValue({ friends: FRIENDS, leader: spent });
    const page = await open(REFERRALS_PATH, 1440);
    await vi.waitFor(() => expect(buttonsNamed(page, wordTable.referrals.give)).toHaveLength(3));
    return { page, friends };
  };
  const pickerOf = (page: Element) => page.querySelector<HTMLElement>("[data-referrals-give]")!;
  const bundlesOf = (page: Element) => [...pickerOf(page).querySelectorAll<HTMLButtonElement>("button")].slice(0, 3);
  const openPicker = (page: Element) =>
    act(async () => (buttonsNamed(page, wordTable.referrals.give)[1] as HTMLElement).click());

  it("is sent again as the same gift after Close and reopen, and no other gift can be sent before it is answered", async () => {
    const { page, friends } = await openLeaderPage();
    const give = vi
      .spyOn(identityClient, "giveFragments")
      .mockRejectedValueOnce(new Error("connection lost"))
      .mockResolvedValue({ id: "gift:0x1:5", fragments: 100, bank: spent });
    await openPicker(page);
    await act(async () => bundlesOf(page)[0]!.click());
    await vi.waitFor(() => expect(pickerOf(page).textContent).toContain(wordTable.referrals.giveFailed));
    await vi.waitFor(() =>
      expect(page.querySelector("[data-referrals-bank]")?.textContent).toBe(wordTable.referrals.bank(600, 250)),
    );
    expect(friends).toHaveBeenCalledTimes(2);
    await act(async () => (buttonsNamed(page, wordTable.close)[0] as HTMLElement).click());
    expect(buttonsNamed(page, wordTable.referrals.give).map((button) => button.hasAttribute("disabled"))).toEqual([
      true,
      false,
      true,
    ]);
    await openPicker(page);
    expect(pickerOf(page).textContent).toContain(wordTable.referrals.giveFailed);
    expect(bundlesOf(page).map((button) => button.disabled)).toEqual([false, true, true]);
    await act(async () => bundlesOf(page)[0]!.click());
    await vi.waitFor(() => expect(pickerOf(page).textContent).toContain(wordTable.referrals.given(100, "Rowan")));
    expect(give.mock.calls.map(([gift]) => gift)).toEqual([
      { friend: 2, fragments: 100, after: 4 },
      { friend: 2, fragments: 100, after: 4 },
    ]);
  });

  it("is one gift when its button is pressed twice at once or the picker is reopened while it is on its way", async () => {
    const { page } = await openLeaderPage();
    let answer = (_: { id: string; fragments: number; bank: typeof spent }) => {};
    const give = vi
      .spyOn(identityClient, "giveFragments")
      .mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await openPicker(page);
    const bundle = bundlesOf(page)[0]!;
    await act(async () => {
      bundle.click();
      bundle.click();
    });
    await act(async () => (buttonsNamed(page, wordTable.close)[0] as HTMLElement).click());
    await openPicker(page);
    expect(bundlesOf(page).map((button) => button.disabled)).toEqual([true, true, true]);
    for (const [gift] of give.mock.calls) expect(gift).toEqual({ friend: 2, fragments: 100, after: 4 });
    await act(async () => answer({ id: "gift:0x1:5", fragments: 100, bank: spent }));
  });

  it("lets the leader choose again once the server has refused it", async () => {
    const { page } = await openLeaderPage();
    vi.spyOn(identityClient, "giveFragments").mockRejectedValue(new IdentityRequestError(409, "bank_moved"));
    await openPicker(page);
    await act(async () => bundlesOf(page)[0]!.click());
    await vi.waitFor(() => expect(pickerOf(page).textContent).toContain(wordTable.referrals.giveFailed));
    await vi.waitFor(() => expect(bundlesOf(page).map((button) => button.disabled)).toEqual([false, false, true]));
    expect(buttonsNamed(page, wordTable.referrals.give).every((button) => !button.hasAttribute("disabled"))).toBe(true);
  });
});

it("points the player's card to Referrals, whether or not they hold an Aspect", async () => {
  vi.spyOn(identityClient, "getOrderIntent").mockResolvedValue({ order: null, members: {} });
  const page = await open("/profile", 1440);
  await vi.waitFor(() => expect(page.querySelector("[data-you-profile]")).not.toBeNull());
  const invite = [...page.querySelectorAll<HTMLElement>("[data-you-profile] button, [data-you-profile] a")].find(
    (node) => node.textContent === wordTable.referrals.invite,
  )!;
  await act(async () => invite.click());
  expect(currentLocation.pathname).toBe(REFERRALS_PATH);
});

describe("a session with no name claimed yet", () => {
  it.each(["/profile", "/profile/settings"])("offers Save name, and Sign out, on %s", async (path) => {
    const named = signedIn.session;
    signedIn.session = { ...named, user: { ...named.user, name: named.user.id } } as unknown as Session;
    try {
      const page = await open(path, 1440);
      const buttons = [...page.querySelectorAll("button")].map((button) => button.textContent);
      expect(buttons).toContain("Save name");
      expect(buttons).toContain("Sign out");
    } finally {
      signedIn.session = named;
    }
  });
});

it("keeps Season 1 in the recent games of a player who had a Realm in it, and of no one else", async () => {
  expect((await open("/profile", 1440)).textContent).not.toContain(gameTitle(SEASON_ONE));
  signedIn.seasonOneRow = 2;
  expect((await open("/profile", 1440)).textContent).toContain(gameTitle(SEASON_ONE));
});
