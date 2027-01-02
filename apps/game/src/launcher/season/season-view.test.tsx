import { flushSync } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DirectoryGame } from "@/shell/herald";
import { launcherLayers } from "@/three/game-ui/game-layers";
import { gameKeyOf } from "@/shell/season-tab/results-link";

const DIRECTORY_DOWN = { data: undefined, isError: true, isPending: false, error: new Error("502"), refetch: vi.fn() };
const BOARD_WAITING = { data: undefined, isError: false, isPending: true };
const NO_HISTORY = { data: [], isError: false, isPending: false };
const shards = vi.hoisted(() => ({
  open: vi.fn(async () => {
    throw new Error("unexpected shard read");
  }),
}));
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: shards.open,
}));
const reads = vi.hoisted(() => ({
  directory: {} as unknown,
  board: {} as unknown,
  settled: {} as unknown,
  boards: {} as Record<number, unknown>,
  player: null as string | null,
}));
vi.hoisted(() =>
  vi.stubGlobal("fetch", (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const names: Record<string, string> = {
      "0x4c21": "Volcanic",
      "0x510f": "djizus",
      "0x6481": "Canzi",
      // Prod's archived Playtest: its first place.
      "0x4c21ba6f5c8e24182ee0eefd56de97ade5f7570041dd0ec7d7d8ece2195cc4": "Volcanic",
      "0x45d6bd2bb5415e3fca5edd5dc00035510d165af218a92ed4cc44e58126d48d7": "Kestrel",
    };
    if (url.pathname.includes("/aspects/")) {
      const asksFailing = url.pathname.includes(`/aspects/${roster.failingAspect}/`);
      if (roster.fail || asksFailing) return Promise.resolve(new Response("down", { status: 503 }));
      return Promise.resolve(Response.json(rosterAnswer(url)));
    }
    const accounts = url.searchParams.get("accounts")?.split(",");
    if (!accounts) return new Promise<Response>(() => {});
    return Promise.resolve(
      Response.json({
        profiles: Object.fromEntries(
          accounts.map((account) => [account, { name: names[account], realmsId: `0x5eed${account.slice(2)}` }]),
        ),
      }),
    );
  }),
);

const roster = vi.hoisted(() => ({
  asked: [] as string[],
  fail: false,
  failingAspect: null as number | null,
  byAspect: {} as Record<
    number,
    {
      total: number;
      members: { rank: number; owner: string; realm: number; home?: number; glory: number; eternal?: bigint }[];
    }
  >,
}));
const SEALED_OWNER = "0x4c21";
const NO_MEMBERS = { total: 0, members: [] };
const rosterAnswer = (url: URL) => {
  roster.asked.push(`${url.pathname}${url.search}`);
  const aspect = Number(url.pathname.match(/\/aspects\/(\d+)\/members/)?.[1] ?? 1);
  const member = (
    rank: number,
    owner: string,
    realm: number,
    glory: number,
    home = realm + 1000,
    eternal?: bigint,
  ) => ({
    rank,
    entity_id: String(home),
    realm_id: realm,
    owner,
    glory: String(BigInt(glory) * RESOURCE_PRECISION_BIGINT),
    ancient_seal: owner === SEALED_OWNER,
    ...(eternal !== undefined && { eternal_glory: String(eternal * RESOURCE_PRECISION_BIGINT) }),
  });
  const custom = roster.byAspect[aspect];
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? 10);
  const entries: NonNullable<typeof custom>["members"] = custom?.members ?? [
    { rank: 1, owner: "0x4c21", realm: 7, glory: 120 },
    { rank: 2, owner: "0x510f", realm: 1, glory: 40 },
  ];
  return {
    game_id: "1",
    aspect,
    total: custom?.total ?? 12,
    offset,
    limit,
    members: entries
      .slice(offset, offset + limit)
      .map(({ rank, owner, realm, home, glory, eternal }) => member(rank, owner, realm, glory, home, eternal)),
  };
};

// Each shard game's board is the test's; an archived season's is the real read, from its file and never a shard.
vi.mock("@/shell/herald", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shell/herald")>();
  return {
    ...actual,
    useDirectory: () => reads.directory,
    useLeaderboards: (games: readonly DirectoryGame[]) => {
      const isArchived = (game: DirectoryGame) => archivedSeason(actual.gameRefOf(game)) !== undefined;
      const archived = games.filter(isArchived);
      const real = actual.useLeaderboards(archived);
      return games.map((game) =>
        isArchived(game) ? real[archived.indexOf(game)] : (reads.boards[game.game_id] ?? reads.board),
      );
    },
    useSettledGames: () => reads.settled,
    useRealmsPlayer: () => ({ data: reads.player }),
  };
});
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: SEASON_TWO_NOW }));
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
  reads.directory = DIRECTORY_DOWN;
  reads.board = BOARD_WAITING;
  reads.settled = NO_HISTORY;
  reads.boards = {};
  reads.player = null;
  roster.asked = [];
  roster.fail = false;
  roster.failingAspect = null;
  roster.byAspect = {};
  shards.open.mockClear();
});
reads.directory = DIRECTORY_DOWN;
reads.board = BOARD_WAITING;
reads.settled = NO_HISTORY;
vi.spyOn(console, "error").mockImplementation(() => undefined);

import { ringsIn } from "@/testing/rings-in";
import { stoodAt } from "@/testing/stood-at";
import { COMPUTER_WINDOWS, expectChatBeside } from "@/testing/chat-beside";
import { buttonSaying, leaveLauncherPages, openLauncherPage, settled } from "@/testing/launcher-page";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { SEASON_ONE } from "@/shell/season-tab/archive/season-one";
import { archivedSeason, SEASON_ZERO } from "@/shell/season-tab/archive/archive";
import { mergeAspectRosters } from "@/shell/season-tab/glory-rows";
import { raceTowersOf } from "@/shell/aspect-cards";
import { aspectRaceStandings } from "@/shell/season";
import { LauncherChat } from "../windows/launcher-chat";
import { expectedEnd, playtest, SEASON_TWO_NOW } from "@/testing/season-dates";
import { SeasonView } from "./season-view";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { type AspectId, aspectName, formatCount, RESOURCE_PRECISION_BIGINT, sharedWords } from "@bibliothecadao/types";

