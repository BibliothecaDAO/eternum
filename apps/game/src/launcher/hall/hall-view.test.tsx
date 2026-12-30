import type { AccountHistory, AccountPartner, InvitedFriends, Session } from "@realms-world/identity";
import { canonicalRealm } from "@bibliothecadao/eternum";
import { SEAL_PRICE_CENTS, SHOP_PACKS } from "@bibliothecadao/eternum/game-client";
import {
  catalogOrder,
  formatDollars,
  formatOrdinal,
  rankName,
  formatExact,
  sharedWords,
  StructureType,
  formatDate,
  formatDuration,
} from "@bibliothecadao/types";
import { achievementLine, SEASON_ONE_PLAYERS_PATH, SEASON_ZERO_PLAYER_PATH } from "@realms-world/identity";
import { act } from "react";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

interface RosterRead {
  data?: { members: Record<string, unknown>[] };
}

const reads = vi.hoisted(() => ({
  games: [] as Record<string, unknown>[],
  results: {
    isError: false,
    isPending: false,
    error: null as Error | null,
    data: { games: [] as unknown[], failures: [] as unknown[] },
  },
  guardian: null as Error | null,
  rosters: [] as RosterRead[],
  rosterOf: null as ((game: { gameId: number }) => RosterRead[]) | null,
  refetch: vi.fn(),
}));
vi.mock("@/shell/herald", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shell/herald")>()),
  useRealmsPlayer: () => ({ data: "0x5eed0292" }),
  useRealmsAccount: () => ({
    data: reads.guardian ? null : "0x111",
    isError: reads.guardian !== null,
    error: reads.guardian,
    refetch: reads.refetch,
  }),
  useDirectory: () => ({ isError: false, isPending: false, data: { games: reads.games } }),
  useRecentResults: (limit: number, _player: string, _enabled: boolean, mode: string | null = null) => ({
    ...reads.results,
    data: {
      ...reads.results.data,
      games: (reads.results.data.games as { mode: string }[])
        .filter((game) => mode === null || game.mode === mode)
        .slice(0, limit),
    },
    refetch: reads.refetch,
  }),
  useLeaderboard: () => ({ data: undefined }),
  useAllAspectRosters: (game: { gameId: number } | null) => (game && reads.rosterOf?.(game)) ?? reads.rosters,
}));

vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => ({ url: "https://herald.test" }),
}));

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { noteDefaultWallet } from "@/hooks/context/default-wallet";
import { appQueryClient } from "@/runtime/query-client";
import {
  LAB_CHAIN,
  LAB_GUARDIAN,
  LAB_REALMS_WALLET,
  LAB_SCREENS,
  LAB_SHARD_MANIFEST,
  LAB_WALLET_STANDINGS,
  labSeasonSnapshot,
  labSeenAchievements,
} from "@/shell/lab/app-lab-fixtures";
import { useOpeningStore } from "@/ui/features/frontier/opening/opening-store";
import { answerWalletReads } from "@/shell/lab/lab-wallet";
import { COSMETICS_HASH, COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { gameRefOf, realmsPlayerOf } from "@/shell/herald";
import { SEASON_ZERO } from "@/shell/season-tab/archive/archive";
import { SEASON_ONE } from "@/shell/season-tab/archive/season-one";
import { SeasonRewardContext } from "@/shell/value/season-reward-context";
import { gameKeyOf, resultsHref } from "@/shell/season-tab/results-link";
import { linkWalletHref, PROFILE_PATH, WALLET_PATH } from "@/shell/profile/settings-route";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { purchaseSummary } from "@/shell/shop/fragment-payment";
import { useConnectStore } from "@/shell/sign-in/connect";
import { ringsIn } from "@/testing/rings-in";
import {
  buttonSaying,
  dialogIn,
  type LauncherPage,
  leaveLauncherPages,
  openLauncherPage,
  press,
  pressEscape,
  settled,
  waitingOn,
} from "@/testing/launcher-page";
import { nonEmpty } from "@/testing/non-empty";
import { shortAddress } from "@/ui/design-system/kit/address";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import * as blitzStandings from "../victory/blitz-standings";
import * as hallScreens from "./hall-screen";
import { HALL_TAB_PATH, trophyPath } from "./hall-tabs";
import { LauncherChat } from "../windows/launcher-chat";
import { closeChat } from "../windows/place-dock";
import { HallView } from "./hall-view";

const REALMS_ID = "0x7";
const LINKED = "0x04a1d2c3e4f59f3c";
const HELD_REALMS = "/api/value/held-realms";
const playerNamed = (name: string, address?: string) =>
  ({
    session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
    user: { id: "u", realmsId: REALMS_ID, name, email: "you@mail.test", image: "04", emailVerified: true, address },
  }) as unknown as Session;

const signedIn = (session: Session | null) => act(async () => useIdentitySessionStore.getState().applySession(session));

const relayAnswers = (...answers: (() => Response)[]) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    asked.push(url);
    if (new URL(url, "http://localhost").searchParams.get("accounts"))
      return Response.json({ profiles: { "0x111": { name: "Rowan", realmsId: "0x22" } } });
    if (!url.endsWith(HELD_REALMS)) return new Promise<Response>(() => {});
    return (answers.length > 1 ? answers.shift()! : answers[0]!)();
  });
  return asked;
};

const holding = (...realmIds: number[]) =>
  Response.json({ realms: realmIds, held: realmIds.map((realmId) => ({ realmId, map: null })) });

let stopWalletReads = () => {};

beforeEach(() => {
  stopWalletReads = answerWalletReads(false);
  relayAnswers(() => holding());
  vi.spyOn(identityClient, "getSession").mockImplementation(() => new Promise(() => {}));
  vi.spyOn(identityClient, "accountPartners").mockResolvedValue({ privyAppId: null, partners: [] });
  vi.spyOn(identityClient, "accountHistory").mockResolvedValue({ purchases: [], credits: [], gifts: [], redeemed: [] });
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  vi.spyOn(identityClient, "invitedFriends").mockResolvedValue({ friends: [], leader: null });
  vi.spyOn(identityClient, "getOrderIntent").mockResolvedValue({ order: null, members: {} });
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "PRE12345", aspect: null });
  vi.spyOn(identityClient, "inviteClaimOpen").mockResolvedValue(true);
  vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  useIdentitySessionStore.setState({ status: "signed-in", session: playerNamed("Maelis"), error: null });
});

