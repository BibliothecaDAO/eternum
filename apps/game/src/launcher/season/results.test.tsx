import { formatOrdinal, sharedWords } from "@bibliothecadao/types";
import { SEASON_ONE_PLAYERS_PATH } from "@realms-world/identity";
import { realmsAccountAddress } from "@realms-world/identity/account";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const shard = vi.hoisted(() => ({ isListed: false }));
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => {
    if (!shard.isListed) throw new Error("no shard is listed");
    return { url: "https://herald.test", chainId: "0x52" };
  },
}));

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { appQueryClient } from "@/runtime/query-client";
import { leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { ResultsPage } from "../results-page";
import { VictoryView } from "../victory/victory-view";
import { SeasonView } from "./season-view";

const SEASON_ONE = "/results/0x50524f44554354494f4e5f31386564363065633966633533656334-1";
const PLAYTEST = "/results/0x50524f44554354494f4e5f31386530376435323330633539393933-1";
const LISTED = "/results/0x52-3";
const REALMS_ID = "0x2";
const GUARDIAN = { accountClassHash: "0x4", approver: "0x3" };
const OWN = realmsAccountAddress(REALMS_ID, GUARDIAN.accountClassHash, GUARDIAN.approver);
const ENDED_AT = Date.UTC(2026, 10, 20, 12) / 1000;
const LISTED_SEASON = {
  game_id: 3,
  name: "frontier-3",
  mode: "frontier",
  status: "Settled",
  clock_scale: 1,
  season_number: 1,
  player_count: 2,
  clock: { start_settling_at: 0, start_main_at: 1, scheduled_end_at: ENDED_AT, end_at: ENDED_AT },
};
const boardEntry = (address: string, rank: number, total: number) => ({
  address,
  rank,
  order: 1,
  structure_id: String(rank),
  sites_cleared: { total, camps: total, rifts: 0, ruins: 0, beasts: 0, veil_bosses: 0, deep_shadows: 0 },
  chests_earned: 0,
  rewards: { lords: "0", essence: "0", labor: "0" },
  deepest_depth: 0,
  level: 0,
});
const names = { row: null as number | null };
const prized = { is: false };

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
  prized.is = false;
  shard.isListed = false;
  appQueryClient.clear();
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const answers: Record<string, () => object> = {
      "/api/directory": () => ({
        shard: shard.isListed
          ? { url: "https://herald.test", chainId: "0x52", manifest: null, games: [LISTED_SEASON] }
          : null,
      }),
      "/api/guardian": () => GUARDIAN,
      "/games/3/leaderboard": () => ({
        mode: "frontier",
        entries: [
          boardEntry("0xa1", 1, 90),
          { ...boardEntry(OWN, 2, 60), rewards: { lords: "1500", essence: "0", labor: "0" } },
        ],
        prize: prized.is
          ? { pool: "90000", top_n: 3, count: 2, awards: [{ rank: 2, address: OWN, lords: "30000" }] }
          : null,
      }),
      "/api/directory/history": () => ({ games: [], next: null, failures: [] }),
      "/api/profiles": () => ({ profiles: {} }),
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

it("draws the Playtest from its saved board, with no Aspect race and no season number", async () => {
  const page = await open(PLAYTEST);
  await settled(() => expect(page.querySelectorAll("[data-roster] ol > li").length).toBeGreaterThan(0));
  expect(page.textContent).toContain("Playtest · Ended 31 Oct");
  expect(page.textContent).not.toMatch(/Season \d/);
  expect(page.querySelectorAll("[data-aspect-id]")).toHaveLength(0);
  expect(boardIn(page)).toContain(`166${words.result.sitesCleared}`);
  expect(boardIn(page)).not.toContain(words.recap.seasonOneScale);
});

it("shows a player of a listed ended season their place and what they did", async () => {
  shard.isListed = true;
  signIn();
  const page = await open(LISTED);
  await settled(() => expect(resultIn(page)).toContain(`2nd${words.recap.ofRealms("2")}`));
  expect(resultIn(page)).toContain(`60${words.result.sitesCleared}`);
});

it("tells a prized player's prize apart from the LORDS they earned in play", async () => {
  shard.isListed = true;
  prized.is = true;
  signIn();
  const page = await open(LISTED);
  await settled(() => expect(resultIn(page)).toContain(`30,000 ${sharedWords.lords}${words.recap.prize}`));
  expect(resultIn(page)).toContain(`1.5K${sharedWords.lords}`);
});

const SEASON_ONE_END = `${SEASON_ONE}?end`;
const Address = () => {
  const { pathname, search } = useLocation();
  return <output data-address>{`${pathname}${search}`}</output>;
};

it("opens the victory place at the address a season's match ends on", async () => {
  const { page } = await openLauncherPage({ "/results/:id": <ResultsPage /> }, { at: SEASON_ONE_END, land: false });
  await settled(() => expect(page.textContent).toContain(words.aspectPage.won("Havoc")));
  expect(page.querySelector("h1")?.textContent).toBe(words.seasonNamed(1).toUpperCase());
  expect(page.querySelector("[data-roster]")).toBeNull();
});

it("tells a player whose Aspect won their place, Glory and LORDS, and leads to the season's Results", async () => {
  names.row = 37;
  signIn();
  const ended = (
    <>
      <VictoryView />
      <Address />
    </>
  );
  const { page } = await openLauncherPage({ "/results/:id": ended }, { at: SEASON_ONE_END });
  await settled(() => expect(page.querySelector("h1")?.textContent).toBe(words.fightResult.victory.toUpperCase()));
  expect(page.textContent).toContain(`${formatOrdinal(18)}${words.recap.ofAspectRealms("264", "Havoc")}`);
  expect(page.textContent).toContain(`5,228${sharedWords.lords}`);
  await press(page, words.app.results);
  expect(page.querySelector("[data-address]")?.textContent).toBe(SEASON_ONE);
});

it("says there is nothing at an address that names no finished season, and leads home", async () => {
  const { page } = await openLauncherPage({ "/results/:id": <ResultsPage /> }, { at: "/results/unknown", land: false });
  await settled(() => expect(page.textContent).toContain(words.appState.nothingHereLine));
  await press(page, words.app.play);
  expect(page.querySelector("[data-where]")?.textContent).toBe("/");
});