/** Where a row led: the Results address it opened. */
const Opened = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return <button data-opened onClick={() => navigate(-1)}>{`${pathname}${search}`}</button>;
};

const press = (button: HTMLElement) => flushSync(() => button.click());
const pressSaying = async (container: HTMLElement, word: string) => {
  await vi.waitFor(() => expect(buttonSaying(container, word)).toBeDefined());
  press(buttonSaying(container, word)!);
};
const tabSaying = (container: HTMLElement, word: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent === word)!;
const openBoard = (container: HTMLElement) => pressSaying(container, words.season.gloryLeaderboard);
const openBest = (container: HTMLElement) => pressSaying(container, words.seasonBoard.best);
const openPast = (container: HTMLElement) => pressSaying(container, words.season.pastSeasons);
const opens = (container: HTMLElement, path: string) =>
  vi.waitFor(() => expect(container.querySelector("[data-opened]")?.textContent).toBe(path));

const mount = async (width: number, ownHistory = false) => {
  const { page } = await openLauncherPage(
    { "/season": <SeasonView />, "/results/:id": <Opened />, "/p/:player": <Opened /> },
    { at: "/season", width, ownHistory },
  );
  await vi.waitFor(() => expect(page.querySelector('[role="navigation"]')).not.toBeNull());
  return { container: page, unmount: leaveLauncherPages };
};

const mountInTheBrowsersHistory = () => {
  window.history.replaceState(null, "", "/season");
  return mount(1440, true);
};

it("says Season did not answer in the glossary's words, with Try again", async () => {
  const { container, unmount } = await mount(390);
  try {
    expect(container.textContent).toContain(failureLine("season"));
    expect(container.textContent).not.toContain("502");
  } finally {
    await unmount();
  }
});

it("keeps the Season it knows when a later read of the games fails", async () => {
  openShard();
  roster.byAspect = { 1: NO_MEMBERS, 2: NO_MEMBERS, 3: NO_MEMBERS, 4: NO_MEMBERS };
  reads.directory = { ...DIRECTORY_DOWN, data: { games: [raceAt(FRONTIER, ONE_STEP_AHEAD)] } };
  const { container, unmount } = await mount(390);
  try {
    expect(raceStatus(container)).toContain("Day 4 of 30");
    expect(container.textContent).not.toContain(failureLine("season"));
  } finally {
    await unmount();
  }
});

/** Frontier's live season 2, on its 4th day, with no realm on its board. */
const FRONTIER_END = SEASON_TWO_NOW / 1000 + 30 * 86_400;
const FRONTIER = {
  chainId: "0x52",
  game_id: 1,
  name: "frontier-1",
  mode: "frontier",
  status: "Live",
  clock_scale: 1,
  season_number: 2,
  day_index: 3,
  day_ends_at: SEASON_TWO_NOW / 1000 + 3600,
  clock: { start_settling_at: 0, start_main_at: 1, scheduled_end_at: FRONTIER_END, end_at: FRONTIER_END },
  player_count: 0,
  aspect_members: { 1: 0, 2: 0, 3: 0, 4: 0 },
  aspect_race: {
    finish_height: 7_500,
    season_days: 30,
    heights: { 1: 0, 2: 0, 3: 0, 4: 0 },
  },
};
const openShard = () =>
  shards.open.mockImplementation(async () => ({ url: "http://herald.test", chainId: "0x52" }) as never);
const answered = (data: unknown) => ({ data, isError: false, isPending: false });
const raceStatus = (container: HTMLElement) => container.querySelector("[data-season-race]")?.textContent;

it("names the season's day, and says when nobody is on the board", async () => {
  openShard();
  roster.byAspect = { 1: NO_MEMBERS, 2: NO_MEMBERS, 3: NO_MEMBERS, 4: NO_MEMBERS };
  reads.directory = answered({ games: [raceAt(FRONTIER, ONE_STEP_AHEAD)] });
  const { container, unmount } = await mount(1440);
  try {
    expect(raceStatus(container)).toContain("Day 4 of 30");
    expect(sectionNamed(container, "Season 2")).not.toBeNull();
    await openBoard(container);
    await vi.waitFor(() =>
      expect(container.querySelector("[data-roster]")?.textContent).toContain(words.season.boardEmpty),
    );
  } finally {
    await unmount();
  }
});

const sectionNamed = (container: HTMLElement, name: string) => container.querySelector(`section[aria-label="${name}"]`);
const ONE_STEP_AHEAD = { 1: 0, 2: 1, 3: 0, 4: 0 };
const goalOfTheRace = words.seasonBoard.firstTo(FRONTIER.aspect_race.finish_height);
const raceAt = (season: typeof FRONTIER, heights: Record<AspectId, number>) => ({
  ...season,
  aspect_race: { ...season.aspect_race, heights },
});

it.each([390, 1440])("says how the race is won while every Faction stands at 0, at %s wide", async (width) => {
  openShard();
  reads.directory = answered({ games: [FRONTIER] });
  const { container, unmount } = await mount(width);
  try {
    expect(container.textContent).toContain(goalOfTheRace);
    expect(container.textContent).toContain(words.seasonBoard.raise);
  } finally {
    await unmount();
  }
});

it.each([
  ["a Faction has Progress", raceAt(FRONTIER, ONE_STEP_AHEAD), true],
  ["the season is over", { ...raceAt(FRONTIER, { 1: 0, 2: 0, 3: 0, 4: 0 }), status: "Settled" }, false],
])("no longer says how to begin once %s, and tells the goal while it runs", async (_, season, tellsTheGoal) => {
  openShard();
  reads.directory = answered({ games: [season] });
  reads.settled = answered(season.status === "Settled" ? [season] : []);
  const { container, unmount } = await mount(1440);
  try {
    expect(sectionNamed(container, "Season 2")).not.toBeNull();
    expect(raceStatus(container)!.includes(goalOfTheRace)).toBe(tellsTheGoal);
    expect(container.textContent).not.toContain(words.seasonBoard.raise);
  } finally {
    await unmount();
  }
});

