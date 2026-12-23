import { BLITZ_SEATS } from "@bibliothecadao/eternum";
import { sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { buildEntryHref } from "@/play/navigation/play-route";
import type { BlitzQueue } from "@/shell/blitz-queue/blitz-queue";
import { LAB_GUARDIAN, LAB_SCREENS } from "@/shell/lab/app-lab-fixtures";
import { resultsHref } from "@/shell/season-tab/results-link";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { ISLANDS_PATH, NEXT_SEASON_PATH } from "../places-route";
import { PlacePage } from "../place-page";
import { CLOSED } from "./islands-screen";

const { blitz, frontier } = sharedWords.gameModeNames;
const OPEN: BlitzQueue = { window: { open: true, opensAt: null, closesAt: null }, place: null, match: null };
const CHAIN = "0x5245414c4d53";
const JOINED = "2027-01-01T19:00:00.000Z";
const served = { queue: OPEN as BlitzQueue | null, phases: [] as object[], games: [] as readonly object[] };
const sent: string[] = [];

beforeEach(() => {
  served.queue = OPEN;
  served.phases = [];
  served.games = [];
  sent.length = 0;
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: "0x2" },
      user: { id: "0x2", realmsId: "0x2", address: null, name: "player", email: "player@test" },
    },
  });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init: RequestInit = {}) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    if (pathname.includes("blitz")) {
      sent.push(init.method ?? "GET");
      return served.queue ? Response.json(served.queue) : Response.json({ error: "unauthorized" }, { status: 401 });
    }
    if (pathname === "/api/factory/calendar") return Response.json({ phases: served.phases });
    if (pathname === "/api/directory")
      return Response.json({
        shard: { url: "https://herald.test", chainId: CHAIN, manifest: null, games: served.games },
      });
    if (pathname === "/api/guardian") return Response.json(LAB_GUARDIAN);
    return Response.json({ games: [], next: null, failures: [], profiles: {} });
  });
});

afterEach(async () => {
  await leaveLauncherPages();
  vi.unstubAllGlobals();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const stand = async (width?: number) => {
  const { page } = await openLauncherPage(
    { [ISLANDS_PATH]: <PlacePage name="islands" /> },
    { at: ISLANDS_PATH, width, land: false },
  );
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  return { page, says, address: () => page.querySelector("[data-where]")?.textContent };
};

it.each([1440, 390])(
  "joins Blitz's queue and counts the players found until Stop looking, at %s wide",
  async (width) => {
    const { page, says } = await stand(width);
    await says(words.blitzQueue.openNow);
    await press(page, blitz);
    served.queue = { ...OPEN, place: { joinedAt: JOINED, found: 2, noMatch: false } };
    await press(page, words.app.enter);
    await says(words.blitzQueue.finding(2, BLITZ_SEATS));
    expect(sent).toContain("POST");
    served.queue = OPEN;
    await press(page, words.blitzQueue.leave);
    await settled(() => expect(page.textContent).not.toContain(words.blitzQueue.finding(2, BLITZ_SEATS)));
    expect(sent).toContain("DELETE");
  },
);

it("walks into the match by itself once it has its game", async () => {
  served.queue = { ...OPEN, match: { chainId: CHAIN, startsAt: JOINED, gameId: 7 } };
  const { address } = await stand();
  await settled(() => expect(address()).toBe(buildEntryHref({ chainId: CHAIN, gameId: 7 })));
});

it("says no match was found when the window closed, and Close leaves the queue", async () => {
  served.queue = { ...OPEN, place: { joinedAt: JOINED, found: 3, noMatch: true } };
  const { page, says } = await stand();
  await says(words.blitzQueue.noMatchLine(BLITZ_SEATS));
  served.queue = OPEN;
  await press(page, words.blitzQueue.close);
  await settled(() => expect(sent).toContain("DELETE"));
});

it.each([
  ["a player while the server has no window", true, { ...OPEN, window: { ...OPEN.window, open: false } }],
  ["a player the server does not answer", true, null],
  ["a visitor", false, null],
])("offers no Blitz to %s", async (_who, signedIn, queue) => {
  served.queue = queue;
  if (!signedIn) useIdentitySessionStore.setState({ status: "anonymous", session: null });
  const { page, says } = await stand(390);
  await says(blitz);
  if (signedIn) await settled(() => expect(sent).toContain("GET"));
  await settled(() => expect(page.textContent).toContain(`${blitz}${CLOSED.line}`));
  expect(buttonSaying(page, blitz)).toBeUndefined();
  expect(buttonSaying(page, words.app.enter)).toBeUndefined();
  expect(page.textContent).not.toContain(words.blitzQueue.openNow);
});

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

it("leads who played last season and never opened its Results to the next one, with Results beside it", async () => {
  served.phases = [{ phase: "frontier", season: 2, startsAt: inDays(3), endsAt: inDays(53) }];
  served.games = LAB_SCREENS["preseason-returning"].games;
  const { page, says, address } = await stand(390);
  await says(words.seasonNamed(1));
  expect(buttonSaying(page, `${words.app.results}, ${words.seasonNamed(1)}`)).toBeDefined();
  expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  await press(page, words.app.enter);
  expect(address()).toBe(NEXT_SEASON_PATH);
});

it("opens last season's Results from beside the next season", async () => {
  served.phases = [{ phase: "frontier", season: 2, startsAt: inDays(3), endsAt: inDays(53) }];
  served.games = LAB_SCREENS["preseason-returning"].games;
  const { page, says, address } = await stand();
  await says(words.app.results);
  await press(page, words.app.results);
  expect(address()).toBe(resultsHref({ chainId: CHAIN, gameId: 3 }));
});

it("leads Frontier to the sealed gate while its season has not begun", async () => {
  served.phases = [{ phase: "frontier", season: 2, startsAt: inDays(3), endsAt: inDays(53) }];
  const { page, address } = await stand();
  await settled(() => expect(page.textContent).toMatch(new RegExp(`${frontier}.*Starts`)));
  await press(page, words.app.enter);
  expect(address()).toBe(NEXT_SEASON_PATH);
});

const entriesOn = (page: Element) =>
  [...page.querySelectorAll('a[href^="/g/"]')].map((link) => link.getAttribute("href"));

it.each([
  ["two-games", [1, 5]],
  ["five-games", [1, 4, 5, 6]],
] as const)(
  "stands every open game of %s on Frontier's island, each Enter leading to its own",
  async (screen, open) => {
    served.games = LAB_SCREENS[screen].games;
    const { page, says } = await stand(390);
    await says(words.play.rehearsal);
    expect(page.querySelectorAll("[data-row]")).toHaveLength(served.games.length);
    expect(entriesOn(page)).toEqual(open.map((gameId) => buildEntryHref({ chainId: CHAIN, gameId })));
    expect(page.querySelector("[role=tab]")).toBeNull();
  },
);

it("stands one game on its island as its sign, with one Enter and no list", async () => {
  served.games = LAB_SCREENS["two-games"].games.slice(0, 1);
  const { page } = await stand(390);
  await settled(() => expect(entriesOn(page)).toEqual([buildEntryHref({ chainId: CHAIN, gameId: 1 })]));
  expect(page.querySelectorAll("[data-row]")).toHaveLength(0);
  expect(buttonSaying(page, frontier)).toBeDefined();
});
