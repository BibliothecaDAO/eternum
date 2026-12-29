import { BLITZ_SEATS, DeviceRemovedError } from "@bibliothecadao/eternum";
import { sharedWords } from "@bibliothecadao/types";
import { act, type ReactElement } from "react";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

import * as gameEntry from "@/game-entry-preload";
import { markGameplayAccountUnavailable } from "@/hooks/context/gameplay-account-sync";
import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { buildEntryHref } from "@/play/navigation/play-route";
import type { BlitzQueue } from "@/shell/blitz-queue/blitz-queue";
import { LAB_GUARDIAN, LAB_SCREENS } from "@/shell/lab/app-lab-fixtures";
import { useConnectStore } from "@/shell/sign-in/connect";
import { resultsHref } from "@/shell/season-tab/results-link";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import type { GamesPlace } from "@/three/launcher/games";
import { settleGraphics } from "@/three/render-profile";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { nonEmpty } from "@/testing/non-empty";
import { words } from "@/ui/design-system/kit/words";

import { holdAtTheGate, useCrossing } from "../gate/crossing";
import { MatchGate } from "../gate/match-gate";
import { GAMES_PATH, NEXT_SEASON_PATH } from "../places-route";
import * as standing from "../standing";

const CLOSED = words.launcherGames.closed;
const { blitz, frontier } = sharedWords.gameModeNames;
const OPEN: BlitzQueue = { window: { open: true, closesAt: null }, place: null, match: null };
const CLOSED_QUEUE: BlitzQueue = { ...OPEN, window: { ...OPEN.window, open: false } };
const CHAIN = "0x5245414c4d53";
const JOINED = "2027-01-01T19:00:00.000Z";
const served = { queue: OPEN as BlitzQueue | null, phases: [] as object[], games: [] as readonly object[] };
const sent: string[] = [];

beforeEach(() => {
  served.queue = OPEN;
  served.phases = [];
  served.games = [];
  sent.length = 0;
  vi.spyOn(gameEntry, "primeGameEntry").mockReturnValue();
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
  useCrossing.setState(useCrossing.getInitialState());
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const GATE = { "/g/:chain/:game/*": <MatchGate /> };

const stand = async (
  width?: number,
  beyond: Record<string, ReactElement> = {},
  at: Parameters<typeof openLauncherPage>[1]["at"] = GAMES_PATH,
) => {
  const { page } = await openLauncherPage({ [GAMES_PATH]: null, ...beyond }, { at, width, land: false, gates: true });
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  return { page, says, address: () => page.querySelector("[data-where]")?.textContent };
};

it.each([1440, 390])(
  "joins Blitz's queue and counts the players found until Stop looking, at %s wide",
  async (width) => {
    const { page, says } = await stand(width);
    await says(words.blitzQueue.openNow);
    await press(page, `${blitz}, ${words.blitzQueue.openNow}`);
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
  ["a player while the server has no window", true, CLOSED_QUEUE],
  ["a player the server does not answer", true, null],
  ["a visitor", false, null],
])("offers no Blitz to %s", async (_who, signedIn, queue) => {
  served.queue = queue;
  if (!signedIn) useIdentitySessionStore.setState({ status: "anonymous", session: null });
  const { page, says } = await stand(390);
  await says(CLOSED);
  if (signedIn) await settled(() => expect(sent).toContain("GET"));
  await settled(() => expect(page.querySelector(`[aria-label="${blitz}, ${CLOSED}"]`)).not.toBeNull());
  expect(buttonSaying(page, blitz)).toBeUndefined();
  expect(buttonSaying(page, words.app.enter)).toBeUndefined();
  expect(page.textContent).not.toContain(words.blitzQueue.openNow);
});

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

it("leads who played last season and never opened its Results to the next one, with its Results an arrow away", async () => {
  served.phases = [{ phase: "frontier", season: 2, startsAt: inDays(3), endsAt: inDays(53) }];
  served.games = LAB_SCREENS["preseason-returning"].games;
  const { page, says, address } = await stand(390);
  await says(words.seasonNamed(2));
  expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  await press(page, words.app.enter);
  expect(address()).toBe(NEXT_SEASON_PATH);
});

it("opens last season's Results from beside the next season", async () => {
  served.phases = [{ phase: "frontier", season: 2, startsAt: inDays(3), endsAt: inDays(53) }];
  served.games = LAB_SCREENS["preseason-returning"].games;
  const { page, says, address } = await stand();
  await says(words.seasonNamed(2));
  await pressArrow(page);
  await settled(() => expect(pickedOn(page)).toContain(words.seasonNamed(1)));
  await press(page, words.app.results);
  expect(address()).toBe(resultsHref({ chainId: CHAIN, gameId: 3 }));
});

it("leads Frontier to the sealed gate while its season has not begun", async () => {
  served.phases = [{ phase: "frontier", season: 2, startsAt: inDays(3), endsAt: inDays(53) }];
  served.queue = CLOSED_QUEUE;
  const { page, address } = await stand();
  await settled(() => expect(signOf(page, frontier)?.textContent).toMatch(/^Starts in/));
  await press(page, words.app.enter);
  expect(address()).toBe(NEXT_SEASON_PATH);
});

const standOnTheBrowsersHistory = (width: number) => {
  window.history.replaceState(null, "", GAMES_PATH);
  return openLauncherPage(
    { [GAMES_PATH]: null, ...GATE },
    { at: GAMES_PATH, width, land: false, ownHistory: true, gates: true },
  );
};

const signOf = (page: Element, game: string) => page.querySelector(`[aria-label^="${game}, "]`);
const pickedOn = (page: Element) => page.querySelector("[data-stepped-to]")?.textContent;
const pressArrow = (page: Element) =>
  act(async () => page.querySelector<HTMLButtonElement>('[data-step="right"]')!.click());

const entriesOn = (page: Element) =>
  [...page.querySelectorAll('a[href^="/g/"]')].map((link) => link.getAttribute("href"));
const entryOf = (gameId: number) => buildEntryHref({ chainId: CHAIN, gameId });

const linkTo = (gameId: number) => {
  const [path] = entryOf(gameId).split("?");
  return new RegExp(`^${path}(/|\\?|$)`);
};

it("opens on the first game one can enter, and its arrow turns the one Enter to each of the others", async () => {
  settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: true, isPhone: true });
  served.queue = CLOSED_QUEUE;
  served.games = LAB_SCREENS["five-games"].games;
  const { page } = await stand(390, GATE);
  await settled(() => expect(entriesOn(page)).toEqual([expect.stringMatching(linkTo(1))]));
  const seen = new Set<string>();
  const gamesOpen = served.games.length;
  while (seen.size < gamesOpen) {
    await settled(() => expect(seen).not.toContain(pickedOn(page)));
    seen.add(pickedOn(page)!);
    await pressArrow(page);
    expect(entriesOn(page).length).toBeLessThanOrEqual(1);
  }
  await settled(() => expect(entriesOn(page)).toEqual([expect.stringMatching(linkTo(1))]));
});