afterEach(async () => {
  await leaveLauncherPages();
  act(closeChat);
  stopWalletReads();
  appQueryClient.clear();
  useIdentitySessionStore.setState({ status: "loading", session: null, error: null });
  useConnectStore.setState({ request: null, nameDismissed: false });
  reads.games = [];
  reads.results = { isError: false, isPending: false, error: null, data: { games: [], failures: [] } };
  reads.guardian = null;
  reads.rosters = [];
  reads.rosterOf = null;
  reads.refetch.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const openHall = (at: string = HALL_TAB_PATH.you, width = 1440): Promise<LauncherPage> =>
  openLauncherPage(
    { [PROFILE_PATH]: <HallView />, [REFERRALS_PATH]: <HallView />, "/p/:player": <HallView /> },
    { at, width },
  );

const HallWithChat = () => (
  <>
    <HallView />
    <LauncherChat />
    <output data-where>{useLocation().pathname}</output>
  </>
);
const openHallWithChat = (at: string, width: number): Promise<LauncherPage> =>
  openLauncherPage({ [REFERRALS_PATH]: <HallWithChat />, "/p/:player": <HallWithChat /> }, { at, width });
const isChatShown = (page: Element) => page.querySelector("[data-chat-pane]") !== null;

const shownTab = (page: Element) => page.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
const whereIs = (page: Element) => page.querySelector("[data-where]")?.textContent;
const isHallShown = (page: Element) => page.querySelector('[role="tab"]') !== null;

it("waits while the account is read, never asking for a sign-in, then shows the player", async () => {
  useIdentitySessionStore.setState({ status: "loading", session: null, error: null });
  const { page } = await openHall();
  expect(page.querySelector('[data-hall="loading"]')).not.toBeNull();
  expect(buttonSaying(page, words.app.signIn)).toBeUndefined();
  await signedIn(playerNamed("Maelis"));
  expect(page.querySelector('[data-hall="loading"]')).toBeNull();
  expect(isHallShown(page)).toBe(true);
  expect(page.textContent).toContain("Maelis");
});

it("asks a visitor to sign in, and nothing else", async () => {
  useIdentitySessionStore.setState({ status: "anonymous", session: null, error: null });
  const { page } = await openHall();
  expect(isHallShown(page)).toBe(false);
  await press(page, words.app.signIn);
  expect(useConnectStore.getState().request).not.toBeNull();
});

it("lets an account with no name yet claim one, or sign out", async () => {
  await signedIn(playerNamed("u"));
  const { page } = await openHall();
  expect(isHallShown(page)).toBe(false);
  expect(buttonSaying(page, words.profile.signOut)).toBeDefined();
  await press(page, words.signIn.claimName);
  expect(useConnectStore.getState().request).not.toBeNull();
});

it.each([
  [PROFILE_PATH, words.hall.tabs.achievements],
  [HALL_TAB_PATH.you, words.hall.tabs.you],
  [`${PROFILE_PATH}#wins`, words.hall.tabs.wins],
  [WALLET_PATH, words.hall.tabs.wallet],
  [`${PROFILE_PATH}#purchases`, words.hall.tabs.wallet],
  [REFERRALS_PATH, words.hall.tabs.friends],
])("opens %s on %s, on a phone and a computer", async (at, tab) => {
  for (const width of [390, 1440]) {
    const { page, leave } = await openHall(at, width);
    expect(shownTab(page)).toBe(tab);
    await leave();
  }
});

it("goes from one part of the hall to the next by its tabs", async () => {
  const { page } = await openHall();
  const shown: (string | null | undefined)[] = [];
  for (const tab of [words.hall.tabs.wins, words.hall.tabs.wallet, words.hall.tabs.friends, words.hall.tabs.you]) {
    await press(page, tab);
    shown.push(shownTab(page));
  }
  expect(shown).toEqual([words.hall.tabs.wins, words.hall.tabs.wallet, words.hall.tabs.friends, words.hall.tabs.you]);
});

it("returns to the trophies when the open Hall tab is pressed again", async () => {
  const { page } = await openHall(PROFILE_PATH, 1440);
  await press(page, words.hall.tabs.you);
  expect(shownTab(page)).toBe(words.hall.tabs.you);
  await press(page, words.hall.tabs.you);
  await settled(() => expect(shownTab(page)).toBe(words.hall.tabs.achievements));
});

it("sends the old address of the skins to their own place", async () => {
  const { page } = await openHall(`${PROFILE_PATH}${COSMETICS_HASH}`);
  expect(whereIs(page)).toBe(COSMETICS_PATH);
});

it("returns a player sent to link a wallet once it is linked, and keeps one who had it on arrival", async () => {
  const { page, leave } = await openHall(linkWalletHref("/season"));
  expect(shownTab(page)).toBe(words.hall.tabs.wallet);
  await signedIn(playerNamed("Maelis", LINKED));
  expect(whereIs(page)).toBe("/season");
  await leave();
  const again = await openHall(linkWalletHref("/season"));
  expect(shownTab(again.page)).toBe(words.hall.tabs.wallet);
});

it("offers to link a wallet where the player's Realms would stand, and asks for none before", async () => {
  const asked = relayAnswers(() => holding());
  const { page } = await openHall();
  expect(asked.join(" ")).not.toContain(HELD_REALMS);
  expect(page.textContent).toContain(words.yourRealms);
  await press(page, words.seasonReward.linkAction);
  expect(dialogIn(page)).not.toBeNull();
});

it("says when the Realms cannot be read twice, reads them again, and lists every one of them", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  await signedIn(playerNamed("Maelis", LINKED));
  const unreadable = () => Response.json({ error: "realm_holdings_unavailable" }, { status: 503 });
  relayAnswers(unreadable, unreadable, () => holding(4786, 1, 2));
  reads.games = [LIVE_SEASON];
  const { page } = await openHall();
  await settled(() => expect(page.textContent).toContain(words.heldRealmsUnreadable));
  await press(page, words.tryAgain);
  await settled(() => expect(buttonSaying(page, words.yourRealms)).toBeDefined());
  await press(page, words.yourRealms);
  for (const realmId of [4786, 1, 2])
    expect(page.textContent).toContain(words.numberedRealm(realmId, canonicalRealm(realmId)!.name));
  expect(page.textContent).toContain(words.homeStep.questBonus(25));
});

it("says a linked wallet that holds no Realm holds none", async () => {
  await signedIn(playerNamed("Maelis", LINKED));
  const { page } = await openHall();
  await settled(() => expect(page.textContent).toContain(words.noHeldRealms));
});

const UNTAGGED: AccountPartner = { partner: "clash-of-coins", invited: true, tag: null };
const PARTNER_WALLET = "0xbbe3a1c09d2f4e7b8c55a6f0e91d2c3b5a7f43bc";

it("offers a partner's check until the account is verified, then names the wallet that did it", async () => {
  const partners = vi
    .spyOn(identityClient, "accountPartners")
    .mockResolvedValue({ privyAppId: null, partners: [UNTAGGED] });
  const { page, leave } = await openHall();
  await settled(() => expect(buttonSaying(page, words.partnerCheck.check)).toBeDefined());
  expect(page.textContent).toContain(words.partnerCheck.line("clash-of-coins"));
  await leave();
  partners.mockResolvedValue({
    privyAppId: null,
    partners: [{ ...UNTAGGED, tag: { wallet: PARTNER_WALLET, verifiedAt: 1_765_300_000 } }],
  });
  const verified = (await openHall()).page;
  await settled(() =>
    expect(verified.textContent).toContain(words.partnerCheck.verified(shortAddress(PARTNER_WALLET))),
  );
  expect(buttonSaying(verified, words.partnerCheck.check)).toBeUndefined();
});

it("says a player has no finished game, and says it when the games cannot be read", async () => {
  vi.stubGlobal("fetch", async (input: string | URL | Request) =>
    String(input instanceof Request ? input.url : input).endsWith(SEASON_ZERO_PLAYER_PATH)
      ? Response.json({ own: null })
      : new Promise<Response>(() => {}),
  );
  const { page, leave } = await openHall(`${PROFILE_PATH}#wins`);
  await settled(() => expect(page.textContent).toContain(words.profile.noGamesOwn));
  await leave();
  reads.results = { ...reads.results, isError: true, error: new Error("down") };
  const failed = (await openHall(`${PROFILE_PATH}#wins`)).page;
  expect(failed.textContent).toContain(failureLine("results"));
  expect(failed.textContent).not.toContain(words.profile.noGamesOwn);
  await press(failed, words.tryAgain);
  expect(reads.refetch).toHaveBeenCalled();
});

it("never asks for the viewer's own Season 0 when another player's games are read again", async () => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", (input: string | URL | Request) => {
    asked.push(new URL(String(input instanceof Request ? input.url : input), "http://localhost").pathname);
    return new Promise<Response>(() => {});
  });
  reads.results = { ...reads.results, isError: true, error: new Error("down") };
  const { page } = await openHall("/p/qc7af5");
  await settled(() => expect(page.textContent).toContain(failureLine("results")));
  await press(page, words.tryAgain);
  expect(reads.refetch).toHaveBeenCalled();
  expect(asked).not.toContain(SEASON_ZERO_PLAYER_PATH);
});