it("shows what is left to build while the season runs alone, a player's own Faction apart", () => {
  const byAspect = aspectRaceStandings(FRONTIER.aspect_race, FRONTIER.aspect_members).byAspect;
  const leftToBuild = (running: boolean, ownAspect: AspectId | null) =>
    raceTowersOf(byAspect, { running, ownAspect }).map(({ toCome }) => toCome);
  expect(leftToBuild(true, 3)).toEqual(["others", "others", "own", "others"]);
  expect(leftToBuild(true, null)).toEqual(["others", "others", "others", "others"]);
  expect(leftToBuild(false, 3)).toEqual([null, null, null, null]);
});

const entry = (address: string, rank: number, sites: number) => ({
  address,
  rank,
  order: 1,
  structure_id: String(rank),
  sites_cleared: { total: sites, camps: sites, rifts: 0, ruins: 0, beasts: 0, veil_bosses: 0, deep_shadows: 0 },
  chests_earned: 0,
  rewards: { lords: "0", essence: "0", labor: "0" },
  deepest_depth: 0,
  level: 0,
});
const ENDED_AT = Date.UTC(2026, 9, 31, 9, 46) / 1000;
/** A Frontier season that has ended: the directory lists it until it settles, the history after. */
const ended = (game_id: number, season_number: number, end_at: number, status = "Settled") => ({
  ...FRONTIER,
  game_id,
  name: `frontier-${game_id}`,
  season_number,
  status,
  day_index: null,
  day_ends_at: null,
  clock: { start_settling_at: 0, start_main_at: end_at - 10 * 86_400, scheduled_end_at: end_at, end_at },
});
/** Season 2, ended on 20 November; its board ranks Volcanic, djizus and Canzi, with no prize pool. */
const seasonTwo = (status = "Settled") => ({
  ...ended(2, 2, ENDED_AT + 20 * 86_400, status),
  aspect_race: undefined,
});
const SEASON_TWO_BOARD = {
  data: {
    mode: "frontier",
    entries: [entry("0x4c21", 1, 90), entry("0x510f", 2, 60), entry("0x6481", 3, 30)],
    prize: null,
  },
  isError: false,
  isPending: false,
};
const endedRace = () => ({
  ...ended(1, 1, ENDED_AT + 45 * 86_400),
  player_count: 2,
  aspect_members: { 1: 2, 2: 0, 3: 0, 4: 0 },
  aspect_race: {
    finish_height: 7_500,
    season_days: 30,
    heights: { 1: 7_500, 2: 4_100, 3: 100, 4: 0 },
    winner: 1,
  },
});
const pastRows = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-past-seasons] [data-row] button")].map((row) => row.textContent);

it.each([
  [1440, true],
  [390, false],
])("keeps Join a Faction beside an open list where the page has room, at %i wide", async (width, stays) => {
  openShard();
  reads.directory = answered({ games: [raceAt(FRONTIER, ONE_STEP_AHEAD)] });
  const { container, unmount } = await mount(width);
  const canJoin = () => buttonSaying(container, words.homeStep.found) !== undefined;
  try {
    await vi.waitFor(() => expect(canJoin()).toBe(true));
    await openPast(container);
    await vi.waitFor(() => expect(pastRows(container)).not.toEqual([]));
    expect(canJoin()).toBe(stays);
  } finally {
    await unmount();
  }
});

it.each([
  ["a season is live", [FRONTIER]],
  ["none is", []],
])("names no Blitz while %s", async (_, games) => {
  openShard();
  reads.directory = answered({ games });
  const { container, unmount } = await mount(390);
  try {
    await openPast(container);
    await vi.waitFor(() => expect(pastRows(container)).not.toEqual([]));
    expect(container.textContent).not.toContain(sharedWords.gameModeNames.blitz);
  } finally {
    await unmount();
  }
});

it("with no season live, keeps Season 1's standings and the seasons before it", async () => {
  reads.directory = answered({ games: [] });
  const { container, unmount } = await mount(390);
  try {
    expect(raceStatus(container)).toContain(
      `${words.seasonBoard.progressAhead(5_075, "Luminary")} · ${expectedEnd(SEASON_ONE)}`,
    );
    await openPast(container);
    await vi.waitFor(() =>
      expect(pastRows(container)).toEqual([
        `Season 0${words.aspectPage.won("Kestrel")}${expectedEnd(SEASON_ZERO)}`,
        `${words.season.playtest}${words.aspectPage.won("Volcanic")}${expectedEnd(playtest)}`,
      ]),
    );
  } finally {
    await unmount();
  }
});

it("rings the pictures on a Glory board by eternal Glory, whatever the season's, and none below the first tier", async () => {
  openShard();
  const members = [
    { rank: 1, owner: "0x510f", realm: 1, glory: 32_000, eternal: 999n },
    { rank: 2, owner: SEALED_OWNER, realm: 7, glory: 260, eternal: 5_000n },
    { rank: 3, owner: "0x4c22", realm: 9, glory: 120 },
  ];
  roster.byAspect = { 1: { total: 3, members }, 2: NO_MEMBERS, 3: NO_MEMBERS, 4: NO_MEMBERS };
  reads.directory = { data: { games: [] }, isError: false, isPending: false };
  reads.settled = answered([endedRace()]);
  const { container, unmount } = await mount(1440);
  try {
    await openBest(container);
    const rows = () => [...container.querySelectorAll('[data-roster="0"] ol > li')];
    await vi.waitFor(() => expect(rows()).toHaveLength(3));
    expect(rows().map(ringsIn)).toEqual([[], ["silver"], []]);
  } finally {
    await unmount();
  }
});

