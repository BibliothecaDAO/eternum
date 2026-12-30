import { act } from "react";
import { unclaimedPlayerName } from "@bibliothecadao/eternum";
import { UNCLAIMED_NAME } from "@bibliothecadao/types";
import { GAME_OPENS } from "@realms-world/identity";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { l2Provider } from "@/runtime/l2-rpc";
import { LAB_CONTROLLER_CLASS } from "@/shell/lab/lab-wallet";
import { appQueryClient } from "@/runtime/query-client";
import { LAB_GUARDIAN, LAB_PLAYER, LAB_SCREENS, LAB_SESSION } from "@/shell/lab/app-lab-fixtures";
import { NEWEST_NOTE_LINE } from "@/shell/news/newest-note";
import { accountAnswers, leaveThePage } from "@/shell/standing-prompts-fixture";
import { leaveLauncherPages, openLauncherPage, press, pressEscape, settled } from "@/testing/launcher-page";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import sweptPanels from "@/ui/features/frontier/hud/panel-registry.json";

import { InboxOverPlaces } from "../windows/inbox-window";
import { INBOX_PATH } from "../windows/place-dock";
import { useStandingPlace } from "../standing";
import { PlacePage } from "../place-page";
import { GAMES_PATH, NEXT_SEASON_PATH } from "../places-route";

const ACCOUNT_ID = "236e815c31924c4d811d2151b902ce68";
const UNNAMED = { ...LAB_SESSION, user: { ...LAB_SESSION.user, id: ACCOUNT_ID, name: ACCOUNT_ID } };
const served = { phases: [] as object[], games: [] as readonly object[], guardian: true, order: null as number | null };

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

beforeEach(() => {
  appQueryClient.clear();
  Object.assign(served, { phases: [], games: [], guardian: true, order: null });
  useIdentitySessionStore.setState({ status: "signed-in", session: LAB_SESSION });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    if (pathname === "/api/factory/calendar") return Response.json({ phases: served.phases });
    if (pathname === "/api/directory")
      return Response.json({
        shard: { url: "https://herald.test", chainId: "0x5245414c4d53", manifest: null, games: served.games },
      });
    if (pathname === "/api/order-intent") return Response.json({ order: served.order, members: {} });
    if (pathname === "/api/guardian") return served.guardian ? Response.json(LAB_GUARDIAN) : new Promise(() => {});
    return Response.json({ games: [], next: null, failures: [], profiles: {} });
  });
});

afterEach(async () => {
  await leaveLauncherPages();
  await leaveThePage("another");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const stand = async (width = 390) => {
  const { page } = await openLauncherPage({ "/": <PlacePage name="home" /> }, { at: "/", width, land: false });
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  return { page, says, address: () => page.querySelector("[data-where]")?.textContent };
};

const tell = (reached: readonly string[] = []) => {
  const account = accountAnswers();
  for (const line of reached) account.reached.add(line);
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => account.add(additions));
  return account;
};
const cardsShown = () =>
  [...document.querySelectorAll('[role="dialog"]')].map((card) => card.getAttribute("aria-label"));

it("keeps Inbox without an unread count for a visitor", async () => {
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  const { page, says } = await stand();
  await says(words.app.signIn);
  expect(page.querySelector(`a[href="${INBOX_PATH}"]`)?.getAttribute("aria-label")).toBe(words.inbox.title);
});

it("restores the directory retry after the Inbox closes", async () => {
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  const fetch = globalThis.fetch;
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) =>
    String(input instanceof Request ? input.url : input).includes("/api/directory")
      ? Promise.resolve(Response.json({}, { status: 503 }))
      : fetch(input, init),
  );
  const { page } = await openLauncherPage(
    {
      "/": (
        <>
          <PlacePage name="home" />
          <InboxOverPlaces />
        </>
      ),
    },
    { at: "/", land: false },
  );
  const unavailable = failureLine("directory");
  await settled(() => expect(page.textContent).toContain(unavailable));
  await act(async () => page.querySelector<HTMLAnchorElement>(`a[href="${INBOX_PATH}"]`)!.click());
  await settled(() => expect(cardsShown()).toEqual([words.inbox.title]));
  expect(page.textContent).not.toContain(unavailable);
  await pressEscape();
  await settled(() => expect(page.textContent).toContain(unavailable));
  expect(page.textContent).toContain(words.tryAgain);
});

it("shows migration once for a linked Controller and lets the player dismiss it", async () => {
  const account = tell(GAME_OPENS);
  for (const line of [NEWEST_NOTE_LINE, "invite-popup", "partner-check", "starknet-bunker-ask"]) account.seen.add(line);
  vi.spyOn(l2Provider(), "getClassHashAt").mockResolvedValue(LAB_CONTROLLER_CLASS);
  useIdentitySessionStore.setState({ session: { ...LAB_SESSION, user: { ...LAB_SESSION.user, address: "0x123" } } });
  await stand();
  await settled(() => expect(cardsShown()).toEqual([words.wallet.switchWallet]));
  await press(document.body, words.notNow);
  await settled(() => expect(cardsShown()).toEqual([]));
  expect(account.seen.has("controller-migration")).toBe(true);
});