it("never says a player has no finished game while their Season 0 is still read", async () => {
  vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
  const { page } = await openHall(`${PROFILE_PATH}#wins`);
  expect(page.textContent).not.toContain(words.profile.noGamesOwn);
  expect(waitingOn(page).length).toBeGreaterThan(0);
});

it("goes back Home from the hall once its tabs were opened and closed, never into one again", async () => {
  window.history.replaceState(null, "", "/");
  window.history.pushState(null, "", PROFILE_PATH);
  const { page } = await openLauncherPage({ [PROFILE_PATH]: <HallView /> }, { at: PROFILE_PATH, ownHistory: true });
  await press(page, words.hall.tabs.you);
  await press(page, words.hall.tabs.wins);
  expect(window.location.hash).toBe("#wins");
  await pressEscape();
  await settled(() => expect(window.location.hash).toBe(""));
  await press(page, words.hall.tabs.wallet);
  await press(page, words.hall.tabs.achievements);
  await settled(() => expect(window.location.hash).toBe(""));
  expect(shownTab(page)).toContain(words.hall.tabs.achievements);
  await act(async () => window.history.back());
  await settled(() => expect(whereIs(page)).toBe("/"));
});

it("keeps an old season among the wins once newer Blitz games fill the list", async () => {
  const newer = Array.from({ length: 12 }, (_, index) => ({
    ...PAST_BLITZ,
    game_id: 100 + index,
    clock: { start_main_at: 1_796_000_000 + index, end_at: 1_796_100_000 + index },
  }));
  const oldSeason = { ...LIVE_SEASON, game_id: 4, season_number: 2, name: "frontier-s2", status: "Settled" };
  reads.results = { ...reads.results, data: { games: [...newer, oldSeason], failures: [] } };
  const { page } = await openHall(`${PROFILE_PATH}#wins`);
  await settled(() => expect(page.textContent).toContain(words.play.finalTestnet));
  await act(async () => buttonSaying(page, words.play.finalTestnet)!.click());
  expect(whereIs(page)).toBe(resultsHref({ chainId: LIVE_SEASON.chainId, gameId: 4 }));
});

it("keeps a player's Season 1 among their wins, with the place its Results give", async () => {
  vi.stubGlobal("fetch", async (input: string | URL | Request) =>
    new URL(String(input instanceof Request ? input.url : input), "http://localhost").pathname ===
    SEASON_ONE_PLAYERS_PATH
      ? Response.json({ profiles: {}, own: 37 })
      : new Promise<Response>(() => {}),
  );
  const { page } = await openHall(`${PROFILE_PATH}#wins`);
  await settled(() => expect(page.textContent).toContain(formatOrdinal(18)));
  const row = buttonSaying(page, words.seasonNamed(1))!;
  expect(row.textContent).toContain("5,228");
  await act(async () => row.click());
  expect(whereIs(page)).toBe(resultsHref(gameRefOf(SEASON_ONE)));
});

it("keeps a player's Season 0 among their wins, with its rank and its LORDS, and opens its Results", async () => {
  vi.stubGlobal("fetch", async (input: string | URL | Request) =>
    new URL(String(input instanceof Request ? input.url : input), "http://localhost").pathname ===
    SEASON_ZERO_PLAYER_PATH
      ? Response.json({ own: 4 })
      : new Promise<Response>(() => {}),
  );
  const { page } = await openHall(`${PROFILE_PATH}#wins`);
  await settled(() => expect(buttonSaying(page, words.seasonNamed(0))?.textContent).toContain(formatOrdinal(4)));
  const row = buttonSaying(page, words.seasonNamed(0))!;
  expect(row.textContent).toContain(formatExact(900));
  await act(async () => row.click());
  expect(whereIs(page)).toBe(resultsHref(gameRefOf(SEASON_ZERO)));
});