const openBesideChat = async (width: number, height: number) => {
  openShard();
  const user = { id: "u", realmsId: "0x5eed", name: "Ysolde", email: "you@mail.test" };
  const opened = { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" };
  useIdentitySessionStore.setState({ status: "signed-in", session: { session: opened, user } });
  roster.byAspect = { 1: NO_MEMBERS, 2: NO_MEMBERS, 3: NO_MEMBERS, 4: NO_MEMBERS };
  reads.directory = { data: { games: [FRONTIER] }, isError: false, isPending: false };
  const beside = (
    <>
      <SeasonView />
      <LauncherChat />
    </>
  );
  const { page } = await openLauncherPage({ "/season": beside }, { at: "/season", width, height });
  await vi.waitFor(() => expect(buttonSaying(page, words.season.gloryLeaderboard)).toBeDefined());
  return {
    page,
    leave: async () => {
      await leaveLauncherPages();
      useIdentitySessionStore.setState({ status: "anonymous", session: null });
    },
  };
};

const seasonPane = (page: HTMLElement) =>
  buttonSaying(page, words.season.gloryLeaderboard)?.closest<HTMLElement>(`section[aria-label="${words.app.season}"]`);

it.each(COMPUTER_WINDOWS)("stands beside the chat, closed and open, on a %ix%i window", async (width, height) => {
  const { page, leave } = await openBesideChat(width, height);
  try {
    expect(seasonPane(page)).toBeInstanceOf(HTMLElement);
    await expectChatBeside(page, () => [
      page.querySelector<HTMLElement>('[role="navigation"]'),
      ...[seasonPane(page)].filter((pane) => pane != null),
      ...page.querySelectorAll<HTMLElement>("[data-aspect-id]"),
    ]);
    expect(seasonPane(page)).toBeInstanceOf(HTMLElement);
  } finally {
    await leave();
  }
});

it.each(COMPUTER_WINDOWS)(
  "keeps one of a list and the chat open, the last pressed, on a %ix%i window",
  async (width, height) => {
    const { page, leave } = await openBesideChat(width, height);
    const chatPane = () => page.querySelector("[data-chat-pane]");
    const board = () => page.querySelector("[data-roster]");
    try {
      await openBoard(page);
      await settled(() => expect(board()).not.toBeNull());
      page.querySelector<HTMLElement>("[data-chat-strip]")!.click();
      await settled(() => expect(chatPane()).not.toBeNull());
      expect(board()).toBeNull();
      page.querySelector<HTMLElement>("[data-aspect-id]")!.click();
      await settled(() => expect(board()).not.toBeNull());
      expect(chatPane()).toBeNull();
    } finally {
      await leave();
    }
  },
);

it("numbers a board's rows with Glory alone, a row at 0 keeping its player", async () => {
  openShard();
  const members = [
    { rank: 1, owner: "0x510f", realm: 1, glory: 320 },
    { rank: 2, owner: SEALED_OWNER, realm: 7, glory: 260 },
    { rank: 3, owner: "0x6481", realm: 9, glory: 0 },
  ];
  roster.byAspect = { 1: { total: 3, members }, 2: NO_MEMBERS, 3: NO_MEMBERS, 4: NO_MEMBERS };
  reads.directory = { data: { games: [] }, isError: false, isPending: false };
  reads.settled = answered([endedRace()]);
  const { container, unmount } = await mount(1440);
  try {
    await openBest(container);
    const rows = () => [...container.querySelectorAll('[data-roster="0"] ol > li')].map((row) => row.textContent);
    const figures = ["1djizus320", "2Volcanic260", "Canzi0"];
    await vi.waitFor(() => expect(rows()).toEqual(figures.map((row) => `${row}${words.aspectPage.glory}`)));
  } finally {
    await unmount();
  }
});

it("opens a player from a finished season's board on that season, and comes back to the same board", async () => {
  openShard();
  const members = [
    { rank: 1, owner: "0x6481", realm: 1, glory: 320 },
    { rank: 2, owner: SEALED_OWNER, realm: 7, glory: 260 },
  ];
  roster.byAspect = { 1: { total: 2, members }, 2: NO_MEMBERS, 3: NO_MEMBERS, 4: NO_MEMBERS };
  reads.directory = { data: { games: [] }, isError: false, isPending: false };
  reads.settled = answered([endedRace()]);
  const { container, unmount } = await mountInTheBrowsersHistory();
  try {
    await openBest(container);
    await vi.waitFor(() => expect(tabSaying(container, aspectName(1))).toBeDefined());
    press(tabSaying(container, aspectName(1)));
    const board = () => container.querySelector('[data-roster="1"]');
    await vi.waitFor(() => expect(board()?.textContent).toContain("Canzi"));
    press(board()!.querySelector<HTMLButtonElement>("ol > li button")!);
    await opens(container, `/p/qc7af5?season=${gameKeyOf({ chainId: FRONTIER.chainId, gameId: endedRace().game_id })}`);
    press(container.querySelector<HTMLElement>("[data-opened]")!);
    await vi.waitFor(() => expect(board()?.textContent).toContain("Canzi"));
  } finally {
    await unmount();
  }
});

const placesInSight = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-roster="0"] ol > li')].map((row) => Number(row.getAttribute("aria-posinset")));

const scrollBoard = (container: HTMLElement, deltaY: number) => {
  const row = container.querySelector<HTMLElement>('[data-roster="0"] ol > li')!;
  const { left, top } = stoodAt(row);
  const [clientX, clientY] = [left + 10, top + 10];
  row.dispatchEvent(new WheelEvent("wheel", { deltaY, clientX, clientY, bubbles: true, cancelable: true }));
  launcherLayers.advance(10);
};

it("comes back to a player far down the board, and opens it from the top when pressed anew", async () => {
  openShard();
  const members = Array.from({ length: 200 }, (_, index) => ({
    rank: index + 1,
    owner: `0x${(0x6481 + index).toString(16)}`,
    realm: index + 1,
    glory: 2_000 - index,
  }));
  roster.byAspect = { 1: { total: 200, members }, 2: NO_MEMBERS, 3: NO_MEMBERS, 4: NO_MEMBERS };
  reads.directory = { data: { games: [] }, isError: false, isPending: false };
  reads.settled = answered([endedRace()]);
  const { container, unmount } = await mountInTheBrowsersHistory();
  try {
    await openBest(container);
    await vi.waitFor(() => expect(placesInSight(container)).toContain(1));
    scrollBoard(container, 5_000);
    const left = placesInSight(container);
    expect(left).not.toContain(1);
    const fifth = () => container.querySelectorAll<HTMLButtonElement>('[data-roster="0"] ol > li button')[4];
    await vi.waitFor(() => expect(fifth()).toBeDefined());
    press(fifth()!);
    await vi.waitFor(() => expect(container.querySelector("[data-opened]")).not.toBeNull());
    press(container.querySelector<HTMLElement>("[data-opened]")!);
    await vi.waitFor(() => expect(placesInSight(container)).toEqual(left));
    await openBest(container);
    await vi.waitFor(() => expect(placesInSight(container)).toEqual([]));
    await openBest(container);
    await vi.waitFor(() => expect(placesInSight(container)).toContain(1));
  } finally {
    await unmount();
  }
});

