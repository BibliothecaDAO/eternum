import { sharedWords } from "@bibliothecadao/types";
import { SEASON_ONE_PLAYERS_PATH } from "@realms-world/identity";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const viewer = vi.hoisted(() => ({ account: null as string | null }));
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: () => Promise.reject(new Error("no shard is listed")),
}));
vi.mock("@/shell/herald", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shell/herald")>()),
  useRealmsPlayer: () => ({ data: viewer.account, isPending: false, isError: false }),
}));

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { appQueryClient } from "@/runtime/query-client";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { SeasonView } from "./season-view";

const SEASON_ONE = "/results/0x50524f44554354494f4e5f31386564363065633966633533656334-1";
const PLAYTEST = "/results/0x50524f44554354494f4e5f31386530376435323330633539393933-1";
const PLAYTEST_SECOND = "0x510fa645565fc77a784918630a27d0e1c07255b698fb44966ebd0b801439001";
const REALMS_ID = "0x2";
const names = { row: null as number | null };

const signIn = () =>
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: REALMS_ID },
      user: { id: REALMS_ID, realmsId: REALMS_ID, address: null, name: "player", email: "player@test" },
    },
  });

beforeEach(() => {
  names.row = null;
  viewer.account = null;
  appQueryClient.clear();
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const answers: Record<string, () => object> = {
      "/api/directory": () => ({ shard: null }),
      "/api/directory/history": () => ({ games: [], next: null, failures: [] }),
      "/api/profiles": () => ({ profiles: { [PLAYTEST_SECOND]: { name: "djizus", portrait: null } } }),
      [SEASON_ONE_PLAYERS_PATH]: () => ({ profiles: { 1: { name: "Volcanic", portrait: null } }, own: names.row }),
    };
    const answer = answers[pathname];
    return answer ? Response.json(answer()) : new Response(null, { status: 404 });
  });
});

afterEach(async () => {
  await leaveLauncherPages();
  vi.unstubAllGlobals();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const open = async (at: string, width?: number) =>
  (await openLauncherPage({ "/results/:id": <SeasonView /> }, { at, width })).page;
const resultIn = (page: HTMLElement) => page.querySelector('[data-result="read"]')?.textContent;
const boardIn = (page: HTMLElement) => page.querySelector("[data-roster]")?.textContent;

it.each([390, 1440])("draws Season 1 from its saved board with no shard listed, at %ipx", async (width) => {
  const page = await open(SEASON_ONE, width);
  await settled(() => expect(boardIn(page)).toContain("Volcanic"));
  expect(page.textContent).toContain(words.aspectPage.won("Havoc"));
  expect([...page.querySelectorAll("[data-aspect-id]")].map((card) => card.getAttribute("data-height"))).toEqual([
    "1077",
    "4925",
    "10000",
    "3497",
  ]);
  expect(boardIn(page)).toContain(words.season.globalRoster(1204));
  expect(boardIn(page)).toContain(words.recap.seasonOneScale);
  expect(page.querySelector("[data-result]")).toBeNull();
});

it("gives a Season 1 player their place in their Aspect, Glory, LORDS and deeds, and shares them", async () => {
  const share = vi.fn(async () => {});
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { share }));
  names.row = 37;
  signIn();
  const page = await open(SEASON_ONE);
  await settled(() => expect(resultIn(page)).toContain("Ungrim"));
  const field = words.recap.ofAspectRealms("264", "Havoc");
  for (const [value, caption] of [
    ["18th", field],
    ["4,580", words.aspectPage.glory],
    ["5,228", sharedWords.lords],
    ["340", words.result.sitesCleared],
    ["598", words.recap.battles],
    ["3,286", words.recap.tiles],
  ])
    expect(resultIn(page)).toContain(`${value}${caption}`);
  await press(page, words.share.share);
  expect(share.mock.calls).toEqual([
    [{ text: `Season 1 · #18 ${field}`, url: new URL(SEASON_ONE, window.location.origin).href }],
  ]);
});

it("gives a Playtest player their place among its realms, on a board with no Aspect race", async () => {
  viewer.account = PLAYTEST_SECOND;
  const page = await open(PLAYTEST);
  await settled(() => expect(resultIn(page)).toContain(`2nd${words.recap.ofRealms("45")}`));
  expect(page.textContent).toContain("Playtest · Ended 31 Oct");
  expect(page.textContent).not.toMatch(/Season \d/);
  expect(page.querySelectorAll("[data-aspect-id]")).toHaveLength(0);
  expect(resultIn(page)).toContain(`136${words.result.sitesCleared}`);
  expect(boardIn(page)).not.toContain(words.recap.seasonOneScale);
});

it("offers Play where the address names no finished season", async () => {
  const page = await open("/results/unknown");
  await settled(() => expect(page.textContent).toContain(words.appState.nothingHereLine));
  expect(buttonSaying(page, words.app.play)).toBeDefined();
});
