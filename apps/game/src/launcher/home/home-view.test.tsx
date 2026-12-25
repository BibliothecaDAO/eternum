import { unclaimedPlayerName } from "@bibliothecadao/eternum";
import { UNCLAIMED_NAME } from "@bibliothecadao/types";
import { GAME_OPENS } from "@realms-world/identity";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { appQueryClient } from "@/runtime/query-client";
import { LAB_GUARDIAN, LAB_PLAYER, LAB_SCREENS, LAB_SESSION } from "@/shell/lab/app-lab-fixtures";
import { NEWEST_NOTE_LINE } from "@/shell/news/newest-note";
import { accountAnswers, leaveThePage } from "@/shell/standing-prompts-fixture";
import { leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";
import sweptPanels from "@/ui/features/frontier/hud/panel-registry.json";

import { PlacePage } from "../place-page";
import { ISLANDS_PATH, NEXT_SEASON_PATH } from "../places-route";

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

it("tells What's new on Home, then asks for a friend, one window at a time and once each", async () => {
  const account = tell(GAME_OPENS);
  account.seen.add("starknet-bunker-ask");
  account.seen.add("partner-check");
  await stand();
  const first = await settled(() => {
    expect(cardsShown()).toHaveLength(1);
    return cardsShown()[0]!;
  });
  await press(document.body, words.notNow);
  await settled(() => expect(cardsShown()).toHaveLength(1));
  expect([first, cardsShown()[0]].toSorted()).toEqual([words.app.whatsNew, words.invitePopupTitle].toSorted());
  await press(document.body, words.notNow);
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

it("leads to the islands by Play while a season runs", async () => {
  served.games = LAB_SCREENS["season-running"].games;
  const { page, address } = await stand();
  await settled(() => expect(page.querySelector(`a[href="${ISLANDS_PATH}"]`)?.textContent).toBe(words.app.play));
  expect(page.textContent).not.toContain(words.app.results);
  await press(page, words.app.play);
  expect(address()).toBe(ISLANDS_PATH);
});

it.each([0, 11])(
  "names today's quest by the player's day, the one after the directory's index %i",
  async (day_index) => {
    served.games = LAB_SCREENS["season-running"].games.map((game) => ({ ...game, day_index }));
    const { says } = await stand(1440);
    await says(words.launcherHome.onDay(words.opening.titles.quest(), day_index + 1));
  },
);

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
  expect(document.querySelector(sweptPanels["shell-islands"].selector)).toBeNull();
  await leaveLauncherPages();
  expect(document.querySelector(sweptPanels["shell-play"].selector)).toBeNull();
});