it("with a season live, lists the ended ones under Past seasons, last to end first, each with its winner, and a row opens its Results", async () => {
  openShard();
  reads.directory = answered({ games: [{ ...FRONTIER, game_id: 3, season_number: 3 }, seasonTwo("Ended")] });
  reads.settled = answered([seasonTwo()]);
  reads.boards = { 2: answered({ mode: "frontier", entries: [entry("0x510f", 1, 90)], prize: null }) };
  const { container, unmount } = await mount(1440);
  try {
    expect(sectionNamed(container, "Season 3")).not.toBeNull();
    await openPast(container);
    await vi.waitFor(() =>
      expect(pastRows(container)).toEqual([
        `Season 1${words.aspectPage.won("Havoc")}${expectedEnd(SEASON_ONE)}`,
        `Season 2${words.aspectPage.won("djizus")}${expectedEnd(seasonTwo())}`,
        `Season 0${words.aspectPage.won("Kestrel")}${expectedEnd(SEASON_ZERO)}`,
        `${words.season.playtest}${words.aspectPage.won("Volcanic")}${expectedEnd(playtest)}`,
      ]),
    );
    press(container.querySelectorAll<HTMLElement>("[data-past-seasons] [data-row] button")[1]!);
    await opens(container, "/results/0x52-2");
  } finally {
    await unmount();
  }
});

const OWN_STATE = {
  structures: [
    {
      entity_id: 1001,
      category: 1,
      level: 1,
      realm_id: 1,
      coord_x: 0,
      coord_y: 0,
      resources_packed: "0",
      aspect: null,
      has_wonder: false,
      realm_skin: 0,
      name: "Tulleli",
    },
  ],
};

it("opens a player's own season in place once it ended, and offers a watcher none", async () => {
  openShard();
  const ended = endedRace();
  reads.directory = answered({ games: [] });
  reads.settled = answered([{ ...ended, player_state: OWN_STATE }]);
  reads.player = "0x510f";
  const played = await mount(390);
  try {
    await pressSaying(played.container, words.recap.season);
    await vi.waitFor(() => expect(played.container.querySelector("[data-result]")).not.toBeNull());
  } finally {
    await played.unmount();
  }
  reads.settled = answered([ended]);
  const watched = await mount(390);
  try {
    expect(buttonSaying(watched.container, words.recap.season)).toBeUndefined();
  } finally {
    await watched.unmount();
  }
});

it("keeps the last season's final standings while the next is only announced", async () => {
  openShard();
  const start = SEASON_TWO_NOW / 1000 + 86_400;
  const announced = {
    ...FRONTIER,
    game_id: 2,
    season_number: 2,
    status: "Registration",
    day_index: null,
    day_ends_at: null,
    clock: { start_settling_at: start, start_main_at: start, scheduled_end_at: start + 1, end_at: start + 1 },
  };
  reads.directory = answered({ games: [announced] });
  reads.settled = answered([endedRace()]);
  const { container, unmount } = await mount(390);
  try {
    expect(raceStatus(container)).toContain(
      `${words.seasonBoard.progressAhead(3_400, "Luminary")} · ${expectedEnd(endedRace())}`,
    );
    expect(container.querySelector('[data-aspect-id="1"]')?.getAttribute("data-height")).toBe("7500");
  } finally {
    await unmount();
  }
});

it("tells no winning margin for a season that ended with no Faction at the finish", async () => {
  openShard();
  const race = endedRace();
  const unwon = {
    ...race,
    aspect_race: { ...race.aspect_race, heights: { 1: 4_100, 2: 100, 3: 6_400, 4: 0 }, winner: null },
  };
  reads.directory = answered({ games: [] });
  reads.settled = answered([unwon]);
  const { container, unmount } = await mount(1440);
  try {
    expect(raceStatus(container)).toBe(`${words.aspectPage.noFinisher}${expectedEnd(endedRace())}`);
  } finally {
    await unmount();
  }
});

it("names a past season's winner only by the ledger's receipt once winners are fixed: Pending until it lands", async () => {
  openShard();
  reads.directory = answered({ games: [{ ...FRONTIER, game_id: 3, season_number: 3 }] });
  reads.settled = answered([seasonTwo()]);
  const fixed = (count: number, awards: { rank: number; address: string; lords: string }[]) => ({
    ...SEASON_TWO_BOARD,
    data: { ...SEASON_TWO_BOARD.data, prize: { pool: "300", top_n: 3, count, awards } },
  });
  const expectPastRow = async (board: unknown, row: string) => {
    reads.boards = { 2: board };
    const { container, unmount } = await mount(1440);
    try {
      await openPast(container);
      await vi.waitFor(() => expect(pastRows(container)[1]).toBe(row));
    } finally {
      await unmount();
    }
  };
  await expectPastRow(fixed(3, []), `Season 2${words.prizeUnheld.awarding}${expectedEnd(seasonTwo())}`);
  await expectPastRow(
    fixed(3, [{ rank: 1, address: "0x510f", lords: "150" }]),
    `Season 2${words.aspectPage.won("djizus")}${expectedEnd(seasonTwo())}`,
  );
  await expectPastRow(fixed(0, []), `Season 2${expectedEnd(seasonTwo())}`);
});