const HISTORY: AccountHistory = {
  purchases: [
    {
      id: "q-2",
      rail: "starknet",
      target: { kind: "pack", packId: "Welcome", gift: true },
      cents: SHOP_PACKS.Welcome.cents,
      paidAt: 1_800_000_000,
      refunded: false,
    },
    {
      id: "i-1",
      rail: "stripe",
      target: { kind: "seal", gift: false },
      cents: SEAL_PRICE_CENTS,
      paidAt: 1_799_900_000,
      refunded: true,
    },
  ],
  credits: [
    {
      id: "giveaway:expedition:ana",
      chainId: "0x1",
      gameId: 7,
      kind: "pack",
      amount: null,
      packId: "Expedition",
      codeKind: null,
      label: "Giveaway",
      createdAt: 1_800_000_300,
    },
  ],
  gifts: [],
  redeemed: [],
};

it("lists what was bought with its price, newest first, and leaves what was received to the inbox", async () => {
  vi.spyOn(identityClient, "accountHistory").mockResolvedValue(HISTORY);
  const { page } = await openHall(WALLET_PATH);
  const lines = () => [...page.querySelectorAll("[data-purchase]")].map((row) => row.textContent);
  await settled(() => expect(buttonSaying(page, words.purchases.bought)).toBeDefined());
  expect(lines()).toHaveLength(0);
  await press(page, words.purchases.bought);
  expect(lines()).toHaveLength(2);
  const [pack, seal] = lines();
  expect(page.textContent).not.toContain("Giveaway");
  expect(pack).toContain(words.shop.giftOf(purchaseSummary({ kind: "pack", packId: "Welcome", gift: true }).label));
  expect(pack).toContain(formatDollars(SHOP_PACKS.Welcome.cents));
  expect(seal).toContain(words.purchases.refunded);
  expect(seal).not.toContain(formatDollars(SEAL_PRICE_CENTS));
});

it("says nothing was bought yet, and never says so when the history cannot be read", async () => {
  const history = vi.spyOn(identityClient, "accountHistory");
  const { page, leave } = await openHall(WALLET_PATH);
  await settled(() => expect(page.textContent).toContain(words.purchases.nothingBought));
  await leave();
  history.mockRejectedValue(new Error("down"));
  const failed = (await openHall(WALLET_PATH)).page;
  await settled(() => expect(failed.textContent).toContain(failureLine("purchases")));
  expect(failed.textContent).not.toContain(words.purchases.nothingBought);
});

const LIVE_SEASON = {
  chainId: "0x52",
  game_id: 1,
  name: "frontier-100",
  mode: "frontier",
  status: "Live",
  clock_scale: 1,
  clock: { start_main_at: 100, end_at: 9_999_999_999 },
  quest_bonus_percent: 50,
};
const OWN_PLAYER = 0x5eed0292n;
const PAST_BLITZ = {
  ...LIVE_SEASON,
  game_id: 5,
  name: "blitz-1795248000",
  mode: "blitz",
  status: "Settled",
  clock: { start_main_at: 1_795_248_000, end_at: 1_795_255_200 },
};

it("names no Blitz on any tab of a player who never played one", async () => {
  reads.games = [LIVE_SEASON];
  const { page } = await openHall();
  for (const tab of nonEmpty([...page.querySelectorAll('[role="tab"]')])) {
    await press(page, tab.textContent!);
    expect(shownTab(page)).toBe(tab.textContent);
    expect(page.textContent).not.toContain(sharedWords.gameModeNames.blitz);
  }
});

it("counts the Fragments held to the last one in the wallet", async () => {
  reads.games = [{ ...LIVE_SEASON, player_state: { fragments: 12_431, ancient_seal: false, structures: [] } }];
  const { page } = await openHall(WALLET_PATH);
  await settled(() => expect(page.textContent).toContain(formatExact(12_431)));
});

it("keeps a past Blitz game among the wins with the place its board gives, and opens its result", async () => {
  vi.spyOn(blitzStandings, "useBlitzStandingsOf").mockImplementation(
    (games) =>
      games.map(() => ({ data: [{ player: OWN_PLAYER, points: 40, place: 2 }] })) as unknown as ReturnType<
        typeof blitzStandings.useBlitzStandingsOf
      >,
  );
  reads.results = { ...reads.results, data: { games: [PAST_BLITZ], failures: [] } };
  const { page } = await openHall(`${PROFILE_PATH}#wins`);
  const row = buttonSaying(page, sharedWords.gameModeNames.blitz)!;
  expect(row.textContent).toContain(formatOrdinal(2));
  await act(async () => row.click());
  expect(whereIs(page)).toBe(resultsHref({ chainId: PAST_BLITZ.chainId, gameId: PAST_BLITZ.game_id }));
});

it("gives no podium to a Blitz match its player ended first without a point", async () => {
  const board = vi.spyOn(blitzStandings, "useBlitzStandingsOf");
  const drawn = vi.spyOn(hallScreens, "hallScreen");
  reads.results = { ...reads.results, data: { games: [PAST_BLITZ], failures: [] } };
  for (const [points, isPodium] of [
    [40, true],
    [0, false],
  ] as const) {
    board.mockImplementation(
      (games) =>
        games.map(() => ({ data: [{ player: OWN_PLAYER, points, place: 1 }] })) as unknown as ReturnType<
          typeof blitzStandings.useBlitzStandingsOf
        >,
    );
    await openHall(`${PROFILE_PATH}#wins`);
    expect(drawn.mock.lastCall![0]).toMatchObject({
      wins: { state: "played", wins: [{ place: formatOrdinal(1), isPodium }] },
    });
  }
});

const FRIENDS: InvitedFriends["friends"] = [
  { id: 3, realmsId: "0x33", name: null, joinedAt: 3, glory: 120, state: "reached" },
  { id: 2, realmsId: "0x22", name: "Rowan", joinedAt: 2, glory: 100, state: "paid" },
  { id: 1, realmsId: "0x11", name: "Aldric", joinedAt: 1, glory: 40, state: "joined" },
];