it.each([
  { on: "a computer", isPhone: false, width: 1440 },
  { on: "a phone", isPhone: true, width: 390 },
])(
  "keeps one gate page standing through fast presses, and only the last game counts, on $on",
  async ({ isPhone, width }) => {
    settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: isPhone, isPhone });
    served.queue = CLOSED_QUEUE;
    served.games = LAB_SCREENS["five-games"].games;
    const { page } = await standOnTheBrowsersHistory(width);
    await settled(() => expect(window.location.pathname).toMatch(linkTo(1)));
    const steps = window.history.length;
    const taken = vi.fn<(standing: standing.StandingPlace | null) => void>();
    onTestFinished(standing.useStandingPlace.subscribe((state) => taken(state.standing)));
    const names = new Set<string>([pickedOn(page)!]);
    for (let pressed = 0; pressed < served.games.length; pressed += 1) {
      await pressArrow(page);
      names.add(pickedOn(page)!);
    }
    expect(names.size).toBe(served.games.length);
    expect(nonEmpty(taken.mock.calls).map(([stood]) => stood)).not.toContain(null);
    await settled(() => expect(window.location.pathname).toMatch(linkTo(1)));
    expect(useCrossing.getState()).toMatchObject({ crossing: "waiting", heldFor: expect.stringMatching(/:1$/) });
    expect(window.history.length).toBe(steps);
  },
);

const RUNNING = LAB_SCREENS["season-running"].games.slice(0, 1);