it("merges Aspect rosters into one global Glory leaderboard sorted by compareAspectMembers", () => {
  const member = (rank: number, entityId: string, realmId: number, owner: string, glory: number) => ({
    rank,
    entity_id: entityId,
    realm_id: realmId,
    owner,
    glory: String(BigInt(glory) * RESOURCE_PRECISION_BIGINT),
    ancient_seal: false,
  });
  const aspectOneMembers = Array.from({ length: 6 }, (_, index) =>
    member(index + 1, String(10 + index), index + 1, "0x4c21", 250 - index * 20),
  );
  const aspectTwoMembers = [
    member(1, "1003", 11, "0x6481", 400),
    member(2, "9", 12, "0x510f", 250),
    ...Array.from({ length: 5 }, (_, index) =>
      member(index + 3, String(200 + index), 13 + index, "0x510f", 200 - index * 20),
    ),
  ];
  const merged = mergeAspectRosters([
    {
      aspect: 1 as const,
      roster: { total: 10, members: aspectOneMembers },
    },
    {
      aspect: 2 as const,
      roster: { total: 8, members: aspectTwoMembers },
    },
  ]);
  expect(merged.total).toBe(18);
  expect(merged.rows).toHaveLength(aspectOneMembers.length + aspectTwoMembers.length);
  expect(merged.rows.slice(0, 4).map((row) => [row.rank, row.aspect, row.member.entity_id, row.member.glory])).toEqual([
    [1, 2, "1003", "400000000000"],
    [2, 2, "9", "250000000000"],
    [3, 1, "10", "250000000000"],
    [4, 1, "11", "230000000000"],
  ]);
});

it("lists every member of a roster longer than one page of Herald's", async () => {
  openShard();
  const members = Array.from({ length: 150 }, (_, index) => ({
    rank: index + 1,
    owner: `0x${(0x7000 + index).toString(16)}`,
    realm: index + 1,
    glory: 1_000 - index,
  }));
  roster.byAspect = { 1: { total: 150, members }, 2: NO_MEMBERS, 3: NO_MEMBERS, 4: NO_MEMBERS };
  reads.directory = {
    data: {
      games: [
        {
          ...FRONTIER,
          player_count: 150,
          aspect_members: { 1: 150, 2: 0, 3: 0, 4: 0 },
          aspect_race: {
            finish_height: 7_500,
            season_days: 30,
            heights: { 1: 6_400, 2: 0, 3: 0, 4: 0 },
          },
        },
      ],
    },
    isError: false,
    isPending: false,
  };
  const { container, unmount } = await mount(1440);
  try {
    await openBoard(container);
    const board = () => container.querySelector('[data-roster="0"]');
    await vi.waitFor(() => expect(board()?.querySelector("ol > li")?.getAttribute("aria-setsize")).toBe("150"));
    expect(container.textContent).toContain(formatCount(150, words.count.player));
    expect(roster.asked).toEqual(
      expect.arrayContaining([
        "/games/1/aspects/1/members?offset=0&limit=100",
        "/games/1/aspects/1/members?offset=100&limit=100",
      ]),
    );
  } finally {
    shards.open.mockImplementation(async () => {
      throw new Error("unexpected shard read");
    });
    await unmount();
  }
});

const NO_MINUTES = { Traveller: 0, Hunter: 0, Worker: 0, Warrior: 0 };
const NO_BOON = { boon: null, banes: [] };

it("combines all four Aspect rosters into the default Global Glory leaderboard with the player's own home alone highlighted, though another holds the same Realm number, and an Aspect's own goal, altar and boons at the head of its board", async () => {
  const { canonicalRealm } = await import("@bibliothecadao/eternum");
  const { aspectName, catalogOrder, sharedWords } = await import("@bibliothecadao/types");
  const ownRealm = canonicalRealm(1);
  const ownAspect = catalogOrder(ownRealm.order).aspect!;
  openShard();
  const otherAspects = ([1, 2, 3, 4] as const).filter((id) => id !== ownAspect);
  roster.byAspect = {
    [ownAspect]: {
      total: 12,
      members: [
        { rank: 1, owner: "0x510f", realm: 1, glory: 320 },
        { rank: 2, owner: "0x4c21", realm: 1, home: 2001, glory: 260 },
      ],
    },
    [otherAspects[0]!]: { total: 18, members: [{ rank: 1, owner: "0x6481", realm: 21, glory: 410 }] },
    [otherAspects[1]!]: { total: 5, members: [] },
    [otherAspects[2]!]: { total: 0, members: [] },
  };
  reads.directory = {
    data: {
      games: [
        {
          ...FRONTIER,
          player_count: 142,
          aspect_members: { 1: 12, 2: 18, 3: 5, 4: 0 },
          aspect_race: {
            finish_height: 7_500,
            season_days: 30,
            heights: { 1: 6_400, 2: 4_100, 3: 100, 4: 0 },
            altar_threshold: 3_000,
            altars: {
              1: { Traveller: 900, Hunter: 0, Worker: 500, Warrior: 0 },
              2: NO_MINUTES,
              3: NO_MINUTES,
              4: NO_MINUTES,
            },
            boons: {
              1: { boon: "Worker", banes: [{ kind: "Warrior", sender: 2 }] },
              2: NO_BOON,
              3: NO_BOON,
              4: NO_BOON,
            },
          },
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
                aspect: null,
                has_wonder: false,
                realm_skin: 0,
                name: "Tulleli",
              },
            ],
          },
        },
      ],
    },
    isError: false,
    isPending: false,
  };
  const { container, unmount } = await mount(1440);
  try {
    expect(container.querySelector("[data-season-race]")).not.toBeNull();
    expect(container.querySelectorAll("[data-aspect-id]")).toHaveLength(4);
    expect(container.querySelector('[data-aspect-id="1"]')?.getAttribute("data-height")).toBe("6400");
    expect(container.textContent).toContain("Day 4 of 30");
    expect(container.textContent).not.toContain("LORDS");
    expect(
      [...container.querySelectorAll("[data-aspect-id][data-own]")].map((card) => card.getAttribute("data-aspect-id")),
    ).toEqual([String(ownAspect)]);
    expect(container.querySelector("[data-aspect-id][data-own]")?.textContent).toContain(
      `${aspectName(ownAspect)} · ${words.app.you}`,
    );
    press(container.querySelector<HTMLElement>('[data-aspect-id="1"]')!);
    const head = () => container.querySelector('[data-aspect-head="1"]')!;
    await vi.waitFor(() => expect(head()).not.toBeNull());
    expect(head().textContent).toContain(formatCount(12, words.count.player));
    expect(head().textContent).toContain(words.seasonBoard.altarLine(1_400, 3_000));
    expect([...head().querySelectorAll("button")].map((chip) => chip.getAttribute("aria-label"))).toEqual([
      sharedWords.boons.Worker.boon,
      sharedWords.boons.Warrior.bane,
    ]);
    press(tabSaying(container, words.season.allPlayers));
    await vi.waitFor(() => expect(container.querySelector("[data-aspect-head]")).toBeNull());
    await vi.waitFor(() => expect(container.querySelector('[data-roster="0"]')?.textContent).toContain("Canzi"));
    expect(container.textContent).toContain(formatCount(35, words.count.player));
    expect(roster.asked.filter((path) => path.includes("/leaderboard"))).toEqual([]);
    expect(roster.asked).toEqual(
      expect.arrayContaining([
        "/games/1/aspects/1/members?offset=0&limit=100",
        "/games/1/aspects/2/members?offset=0&limit=100",
        "/games/1/aspects/3/members?offset=0&limit=100",
        "/games/1/aspects/4/members?offset=0&limit=100",
      ]),
    );
    const board = container.querySelector('[data-roster="0"]')!;
    await vi.waitFor(() => expect(board.textContent).toContain("Volcanic"));
    const [everyone, ownPlace] = board.querySelectorAll("ol");
    const items = [...everyone!.querySelectorAll("li")];
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.hasAttribute("data-own"))).toEqual([false, true, false]);
    expect(items[0]!.textContent).toContain("Canzi");
    expect(items[0]!.textContent).toContain("410");
    expect(items[1]!.textContent).toContain("320");
    expect(ownPlace?.textContent).toContain("320");
    expect(items[2]!.textContent).toContain("Volcanic");
    expect(items[2]!.textContent).toContain("260");
    press(tabSaying(container, aspectName(ownAspect)));
    await vi.waitFor(() =>
      expect(container.querySelector(`[data-roster="${ownAspect}"]`)?.textContent).toContain("12"),
    );
    const ownAspectRows = container.querySelector(`[data-roster="${ownAspect}"] ol`)!.querySelectorAll("li");
    expect([...ownAspectRows].map((row) => row.hasAttribute("data-own"))).toEqual([true, false]);
  } finally {
    shards.open.mockImplementation(async () => {
      throw new Error("unexpected shard read");
    });
    await unmount();
  }
});