it.each([390, 1440])("lists each friend with how far they went, and opens Chat from one, at %d wide", async (width) => {
  vi.spyOn(identityClient, "invitedFriends").mockResolvedValue({ friends: FRIENDS, leader: null });
  const { page } = await openHallWithChat(REFERRALS_PATH, width);
  const rows = () => [...page.querySelectorAll("[data-friend-state]")];
  await settled(() => expect(rows()).toHaveLength(3));
  expect(rows().map((row) => row.textContent)).toEqual([
    expect.stringMatching(new RegExp(`${words.referrals.unnamed}.*${words.referrals.states.reached}`)),
    expect.stringMatching(new RegExp(`Rowan.*${words.referrals.states.paid}`)),
    expect.stringMatching(new RegExp(`Aldric.*${words.referrals.states.joined}`)),
  ]);
  const chats = [...page.querySelectorAll<HTMLButtonElement>("button")].filter(
    (button) => button.textContent === words.chat.chat,
  );
  expect(isChatShown(page)).toBe(false);
  act(() => chats[1]!.click());
  expect([isChatShown(page), whereIs(page)]).toEqual([true, REFERRALS_PATH]);
});

it("rings a friend's picture by their rank this season, and leaves a friend with no Realm in it unringed", async () => {
  reads.games = [{ ...LIVE_SEASON, aspect_race: {} }];
  vi.stubGlobal("fetch", async (input: string | URL | Request) =>
    String(input instanceof Request ? input.url : input).endsWith("/api/guardian")
      ? Response.json(LAB_GUARDIAN)
      : new Promise<Response>(() => {}),
  );
  const member = { owner: realmsPlayerOf("0x22", LAB_GUARDIAN), realm_id: 1, glory: "0", ancient_seal: false };
  reads.rosters = [{ data: { members: [{ ...member, eternal_glory: "20000000000000" }] } }];
  vi.spyOn(identityClient, "invitedFriends").mockResolvedValue({ friends: FRIENDS, leader: null });
  const { page } = await openHall(REFERRALS_PATH);
  const rings = () =>
    [...page.querySelectorAll("[data-friend-state]")].map((row) => [
      row.getAttribute("data-friend-state"),
      ringsIn(row),
    ]);
  await settled(() =>
    expect(rings()).toEqual([
      ["reached", []],
      ["paid", ["gold"]],
      ["joined", []],
    ]),
  );
});

it("tells a referral leader their rate, and keeps every code a player holds in the wallet alone", async () => {
  const unused = { chainId: "0x1ab9", gameId: 1, redeemed: false, redeemedAt: null };
  const given = { ...unused, eventId: "award:0x1ab9:1:1", purchaseId: "1", code: "K7QM4RXT" };
  const bought = { ...unused, eventId: "gift:0x1ab9:1:9", purchaseId: "9", code: "P2WD8HLN" };
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [given, bought] });
  const invited = vi
    .spyOn(identityClient, "invitedFriends")
    .mockResolvedValue({ friends: [], leader: { codes: [given.eventId] } });
  const { page } = await openHall(REFERRALS_PATH);
  const codes = () =>
    [...page.querySelectorAll("[data-gifted-code]")].map((row) => row.getAttribute("data-gifted-code"));
  await settled(() => expect(page.textContent).toContain(words.referrals.leaderReward));
  expect(codes()).toEqual([]);
  await press(page, words.hall.tabs.wallet);
  await settled(() => expect(codes()).toEqual([given.code, bought.code]));
  await leaveLauncherPages();

  invited.mockResolvedValue({ friends: [], leader: null });
  const { page: other } = await openHall(REFERRALS_PATH);
  await settled(() => expect(other.textContent).toContain(words.referrals.noFriends));
  expect(other.textContent).not.toContain(words.referrals.leaderReward);
});

it("says when the friends cannot be read and asks again, never showing none", async () => {
  vi.spyOn(identityClient, "invitedFriends")
    .mockRejectedValueOnce(new Error("down"))
    .mockResolvedValue({ friends: FRIENDS, leader: null });
  const { page } = await openHall(REFERRALS_PATH);
  await settled(() => expect(page.textContent).toContain(failureLine("friends")));
  expect(page.textContent).not.toContain(words.referrals.noFriends);
  await press(page, words.tryAgain);
  await settled(() => expect(page.querySelectorAll("[data-friend-state]")).toHaveLength(3));
});

const ownCode = (page: Element) => page.querySelector("[data-invite-code]")?.textContent;

it("gives a player their invite link on the Friends page itself, on a phone and a computer", async () => {
  for (const width of [390, 1440]) {
    const { page } = await openHall(REFERRALS_PATH, width);
    await settled(() => expect(ownCode(page)).toContain("PRE12345"));
    expect(dialogIn(page)).toBeNull();
    expect(buttonSaying(page, words.invite.copy)?.disabled).toBe(false);
    expect(buttonSaying(page, words.invite.post)?.disabled).toBe(false);
    expect(page.textContent).toContain(words.referrals.reward);
    expect(page.textContent).toContain(words.referrals.picksAspect);
    expect(page.textContent).toContain(words.referrals.noFriends);
    await leaveLauncherPages();
  }
});

it("makes no invite link until the Friends page is opened", async () => {
  const { page } = await openHall();
  await settled(() => expect(isHallShown(page)).toBe(true));
  expect(identityClient.createInvite).not.toHaveBeenCalled();
  await press(page, words.hall.tabs.friends);
  await settled(() => expect(ownCode(page)).toContain("PRE12345"));
});

it("offers no copy or post while the link is made, says when it cannot be, and makes it on Try again", async () => {
  let refuse = (_: Error) => {};
  const made = vi
    .mocked(identityClient.createInvite)
    .mockImplementationOnce(() => new Promise((_, reject) => (refuse = reject)))
    .mockRejectedValueOnce(new Error("down"));
  const { page } = await openHall(REFERRALS_PATH);
  await settled(() => expect(made).toHaveBeenCalled());
  expect(buttonSaying(page, words.invite.copy)).toBeUndefined();
  expect(page.textContent).not.toContain(words.invite.failed);
  await act(async () => refuse(new Error("down")));
  await vi.waitFor(() => expect(page.textContent).toContain(words.invite.failed), { timeout: 4_000 });
  expect(page.textContent).toContain(words.referrals.noFriends);
  await press(page, words.tryAgain);
  await settled(() => expect(buttonSaying(page, words.invite.copy)?.disabled).toBe(false));
});

