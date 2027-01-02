import { aspectName, formatCount, formatOrdinal, layerName, sharedWords } from "@bibliothecadao/types";
import { SEASON_ONE_PLAYERS_PATH } from "@realms-world/identity";
import { realmsAccountAddress } from "@realms-world/identity/account";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const shard = vi.hoisted(() => ({ isListed: false, isRace: false, isDown: false }));
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => {
    if (!shard.isListed) throw new Error("no shard is listed");
    return { url: "https://herald.test", chainId: "0x52" };
  },
}));

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { gameRefOf } from "@/shell/herald";
import { deedsOf, type RaceHome } from "@/shell/season-tab/race-home";
import { resultsHref } from "@/shell/season-tab/results-link";
import { appQueryClient } from "@/runtime/query-client";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { ResultsPage } from "../results-page";
import { VictoryView } from "../victory/victory-view";
import { expectedEnd, playtest, SEASON_TWO_NOW } from "@/testing/season-dates";
import { SeasonView } from "./season-view";

const SEASON_ONE = "/results/0x50524f44554354494f4e5f31386564363065633966633533656334-1";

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
const LISTED_RACE = {
  ...LISTED_SEASON,
  aspect_members: { 1: 1, 2: 1, 3: 0, 4: 0 },
  aspect_race: { finish_height: 7_500, season_days: 30, heights: { 1: 10, 2: 20, 3: 0, 4: 0 } },
  player_state: {
    structures: [
      {
        entity_id: 1001,
        category: 1,
        level: 1,
        realm_id: 1,
        coord_x: 0,
        coord_y: 0,
        resources_packed: "0",
        aspect: 2,
        has_wonder: false,
        realm_skin: 0,
        name: "Tulleli",
      },
    ],
  },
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
const prized = { is: false, rank: 2 };

const signIn = () =>
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: REALMS_ID },
      user: { id: REALMS_ID, realmsId: REALMS_ID, address: null, name: "player", email: "player@test" },
    },
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: SEASON_TWO_NOW });
  names.row = null;
  Object.assign(prized, { is: false, rank: 2 });
  Object.assign(shard, { isListed: false, isRace: false, isDown: false });
  appQueryClient.clear();
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const answers: Record<string, () => object> = {
      "/api/directory": () => ({
        shard: shard.isListed
          ? {
              url: "https://herald.test",
              chainId: "0x52",
              manifest: null,
              games: [shard.isRace ? LISTED_RACE : LISTED_SEASON],
            }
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
          ? { pool: "90000", top_n: 3, count: 2, awards: [{ rank: prized.rank, address: OWN, lords: "30000" }] }
          : null,
      }),
      "/api/directory/history": () => ({ games: [], next: null, failures: [] }),
      "/api/profiles": () => ({ profiles: {} }),
      [SEASON_ONE_PLAYERS_PATH]: () => ({ profiles: { 1: { name: "Volcanic", portrait: null } }, own: names.row }),
    };
    if (shard.isDown && pathname.startsWith("/games/")) return new Response("down", { status: 500 });
    const answer = answers[pathname];
    return answer ? Response.json(answer()) : new Response(null, { status: 404 });
  });
});

afterEach(async () => {
  try {
    await leaveLauncherPages();
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    useIdentitySessionStore.setState({ status: "loading", session: null });
  }
});

const open = async (at: string, width?: number) =>
  (await openLauncherPage({ "/results/:id": <SeasonView /> }, { at, width })).page;
const resultIn = (page: HTMLElement) => page.querySelector('[data-result="read"]')?.textContent;
const openOn = async (page: HTMLElement, plate: string) => {
  await settled(() => expect(buttonSaying(page, plate)).toBeDefined());
  await press(page, plate);
};
const openResult = (page: HTMLElement) => openOn(page, words.recap.season);
const HAVOC_WON = words.seasonBoard.wonSeason("Havoc", words.seasonNamed(1));
const boardIn = (page: HTMLElement) => page.querySelector("[data-roster]")?.textContent;