it.each([1440, 390])(
  "draws Season 2's goal and 4 Aspect cards from the directory without calling the Season 0 leaderboard at %ipx",
  async (width) => {
    openShard();
    reads.directory = {
      data: {
        games: [
          {
            ...FRONTIER,
            player_count: 142,
            aspect_members: { 1: 40, 2: 38, 3: 34, 4: 30 },
            aspect_race: {
              finish_height: 7_500,
              season_days: 30,
              heights: { 1: 4_100, 2: 6_400, 3: 0, 4: 0 },
            },
          },
        ],
      },
      isError: false,
      isPending: false,
    };
    const { container, unmount } = await mount(width);
    try {
      expect(roster.asked.filter((path) => path.includes("/leaderboard"))).toEqual([]);
      expect(container.querySelector("[data-season-race]")).not.toBeNull();
      expect(container.textContent).not.toContain(words.seasonError);
      const cards = [...container.querySelectorAll("[data-aspect-id]")];
      expect(cards).toHaveLength(4);
      expect(cards.map((card) => card.getAttribute("data-height"))).toEqual(["4100", "6400", "0", "0"]);
      expect([...container.querySelectorAll("[data-cut-words]")].map(({ textContent }) => textContent)).toEqual([]);
      expect(
        [...container.querySelectorAll<HTMLElement>("[data-over-frame]")].map(({ dataset }) => dataset.overFrame),
      ).toEqual([]);
      expect(container.textContent).toContain("Day 4 of 30");
      expect(container.textContent).not.toContain("LORDS");
    } finally {
      shards.open.mockImplementation(async () => {
        throw new Error("unexpected shard read");
      });
      await unmount();
    }
  },
);
it.each([
  [390, true],
  [1440, true],
  [390, false],
  [1440, false],
])(
  "shows any clicked Aspect tab's member Glory roster at %ipx (signedIn=%s) and opens the player's page by their Realms id, never their account, on click",
  async (width, signedIn) => {
    openShard();
    roster.byAspect = {
      1: { total: 12, members: [{ rank: 1, owner: "0x4c21", realm: 7, glory: 120 }] },
      2: {
        total: 18,
        members: [
          { rank: 1, owner: "0x6481", realm: 21, glory: 340 },
          { rank: 2, owner: "0x4c21", realm: 22, glory: 190 },
        ],
      },
      3: { total: 5, members: [] },
      4: { total: 0, members: [] },
    };
    reads.directory = {
      data: {
        games: [
          {
            ...FRONTIER,
            aspect_members: { 1: 12, 2: 18, 3: 5, 4: 0 },
            aspect_race: {
              finish_height: 7_500,
              season_days: 30,
              heights: { 1: 100, 2: 200, 3: 50, 4: 0 },
            },
            player_state: signedIn
              ? {
                  structures: [
                    {
                      entity_id: 1001,
                      category: 1,
                      level: 1,
                      realm_id: 1,
                      coord_x: 0,
                      coord_y: 0,
                      resources_packed: "0",
                      aspect: null,
                      has_wonder: false,
                      realm_skin: 0,
                      name: "Tulleli",
                    },
                  ],
                }
              : null,
          },
        ],
      },
      isError: false,
      isPending: false,
    };
    const { container, unmount } = await mount(width);
    try {
      await openBoard(container);
      const luminaryTab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
        (tab) => tab.textContent === "Luminary",
      )!;
      press(luminaryTab);
      for (const called of ["Canzi", "Volcanic"])
        await vi.waitFor(() => expect(container.querySelector('[data-roster="2"]')?.textContent).toContain(called));
      expect(roster.asked).toContain("/games/1/aspects/2/members?offset=0&limit=100");
      const section = container.querySelector('[data-roster="2"]')!;
      expect(section.textContent).toContain("18");
      expect(section.textContent).toContain("340");
      expect(section.textContent).toContain("190");
      const firstRow = section.querySelector<HTMLButtonElement>("ol > li button")!;
      press(firstRow);
      await opens(container, `/p/qc7af5?season=${gameKeyOf({ chainId: FRONTIER.chainId, gameId: FRONTIER.game_id })}`);
    } finally {
      shards.open.mockImplementation(async () => {
        throw new Error("unexpected shard read");
      });
      await unmount();
    }
  },
);