it("tells What's new on Home, then asks for a friend, one window at a time and once each", async () => {
  const account = tell(GAME_OPENS);
  account.seen.add("starknet-bunker-ask");
  account.seen.add("partner-check");
  await stand();
  for (const card of [words.app.whatsNew, words.invitePopupTitle]) {
    await settled(() => expect(cardsShown()).toEqual([card]));
    await press(document.body, words.notNow);
  }
  await settled(() => expect(cardsShown()).toEqual([]));
  expect([...account.seen]).toEqual(expect.arrayContaining([NEWEST_NOTE_LINE, "invite-popup"]));
});

it("leads to Season by Results, with no season or date named, once a season is over and none is planned", async () => {
  served.games = LAB_SCREENS["preseason-returning"].games;
  const { page, says, address } = await stand();
  await says(words.app.results);
  expect(page.textContent).not.toMatch(/Season \d|Opens in/);
  await press(page, words.app.results);
  expect(address()).toBe("/season");
});

it("names the next season and when it opens once the calendar holds it", async () => {
  served.games = LAB_SCREENS["preseason-returning"].games;
  served.phases = [{ phase: "frontier", season: 3, startsAt: inDays(12.5), endsAt: inDays(60) }];
  const { page, says, address } = await stand();
  await says(words.seasonNamed(3));
  expect(page.textContent).not.toContain(words.app.results);
  await press(page, words.preseason.register);
  expect(address()).toBe(NEXT_SEASON_PATH);
});

it("reads the season and its opening to a player already registered for it", async () => {
  served.games = LAB_SCREENS["preseason-returning"].games;
  served.phases = [{ phase: "frontier", season: 3, startsAt: inDays(12.5), endsAt: inDays(60) }];
  served.order = 1;
  const { page, says, address } = await stand();
  await says(words.preseason.opensIn(12.4 * 86_400));
  expect(page.textContent).not.toContain(words.preseason.register);
  expect(page.textContent).not.toContain(words.app.results);
  await press(page, words.seasonNamed(3));
  expect(address()).toBe(NEXT_SEASON_PATH);
});

it.each([390, 1440])("waits for the islands before offering Home actions at %i px", async (width) => {
  served.games = LAB_SCREENS["season-running"].games;
  useStandingPlace.setState({ flies: true });
  try {
    const { page, says } = await stand(width);
    expect(page.textContent).not.toContain(words.launcherHome.games);
    expect(page.querySelector(`a[href="${GAMES_PATH}"]`)).toBeNull();
    await act(async () => useStandingPlace.setState({ flies: false }));
    await says(words.launcherHome.games);
    await says(words.app.play);
  } finally {
    useStandingPlace.setState({ flies: false });
  }
});

it.each([390, 1440])(
  "flies to Games from the island while the main action offers registration at %i px",
  async (width) => {
    served.phases = [{ phase: "frontier", season: 3, startsAt: inDays(12.5), endsAt: inDays(60) }];
    const { page, says, address } = await stand(width);
    await says(words.preseason.register);
    await press(page, words.launcherHome.games);
    expect(address()).toBe(GAMES_PATH);
  },
);

it("leads to Games by Play while a season runs", async () => {
  served.games = LAB_SCREENS["season-running"].games;
  const { page, address } = await stand();
  await settled(() => expect(page.querySelector(`a[href="${GAMES_PATH}"]`)?.textContent).toBe(words.app.play));
  expect(page.textContent).not.toContain(words.app.results);
  await press(page, words.app.play);
  expect(address()).toBe(GAMES_PATH);
});

it("names a player who chose no name as other players read them, never by the account's id", async () => {
  useIdentitySessionStore.setState({ session: UNNAMED });
  const { page, says } = await stand();
  await says(unclaimedPlayerName(LAB_PLAYER));
  expect(page.textContent).not.toContain(ACCOUNT_ID.slice(0, 6));
});

it("names them plainly while their game account is not known", async () => {
  served.guardian = false;
  useIdentitySessionStore.setState({ session: UNNAMED });
  const { page, says } = await stand();
  await says(UNCLAIMED_NAME);
  expect(page.textContent).not.toContain(unclaimedPlayerName(LAB_PLAYER));
  expect(page.textContent).not.toContain(ACCOUNT_ID.slice(0, 6));
});

it("is found by the panel sweep as Home once drawn, never as another place, and not after it is left", async () => {
  served.games = LAB_SCREENS["preseason-returning"].games;
  const { says } = await stand();
  await says(words.app.results);
  expect(document.querySelector(sweptPanels["shell-play"].selector)).not.toBeNull();
  expect(document.querySelector(sweptPanels["shell-games"].selector)).toBeNull();
  await leaveLauncherPages();
  expect(document.querySelector(sweptPanels["shell-play"].selector)).toBeNull();
});