it("says whose invite a player joined once they can join no other", async () => {
  const friend = { kind: "aspect", chainId: null, gameId: null, moment: 1, name: "Emberhand" } as const;
  vi.mocked(identityClient.joinedShare).mockResolvedValue(friend);
  const { page: open } = await openHall(REFERRALS_PATH);
  await settled(() => expect(ownCode(open)).toContain("PRE12345"));
  expect(open.textContent).not.toContain(words.sealCode.joinedInvite(friend.name));
  await leaveLauncherPages();
  appQueryClient.clear();

  vi.mocked(identityClient.inviteClaimOpen).mockResolvedValue(false);
  const { page: closed } = await openHall(REFERRALS_PATH);
  await settled(() => expect(closed.textContent).toContain(words.sealCode.joinedInvite(friend.name)));
});

it.each([390, 1440])(
  "shows another player's hall with their face, name and Message, and no tab, at %d wide",
  async (width) => {
    const { page } = await openHallWithChat("/p/qc7af5", width);
    expect(isHallShown(page)).toBe(false);
    await settled(() => expect(page.querySelector('[data-hall="guest"]')?.textContent).toContain("Rowan"));
    expect(page.textContent).toContain(words.profile.noGames);
    await press(page, words.chat.message);
    expect([isChatShown(page), whereIs(page)]).toEqual([true, "/p/qc7af5"]);
  },
);

it.each([
  { urgent: false, secondsLeft: 3 * 86_400, until: words.seasonReward.closesAt(formatDate(9)) },
  { urgent: true, secondsLeft: 2_400, until: words.seasonReward.timeLeftToLink(formatDuration(2_400)) },
])(
  "opens the wallet of a player owed a prize on the prize, with its Link alone: $until",
  async ({ until, ...left }) => {
    const prize = {
      seasonTitle: "Season 1",
      lords: 1_250n * 10n ** 18n,
      status: "waiting",
      deadline: 9,
      ...left,
    } as const;
    const { page } = await openLauncherPage(
      {
        [PROFILE_PATH]: (
          <SeasonRewardContext.Provider value={prize}>
            <HallView />
          </SeasonRewardContext.Provider>
        ),
      },
      { at: WALLET_PATH },
    );
    const wallet = page.querySelector('[data-hall="wallet"]')!;
    expect(buttonSaying(wallet, words.seasonReward.linkAction)).toBeDefined();
    expect(buttonSaying(wallet, words.fragmentsPage.linkWallet)).toBeUndefined();
    const said = wallet.textContent!;
    const banner = words.hall.title + words.hall.tabs.wallet;
    expect(said.startsWith(banner + words.seasonReward.waiting("1,250"))).toBe(true);
    expect(said).toContain(until);
  },
);

it.each([
  { status: "sending", said: [words.seasonReward.sendingBody(shortAddress("0x0abc"))] },
  { status: "paid", said: [] },
] as const)("tells of a prize in the Wallet until it is paid: $status", async ({ status, said }) => {
  const seasonTitle = words.seasonNamed(1);
  const lords = 1_250n * 10n ** 18n;
  const prize =
    status === "paid"
      ? ({ seasonTitle, lords, status, paidAt: 9, wallet: "0x0abc", transactionUrl: null } as const)
      : ({ seasonTitle, lords, status, wallet: "0x0abc", deadline: 9, secondsLeft: 60, urgent: false } as const);
  const { page } = await openLauncherPage(
    {
      [PROFILE_PATH]: (
        <SeasonRewardContext.Provider value={prize}>
          <HallView />
        </SeasonRewardContext.Provider>
      ),
    },
    { at: WALLET_PATH },
  );
  await settled(() => expect(page.textContent).toContain(words.purchases.nothingBought));
  const told = [...page.querySelectorAll('[data-hall="wallet"] [role="status"]')].map((notice) => notice.textContent);
  expect(told).toEqual(said);
});

it("offers a visitor who is not signed in no message to another player", async () => {
  useIdentitySessionStore.setState({ status: "anonymous", session: null, error: null });
  const { page } = await openHall("/p/qc7af5");
  expect(page.querySelector("[data-hall]")?.getAttribute("data-hall")).toBe("guest");
  expect(buttonSaying(page, words.chat.message)).toBeUndefined();
});

it("says the player could not be read, and reads again", async () => {
  reads.guardian = new Error("Guardian answered 503");
  const { page } = await openHall("/p/qc7af5");
  expect(page.textContent).toContain(failureLine("identity"));
  await press(page, words.tryAgain);
  expect(reads.refetch).toHaveBeenCalledTimes(1);
});

const HAVOC_REALM = {
  entity_id: 1001,
  name: "Tultikum",
  category: StructureType.Realm,
  level: 1,
  realm_id: 1,
  coord_x: 0,
  coord_y: 0,
  resources_packed: "0",
  aspect: 1,
  has_wonder: false,
  realm_skin: 0,
};

it("names the season's Realm before the board has a rank for it, and asks for no other", async () => {
  reads.games = [{ ...LIVE_SEASON, player_state: { structures: [HAVOC_REALM] } }];
  const { page } = await openHall();
  await settled(() => expect(page.textContent).toContain("Tultikum"));
  expect(page.textContent).toContain(rankName(1));
  expect(page.textContent).not.toContain(words.season.noRealmYet);
  expect(buttonSaying(page, words.homeStep.found)).toBeUndefined();
});

it("asks a player with no Realm this season to create one", async () => {
  reads.games = [{ ...LIVE_SEASON, player_state: null }];
  const { page } = await openHall();
  await settled(() => expect(page.textContent).toContain(words.season.noRealmYet));
  expect(buttonSaying(page, words.homeStep.found)).toBeDefined();
});

it("names another player's Realm from its Aspect's roster, and says they have none only once every roster is read", async () => {
  reads.games = [LIVE_SEASON];
  reads.rosters = [{ data: { members: [{ owner: "0x111", realm_id: 1, glory: "0" }] } }, {}];
  const found = await openHall("/p/qc7af5");
  await settled(() => expect(found.page.textContent).toContain(canonicalRealm(1).name));
  await found.leave();
  reads.rosters = [{ data: { members: [] } }, {}];
  const waiting = await openHall("/p/qc7af5");
  await settled(() => expect(waiting.page.textContent).toContain("Rowan"));
  expect(waiting.page.textContent).not.toContain(words.hall.noRealm);
  await waiting.leave();
  reads.rosters = [{ data: { members: [] } }];
  const none = await openHall("/p/qc7af5");
  await settled(() => expect(none.page.textContent).toContain(words.hall.noRealm));
});