it("shows honest empty lines for empty global and Aspect boards", async () => {
  const { canonicalRealm } = await import("@bibliothecadao/eternum");
  const { aspectName, catalogOrder } = await import("@bibliothecadao/types");
  const ownAspect = catalogOrder(canonicalRealm(1).order).aspect!;
  openShard();
  roster.byAspect = {
    1: { total: 0, members: [] },
    2: { total: 0, members: [] },
    3: { total: 0, members: [] },
    4: { total: 0, members: [] },
  };
  reads.directory = {
    data: {
      games: [
        {
          ...FRONTIER,
          aspect_members: { 1: 12, 2: 8, 3: 5, 4: 0 },
          aspect_race: {
            finish_height: 7_500,
            season_days: 30,
            heights: { 1: 100, 2: 80, 3: 50, 4: 0 },
          },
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
                aspect: null,
                has_wonder: false,
                realm_skin: 0,
                name: "Tulleli",
              },
            ],
          },
        },
      ],
    },
    isError: false,
    isPending: false,
  };
  const { container, unmount } = await mount(1440);
  try {
    await openBoard(container);
    await vi.waitFor(() =>
      expect(container.querySelector('[data-roster="0"]')?.textContent).toContain(words.season.boardEmpty),
    );
    press(tabSaying(container, aspectName(ownAspect)));
    await vi.waitFor(() =>
      expect(container.querySelector(`[data-roster="${ownAspect}"]`)?.textContent).toContain(
        `No Realms in ${aspectName(ownAspect)} yet.`,
      ),
    );
    const insightTab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (tab) => tab.textContent === "Insight",
    )!;
    press(insightTab);
    await vi.waitFor(() =>
      expect(container.querySelector('[data-roster="4"]')?.textContent).toContain(
        words.season.aspectRosterEmpty("Insight"),
      ),
    );
  } finally {
    shards.open.mockImplementation(async () => {
      throw new Error("unexpected shard read");
    });
    await unmount();
  }
});

it("shows ServiceFailure with Try again on the Global Glory leaderboard when Herald's roster read fails, and recovers on retry", async () => {
  openShard();
  roster.fail = true;
  reads.directory = {
    data: {
      games: [
        {
          ...FRONTIER,
          aspect_members: { 1: 12, 2: 0, 3: 0, 4: 0 },
          aspect_race: {
            finish_height: 7_500,
            season_days: 30,
            heights: { 1: 100, 2: 0, 3: 0, 4: 0 },
          },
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
                aspect: null,
                has_wonder: false,
                realm_skin: 0,
                name: "Tulleli",
              },
            ],
          },
        },
      ],
    },
    isError: false,
    isPending: false,
  };
  const { container, unmount } = await mount(1440);
  try {
    await openBoard(container);
    const section = () => container.querySelector('[data-roster="0"]')!;
    await vi.waitFor(() => expect(section().textContent).toContain(words.seasonError));
    const retry = [...section().querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "Try again",
    )!;
    expect(retry).toBeDefined();
    roster.fail = false;
    press(retry);
    await vi.waitFor(() => expect(section().textContent).toContain("Volcanic"));
  } finally {
    shards.open.mockImplementation(async () => {
      throw new Error("unexpected shard read");
    });
    await unmount();
  }
});

it("shows an Aspect's own roster while another Aspect's read fails", async () => {
  openShard();
  roster.failingAspect = 4;
  reads.directory = answered({ games: [FRONTIER] });
  const { container, unmount } = await mount(1440);
  try {
    await openBoard(container);
    await vi.waitFor(() =>
      expect(container.querySelector('[data-roster="0"]')?.textContent).toContain(words.seasonError),
    );
    const tab = (label: string) =>
      [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find(({ textContent }) => textContent === label)!;
    press(tab(aspectName(2)));
    await vi.waitFor(() => expect(container.querySelector('[data-roster="2"]')?.textContent).toContain("Volcanic"));
    press(tab(aspectName(4)));
    await vi.waitFor(() =>
      expect(container.querySelector('[data-roster="4"]')?.textContent).toContain(words.seasonError),
    );
  } finally {
    await unmount();
  }
});

it("says each Aspect's status is loading between a day's end and the directory's next answer", async () => {
  openShard();
  const boons = {
    1: { boon: "Worker", banes: [{ kind: "Warrior", sender: 2 }] },
    2: NO_BOON,
    3: NO_BOON,
    4: NO_BOON,
  };
  const aspect_race = { ...FRONTIER.aspect_race, boons };
  const day_ends_at = SEASON_TWO_NOW / 1000 - 60;
  reads.directory = answered({ games: [{ ...FRONTIER, aspect_race, day_ends_at }] });
  const { container, unmount } = await mount(390);
  try {
    await vi.waitFor(() => expect(container.querySelector('[data-aspect-id="1"]')).not.toBeNull());
    press(container.querySelector<HTMLElement>('[data-aspect-id="1"]')!);
    const loading = () => [...container.querySelectorAll('[data-aspect-head] [aria-busy="true"]')];
    await vi.waitFor(() => expect(loading()).toHaveLength(1));
    expect(loading()[0]!.getAttribute("aria-label")).toBe(words.seasonBoard.effectsLoading);
    expect(container.querySelector("[data-badge-kind]")).toBeNull();
  } finally {
    await unmount();
  }
});