it.each([390, 1440])(
  "prepares a returning player's match but keeps the Games flight until landing at %i px",
  async (width) => {
    served.queue = CLOSED_QUEUE;
    served.games = RUNNING;
    const cut = vi.spyOn(standing, "endTravelTo");
    standing.useStandingPlace.setState({ flies: true });
    try {
      await standOnTheBrowsersHistory(width);
      await settled(() => expect(gameEntry.primeGameEntry).toHaveBeenCalled());
      await settled(() => expect(window.location.pathname).toMatch(linkTo(1)));
      expect(useCrossing.getState().heldFor).toMatch(/:1$/);
      expect(document.documentElement.dataset.place).toBe("games");
      expect(document.documentElement.dataset.landed).toBeUndefined();
      expect(cut).toHaveBeenCalledTimes(1);
      await act(async () => standing.useStandingPlace.setState({ flies: false }));
      await settled(() => expect(document.documentElement.dataset.landed).toBe("gate"));
      expect(window.location.pathname).toMatch(linkTo(1));
    } finally {
      standing.useStandingPlace.setState({ flies: false });
    }
  },
);

it.each([
  { on: "a computer", isPhone: false, width: 1440 },
  { on: "a phone", isPhone: true, width: 390 },
])("keeps the meadow in the gate for a player who goes to found their Realm, on $on", async ({ isPhone, width }) => {
  settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: isPhone, isPhone });
  served.queue = CLOSED_QUEUE;
  served.games = RUNNING.map((game) => ({ ...game, player_state: null }));
  const { page } = await standOnTheBrowsersHistory(width);
  await settled(() => expect(standing.buildMeadowBehindTheGate).toHaveBeenCalled());
  const turnTo = vi.spyOn(standing.useStandingPlace.getState().standing!.place as GamesPlace, "turnTo");
  vi.mocked(standing.showNothingBehindTheGate).mockClear();
  vi.mocked(standing.enterPlace).mockResolvedValue();
  await press(page, words.homeStep.found);
  await settled(() => expect(standing.enterPlace).toHaveBeenLastCalledWith("gate"));
  expect(standing.showNothingBehindTheGate).not.toHaveBeenCalled();
  expect(turnTo).not.toHaveBeenCalledWith(null);
});

it("keeps an Enter pressed on Games in the moment its game came to the gate", async () => {
  served.queue = CLOSED_QUEUE;
  served.games = RUNNING;
  const { page, address } = await stand(390, {}, { pathname: GAMES_PATH, state: { isBeneath: true } });
  await settled(() => expect(entriesOn(page)).toHaveLength(1));
  const [, chain, game] = /^\/g\/([^/]+)\/([^/?]+)/.exec(entriesOn(page)[0]!)!;
  holdAtTheGate(`${chain}:${game}`);
  await press(page, words.app.enter);
  expect(useCrossing.getState().heldFor).toBeNull();
  expect(address()).toBeUndefined();
});

it.each([
  { from: "Games", at: undefined },
  { from: "the gate that holds their game", at: "the gate" },
])("says a removed device at $from itself, and signs in again in Enter's place", async ({ at }) => {
  served.queue = CLOSED_QUEUE;
  served.games = RUNNING;
  onTestFinished(() => {
    useAccountStore.getState().setGameplayAccount(null, null);
    useConnectStore.setState(useConnectStore.getInitialState());
  });
  const { page, says } = at
    ? await stand(390, GATE)
    : await stand(390, {}, { pathname: GAMES_PATH, state: { isBeneath: true } });
  await settled(() => expect(entriesOn(page)).toHaveLength(1));
  await act(async () => markGameplayAccountUnavailable(new DeviceRemovedError("0x1")));
  await says(words.profile.deviceRemovedLine);
  expect(entriesOn(page)).toEqual([]);
  expect(buttonSaying(page, words.app.enter)).toBeUndefined();
  await press(page, words.profile.signInAgain);
  await settled(() => expect(useConnectStore.getState().request).toEqual({ next: null }));
});

it.each([
  { on: "a computer", isPhone: false, width: undefined },
  { on: "a phone", isPhone: true, width: 390 },
])("holds a player's own game at the gate, on its Realm's address, until Enter, on $on", async ({ isPhone, width }) => {
  settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: isPhone, isPhone });
  served.queue = CLOSED_QUEUE;
  served.games = RUNNING;
  const { page } = await stand(width, GATE);
  await settled(() => expect(entriesOn(page)[0]).toMatch(/\/hex/));
  expect(gameEntry.primeGameEntry).toHaveBeenCalled();
  expect(standing.buildMeadowBehindTheGate).not.toHaveBeenCalled();
  expect(useCrossing.getState()).toMatchObject({ crossing: "waiting", heldFor: expect.stringContaining(":") });
  await press(page, words.app.enter);
  expect(useCrossing.getState().heldFor).toBeNull();
});