it("gives a player their place among every Faction's players, once each Faction's roster is read", async () => {
  reads.games = [LIVE_SEASON];
  const member = (entity_id: string, owner: string, glory: string) => ({ entity_id, owner, realm_id: 1, glory });
  const first = {
    data: { total: 2, members: [member("1", "0x9", "900000000000"), member("2", "0x111", "300000000000")] },
  };
  const second = { data: { total: 1, members: [member("3", "0x8", "600000000000")] } };
  const placeOn = (page: Element) => page.textContent?.includes(words.hall.inTheRace);
  reads.rosters = [first, {}];
  const reading = await openHall("/p/qc7af5");
  await settled(() => expect(reading.page.textContent).toContain(canonicalRealm(1).name));
  expect(placeOn(reading.page)).toBe(false);
  await reading.leave();
  reads.rosters = [first, second];
  const read = await openHall("/p/qc7af5");
  await settled(() => expect(placeOn(read.page)).toBe(true));
  expect(read.page.textContent).toContain(formatOrdinal(3));
});

it("gives no place to a player with no Glory yet", async () => {
  reads.games = [LIVE_SEASON];
  reads.rosters = [
    { data: { members: [{ entity_id: "2", owner: "0x111", realm_id: 1, glory: "0", ancient_seal: true }] } },
  ];
  const { page } = await openHall("/p/qc7af5");
  await settled(() => expect(page.querySelector("[data-seal-holder]")).not.toBeNull());
  expect(page.textContent).not.toContain(words.hall.inTheRace);
});

it("marks a Season Pass's holder with no game open, the player's own and another's", async () => {
  const marked = (page: Element) => page.querySelector("[data-seal-holder]") !== null;
  const realm = { structures: [HAVOC_REALM] };
  reads.games = [{ ...LIVE_SEASON, player_state: { ...realm, ancient_seal: true } }];
  const own = await openHall();
  await settled(() => expect(marked(own.page)).toBe(true));
  await own.leave();
  reads.games = [{ ...LIVE_SEASON, player_state: { ...realm, ancient_seal: false } }];
  const member = { owner: "0x111", realm_id: 1, glory: "0" };
  reads.rosters = [{ data: { members: [{ ...member, ancient_seal: true }] } }];
  const other = await openHall("/p/qc7af5");
  await settled(() => expect(marked(other.page)).toBe(true));
  await other.leave();
  reads.rosters = [{ data: { members: [{ ...member, ancient_seal: false }] } }];
  const without = await openHall("/p/qc7af5");
  await settled(() => expect(without.page.textContent).toContain(canonicalRealm(1).name));
  expect(marked(without.page)).toBe(false);
});

it("shows another player's Order and Seal from the season they were opened from, a finished one named by its title", async () => {
  const finished = {
    ...LIVE_SEASON,
    game_id: 9,
    season_number: 1,
    status: "Settled",
    clock: { start_main_at: 1, end_at: 2 },
  };
  const { order } = canonicalRealm(1);
  reads.games = [LIVE_SEASON];
  reads.results = { ...reads.results, data: { games: [finished], failures: [] } };
  reads.rosterOf = ({ gameId }) =>
    gameId === finished.game_id
      ? [{ data: { members: [{ owner: "0x111", realm_id: 1, glory: "0", ancient_seal: true }] } }]
      : [{ data: { members: [] } }];
  const { page } = await openHall(
    `/p/qc7af5?season=${gameKeyOf({ chainId: finished.chainId, gameId: finished.game_id })}`,
  );
  await settled(() =>
    expect(page.querySelector("[data-player-order]")?.textContent).toBe(catalogOrder(order).orderName),
  );
  expect(page.querySelector("[data-seal-holder]")).not.toBeNull();
  expect(page.textContent).toContain(words.seasonNamed(1));
  expect(page.textContent).not.toContain(words.hall.theirSeason);
});

it("shows another player's Order from the running season", async () => {
  reads.games = [LIVE_SEASON];
  reads.rosters = [{ data: { members: [{ owner: "0x111", realm_id: 1, glory: "0" }] } }];
  const { page } = await openHall("/p/qc7af5");
  const { order } = canonicalRealm(1);
  await settled(() =>
    expect(page.querySelector("[data-player-order]")?.textContent).toBe(catalogOrder(order).orderName),
  );
  expect(page.textContent).toContain(words.hall.theirSeason);
});

it("rings the player's picture by their eternal Glory, their own and another's, and never one that is not known", async () => {
  const player_state = { structures: [HAVOC_REALM], ancient_seal: false, eternal_glory: "20000000000000" };
  reads.games = [
    { ...LIVE_SEASON, game_id: 99, name: "rehearsal-4x", player_state: { ...player_state, eternal_glory: "0" } },
    { ...LIVE_SEASON, player_state },
  ];
  const own = await openHall();
  await settled(() => expect(ringsIn(own.page)).toEqual(["gold"]));
  await own.leave();
  const member = { owner: "0x111", realm_id: 1, glory: "0", ancient_seal: false };
  reads.rosters = [{ data: { members: [{ ...member, eternal_glory: "150000000000000" }] } }];
  const other = await openHall("/p/qc7af5");
  await settled(() => expect(ringsIn(other.page)).toEqual(["gold", "legend"]));
  await other.leave();
  reads.rosters = [{ data: { members: [member] } }];
  const unknown = await openHall("/p/qc7af5");
  await settled(() => expect(unknown.page.textContent).toContain(canonicalRealm(1).name));
  expect(ringsIn(unknown.page)).toEqual(["gold"]);
  await unknown.leave();
  reads.games = reads.games.map((game) => ({ ...game, status: "Settled" }));
  const betweenSeasons = await openHall();
  await settled(() => expect(ringsIn(betweenSeasons.page)).toEqual(["gold"]));
});

it("names the backup wallet with the way to remove it", async () => {
  noteDefaultWallet(REALMS_ID, { ...LAB_REALMS_WALLET, origin: "https://realms.test", rpId: "realms.test" });
  vi.spyOn(identityClient, "readWalletStanding").mockResolvedValue(LAB_WALLET_STANDINGS.held);
  const { page } = await openHall(WALLET_PATH);
  await settled(() => expect(page.textContent).toContain(shortAddress(LAB_WALLET_STANDINGS.held.backup)));
  expect(page.textContent).toContain(words.wallet.backup.title);
  await press(page, words.wallet.backup.remove);
  await settled(() =>
    expect(document.body.textContent).toContain(
      words.wallet.backup.removeLine(shortAddress(LAB_WALLET_STANDINGS.held.backup)),
    ),
  );
});