it.each([390, 1440])("draws Season 1 from its saved board with no shard listed, at %ipx", async (width) => {
  const page = await open(SEASON_ONE, width);
  await openOn(page, words.seasonBoard.best);
  await settled(() => expect(boardIn(page)).toContain("Volcanic"));
  expect(page.querySelector("[data-outcome]")?.getAttribute("data-outcome")).toBe(HAVOC_WON);
  expect([...page.querySelectorAll("[data-aspect-id]")].map((card) => card.getAttribute("data-height"))).toEqual([
    "1077",
    "4925",
    "10000",
    "3497",
  ]);
  expect(page.textContent).toContain(formatCount(1204, words.count.player));
  expect(buttonSaying(page, words.recap.season)).toBeUndefined();
});

it("unfolds what Season 1 paid into its four Factions, the most paid first", async () => {
  const page = await open(SEASON_ONE, 390);
  await settled(() => expect(page.textContent).toContain("291,648"));
  await press(page, words.seasonBoard.paid);
  const parts = [
    ["Havoc", 36, "198,842"],
    [aspectName(2), 33, "47,517"],
    ["Insight", 21, "34,519"],
    ["Prowess", 16, "10,770"],
  ] as const;
  const told = parts.map(
    ([name, players, lords]) => `${name}${words.seasonBoard.paidTo(formatCount(players, words.count.player))}${lords}`,
  );
  await settled(() => expect(page.textContent).toContain(told.join("")));
});

it("gives a Season 1 player their place in their Aspect, Glory, LORDS and deeds, and shares them", async () => {
  const share = vi.fn(async () => {});
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { share }));
  names.row = 37;
  signIn();
  const page = await open(SEASON_ONE);
  await openResult(page);
  const field = words.recap.ofAspectRealms("264", "Havoc");
  await settled(() => expect(page.textContent).toContain(`18th ${field}`));
  for (const [value, caption] of [
    ["458", words.aspectPage.glory],
    ["5,228", sharedWords.lords],
    ["340", words.result.sitesCleared],
    ["347", words.recap.heightAdded],
    ["598", words.recap.battles],
    ["3,286", words.recap.tiles],
    [layerName(3), words.result.deepest],
  ])
    expect(resultIn(page)).toContain(`${value}${caption}`);
  await press(page, words.share.share);
  expect(share.mock.calls).toEqual([
    [{ text: `Season 1 · #18 ${field}`, url: new URL(SEASON_ONE, window.location.origin).href }],
  ]);
});

it("rounds personal Progress for display without hiding small Altar shares", () => {
  const base: RaceHome = {
    home: 1,
    progress: 0,
    level: 1,
    deepest: 3,
    quests: 0,
    sites: { total: 0, Camp: 0, Rift: 0, Ruin: 0, Beasts: 0, VeilBoss: 0, DeepShadow: 0 },
    battles: { count: 0, more: false },
    tiles: { count: 0, more: false },
    player: "player",
    aspect: 1,
    rank: 1,
    members: 1,
    glory: 0,
    lords: 0,
  };
  const shown = (progress: number) =>
    deedsOf({ ...base, progress }).find(({ label }) => label === words.recap.heightAdded)?.value;
  expect(shown(347.248852903)).toBe("347");
  expect(shown(4.2)).toBe("4.2");
  expect(shown(0.2)).toBe("0.2");
  expect(shown(66_666_666 / 1e9)).toBe("0.067");
  expect(shown(0)).toBeUndefined();
});

it("draws the Playtest from its saved board, with no Aspect race and no season number", async () => {
  const page = await open(resultsHref(gameRefOf(playtest)));
  await openOn(page, words.standings);
  await settled(() => expect(page.querySelectorAll("[data-roster] ol > li").length).toBeGreaterThan(0));
  expect(page.textContent).toContain(`${words.seasonBoard.sitesAhead(30)} · ${expectedEnd(playtest)}`);
  expect(page.querySelector("[data-outcome]")?.textContent).not.toMatch(/Season \d/);
  expect(page.querySelectorAll("[data-aspect-id]")).toHaveLength(0);
  expect(boardIn(page)).toContain(`166${words.result.sitesCleared}`);
});

it("shows a player of a listed ended season their place and what they did", async () => {
  shard.isListed = true;
  signIn();
  const page = await open(LISTED);
  await openResult(page);
  await settled(() => expect(page.textContent).toContain(`2nd ${words.recap.ofRealms("2")}`));
  expect(resultIn(page)).toContain(`60${words.result.sitesCleared}`);
});