it("shows no way to a backup in the Wallet while no backup page is published", async () => {
  noteDefaultWallet(REALMS_ID, { ...LAB_REALMS_WALLET, origin: "https://realms.test", rpId: "realms.test" });
  const readStanding = vi
    .spyOn(identityClient, "readWalletStanding")
    .mockResolvedValue({ ...LAB_WALLET_STANDINGS.open, backupPage: null });
  await signedIn(playerNamed("Maelis", LAB_REALMS_WALLET.address));
  const { page } = await openHall(WALLET_PATH);
  await settled(() => expect(page.textContent).toContain(shortAddress(LAB_REALMS_WALLET.address)));
  await settled(() => expect(readStanding).toHaveBeenCalledOnce());
  await act(async () => {});
  expect(page.textContent).not.toMatch(/backup/i);
});

it("says nothing pays out once the wallet is unlinked, though it still holds the player's LORDS", async () => {
  noteDefaultWallet(REALMS_ID, { ...LAB_REALMS_WALLET, origin: "https://realms.test", rpId: "realms.test" });
  const { page } = await openHall(WALLET_PATH);
  await settled(() => expect(page.textContent).toContain(words.wallet.nothingPaysOut));
  expect(page.textContent).not.toContain(shortAddress(LAB_REALMS_WALLET.address));
  expect(buttonSaying(page, words.hall.sendLords)?.disabled).toBe(false);
  await press(page, words.launcherFounding.change);
  await settled(() => expect(buttonSaying(document.body, words.wallet.createWallet)?.disabled).toBe(false));
});

it("lets a player with a linked wallet replace it, unlink it or recover it", async () => {
  noteDefaultWallet(REALMS_ID, { ...LAB_REALMS_WALLET, origin: "https://realms.test", rpId: "realms.test" });
  await signedIn(playerNamed("Maelis", LAB_REALMS_WALLET.address));
  const { page } = await openHall(WALLET_PATH);
  await press(page, words.launcherFounding.change);
  const changes = [words.wallet.replace, words.wallet.unlink, words.wallet.lostPasskey];
  await settled(() =>
    expect(changes.filter((change) => buttonSaying(document.body, change)?.disabled === false)).toEqual(changes),
  );
  await press(document.body, words.wallet.unlink);
  await settled(() =>
    expect([...document.querySelectorAll('[role="dialog"]')].at(-1)?.getAttribute("aria-label")).toBe(
      words.wallet.unlinkTitle,
    ),
  );
});

const answersTheRecord = (snapshot: (url: URL) => Response) =>
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input), "http://localhost");
    const shard = {
      url: "https://lab.invalid",
      chainId: LAB_CHAIN,
      games: LAB_SCREENS["hall-new"].games,
      manifest: LAB_SHARD_MANIFEST,
    };
    const answers: Record<string, () => Response> = {
      "/api/directory": () => Response.json({ shard }),
      "/api/directory/history": () => Response.json({ games: [], next: null, failures: [] }),
      "/games/1/snapshot": () => snapshot(url),
      [SEASON_ONE_PLAYERS_PATH]: () => Response.json({ profiles: {}, own: 37 }),
      [SEASON_ZERO_PLAYER_PATH]: () => Response.json({ own: 4 }),
    };
    return answers[url.pathname]?.() ?? new Promise<Response>(() => {});
  });

const STEPS_DONE = 3;

it("opens a trophy on the steps done in the game, and keeps a new one marked until the player leaves it", async () => {
  answersTheRecord((url) => Response.json(labSeasonSnapshot("hall-new", url)));
  vi.spyOn(identityClient, "addOpeningProgress").mockResolvedValue({ reached: [], seen: [] });
  const seen = labSeenAchievements("hall-new");
  useOpeningStore.setState({ owner: REALMS_ID, status: "ready", seen: new Set(seen) });
  const { page } = await openHall(trophyPath("surface"));
  await settled(() => expect(page.textContent).toContain(words.seasonNamed(2)));
  expect(page.textContent).toContain(words.achievements.places.surface);
  const marked = [...page.querySelectorAll("[data-achievement]")]
    .filter((row) => row.querySelector(`[aria-label="${words.achievements.fresh}"]`))
    .map((row) => row.getAttribute("data-achievement"));
  expect(marked).toEqual(["FIGHTER", "WELL_FINDER"]);
  const newSteps = [achievementLine("FIGHTER", STEPS_DONE), achievementLine("WELL_FINDER", STEPS_DONE)];
  const seenOf = () => newSteps.filter((line) => useOpeningStore.getState().seen.has(line));
  expect(seenOf()).toEqual([]);
  await press(page, words.hall.tabs.you);
  expect(seenOf()).toEqual(newSteps);
});

it("says when the record cannot be read, and reads it again", async () => {
  let isDown = true;
  answersTheRecord((url) =>
    isDown ? new Response(null, { status: 503 }) : Response.json(labSeasonSnapshot("hall-new", url)),
  );
  const { page } = await openHall(trophyPath("surface"));
  await settled(() => expect(page.textContent).toContain(failureLine("results")));
  expect(page.querySelector("[data-achievement]")).toBeNull();
  isDown = false;
  await press(page, words.tryAgain);
  await settled(() => expect(page.querySelector('[data-achievement="FIGHTER"]')).not.toBeNull());
  expect(page.textContent).toContain(words.seasonNamed(2));
  expect(page.textContent).not.toContain(failureLine("results"));
});

it("shows the shields, best rank and Glory of the seasons before the achievements", async () => {
  answersTheRecord((url) => Response.json(labSeasonSnapshot("hall-nothing", url)));
  const { page } = await openHall(trophyPath("seasons"));
  await settled(() => expect(page.textContent).toContain(words.hall.seasons.rank));
  expect(page.textContent).toContain(`${words.hall.seasons.rank}${words.seasonNamed(0)}${formatOrdinal(4)}`);
  expect(page.textContent).toContain(`${words.hall.seasons.glory}${words.seasonNamed(1)}${formatExact(458)}`);
});