it("tells a prize with the player who won it, and no prize of nothing", async () => {
  shard.isListed = true;
  prized.is = true;
  const page = await open(LISTED);
  await openOn(page, words.standings);
  const rows = () => [...page.querySelectorAll("[data-roster] ol > li")].map((row) => row.textContent);
  await settled(() => expect(rows()).toHaveLength(2));
  expect(rows()[0]).not.toContain(sharedWords.lords);
  expect(rows()[1]).toContain(`30,000 ${sharedWords.lords}`);
});

it.each([
  ["the board's first player won", false, words.seasonBoard.sitesAhead(30)],
  ["the prize names another player the winner", true, null],
])("tells how far ahead the winner was only when %s", async (_, isPrized, ahead) => {
  shard.isListed = true;
  Object.assign(prized, { is: isPrized, rank: 1 });
  const page = await open(LISTED);
  const under = [ahead, expectedEnd(LISTED_SEASON)].filter(Boolean).join(" · ");
  await settled(() =>
    expect(page.querySelector("[data-outcome]")?.textContent).toMatch(new RegExp(`Season 1${under}$`)),
  );
});

it("tells a prized player's prize apart from the LORDS they earned in play", async () => {
  shard.isListed = true;
  prized.is = true;
  signIn();
  const page = await open(LISTED);
  await openResult(page);
  await settled(() => expect(resultIn(page)).toContain(`30,000 ${sharedWords.lords}${words.recap.prize}`));
  expect(resultIn(page)).toContain(`1.5K${sharedWords.lords}`);
});

it.each([
  ["a player's own result", "results", true],
  ["a season's board", "season", false],
])("keeps the cause when %s could not be read", async (_, service, isRace) => {
  const told = vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(shard, { isListed: true, isRace, isDown: true });
  signIn();
  const page = await open(LISTED);
  await openOn(page, isRace ? words.recap.season : words.standings);
  await settled(() => expect(buttonSaying(page, words.tryAgain)).toBeDefined());
  await settled(() =>
    expect(
      told.mock.calls.filter(([said, { service: told } = {}]) => said === "shell_read_failed" && told === service),
    ).toEqual([["shell_read_failed", { service, error: expect.any(Error) }]]),
  );
  told.mockRestore();
});

const SEASON_ONE_END = `${SEASON_ONE}?end`;
const Address = () => {
  const { pathname, search } = useLocation();
  return <output data-address>{`${pathname}${search}`}</output>;
};

it("opens the victory place at the address a season's match ends on", async () => {
  const { page } = await openLauncherPage({ "/results/:id": <ResultsPage /> }, { at: SEASON_ONE_END, land: false });
  await settled(() => expect(page.textContent).toContain(HAVOC_WON));
  expect(page.querySelector("h1")?.textContent).toBe(words.seasonNamed(1));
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
  await settled(() => expect(page.querySelector("h1")?.textContent).toBe(words.fightResult.victory));
  expect(page.textContent).toContain(`${formatOrdinal(18)}${words.recap.ofAspectRealms("264", "Havoc")}`);
  expect(page.textContent).toContain(`5,228${sharedWords.lords}`);
  await press(page, words.app.results);
  expect(page.querySelector("[data-address]")?.textContent).toBe(SEASON_ONE);
});

it("says a season's board could not be read on its victory place, and reads it again on Try again", async () => {
  Object.assign(shard, { isListed: true, isDown: true });
  const { page } = await openLauncherPage(
    { "/results/:id": <ResultsPage /> },
    { at: SEASON_ONE_END.replace(SEASON_ONE, LISTED), land: false },
  );
  await settled(() => expect(page.textContent).toContain(failureLine("results")));
  shard.isDown = false;
  await press(page, words.tryAgain);
  await settled(() => expect(page.textContent).not.toContain(failureLine("results")));
});

it("says there is nothing at an address that names no finished season, and leads home", async () => {
  const { page } = await openLauncherPage({ "/results/:id": <ResultsPage /> }, { at: "/results/unknown", land: false });
  await settled(() => expect(page.textContent).toContain(words.appState.nothingHereLine));
  await press(page, words.app.play);
  expect(page.querySelector("[data-where]")?.textContent).toBe("/");
});
