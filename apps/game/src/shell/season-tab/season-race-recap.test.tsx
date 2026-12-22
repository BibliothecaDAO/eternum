import { SEASON_ONE_PLAYERS_PATH } from "@realms-world/identity";
import { firstAccountClassOn } from "@realms-world/identity/account";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { aspectName, RESOURCE_PRECISION_BIGINT, sharedWords } from "@bibliothecadao/types";
import type { AspectId } from "@bibliothecadao/types";

vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => ({ url: "https://herald.test/" }),
}));

const GUARDIAN = {
  approver: "0x20b94f1f60aabd0d7538bc5d78b95829603d1c969220385992772be5283ca76",
  accountClassHash: firstAccountClassOn("0x5245414c4d53"),
};
const REALMS_ID = "0x4dcca33a9dcd23f3d11f33c2082297968809f3600f2ea26493e52000233bac8";
const PLAYER = "0x7135b0375449f4d4ba792fb0ed683f501002ec64aa8c742dc90071b5f014992";
const HOME = 70;
const HAVOC_REALM = 1075;

const hex = (value: bigint | number) => `0x${value.toString(16)}`;
const glory = (points: number) => BigInt(points) * RESOURCE_PRECISION_BIGINT;

const herald = {
  paid: 50_000n * 10n ** 18n,
  ownGlory: 250,
  rivalGlory: 750,
  sites: [7, 7, 9, 11],
  battles: 22,
  battlesGoOn: false,
  fails: false,
  settled: false,
};

const member = (rank: number, entity: number, points: number, owner: string) => ({
  rank,
  entity_id: String(entity),
  realm_id: HAVOC_REALM,
  owner,
  glory: String(glory(points)),
  ancient_seal: false,
});

const event = (value: Record<string, unknown>, index: number) => ({
  block_number: index,
  event_index: 0,
  transaction_index: 0,
  game_id: "3",
  model: "StoryEvent",
  transaction_hash: "0x1",
  value,
});

const historyPage = (url: URL) => {
  const items =
    url.searchParams.get("story") === "SitePayout"
      ? herald.sites.map((category, index) => event({ story: { SitePayout: { category: hex(category) } } }, index))
      : url.searchParams.get("model") === "BattleEvent"
        ? Array.from({ length: herald.battles }, (_, index) => event({}, index))
        : [];
  const more = url.searchParams.get("model") === "BattleEvent" && herald.battlesGoOn;
  return { items, limit: 500, next_cursor: more ? "5:0:0" : null, complete_through_block: 9 };
};

const snapshot = {
  game_id: "3",
  confirmed_block: 9,
  models: [
    {
      model: "Structure",
      rows: [{ key: "0x1", value: { entity_id: hex(HOME), base: { level: 1 }, metadata: { deepest_depth: 2 } } }],
    },
    { model: "RaceMember", rows: [{ key: "0x1", value: { entity_id: hex(HOME), contribution: hex(glory(310)) } }] },
    {
      model: "QuestProgress",
      rows: [
        { key: "0x1", value: { home: hex(HOME), completed_level: 1 } },
        { key: "0x2", value: { home: hex(HOME), completed_level: 0 } },
      ],
    },
  ],
};

const answerHerald = (url: URL): unknown => {
  const roster = url.pathname.match(/aspects\/(\d)\/members$/);
  if (roster) {
    const aspect = Number(roster[1]);
    const members =
      aspect === 3
        ? [member(1, 71, herald.rivalGlory, "0xb0b"), member(2, HOME, herald.ownGlory, PLAYER)]
        : aspect === 2
          ? [member(1, 81, 900, "0xa11ce")]
          : [];
    return { game_id: "3", aspect, total: members.length, offset: 0, limit: 100, members };
  }
  if (url.pathname.endsWith("/snapshot")) return snapshot;
  if (url.pathname.endsWith("/history")) return historyPage(url);
  return {
    game_id: "3",
    players: 1_188,
    realms: 1_188,
    transactions: { total: 542_000, days: [] },
    tiles_explored: 432_555,
    battles: 49_210,
  };
};

const refusesSettled = (url: URL): boolean =>
  herald.settled && url.pathname === "/games/3/snapshot" && !!url.searchParams.get("models")?.includes("QuestProgress");

const seasonOne: { own: number | null; heraldReads: string[] } = { own: null, heraldReads: [] };

vi.stubGlobal("fetch", async (input: string | URL | Request) => {
  const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
  if (url.host === "herald.test") seasonOne.heraldReads.push(url.pathname);
  if (url.pathname === SEASON_ONE_PLAYERS_PATH)
    return Response.json({ profiles: { 2: { name: "Ser Galen", portrait: null } }, own: seasonOne.own });
  if (url.host === "herald.test") {
    if (herald.fails) return new Response("", { status: 404 });
    if (refusesSettled(url)) return Response.json({ error: "game_finalized" }, { status: 409 });
    return Response.json(answerHerald(url));
  }
  if (url.pathname === "/api/guardian")
    return seasonOne.own === null ? Response.json(GUARDIAN) : new Response(null, { status: 503 });
  if (url.pathname === "/api/profiles") return Response.json({ profiles: {} });
  return new Response(null, { status: 401 });
});

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { readsSettled } from "@/testing/settles";
import { words } from "@/ui/design-system/kit/words";

import { setViewportWidth } from "../frame/test-viewport";
import { type AspectSeasonGame, gameRefOf } from "../herald";
import { seasonRewardLedgerKey } from "../value/season-reward";
import { SEASON_ONE, seasonOneRealmName } from "./archive/season-one";
import { useRaceHome } from "./race-home";
import { resultsHref } from "./results-link";
import { ResultsPage } from "./results-page";
import { SeasonRaceRecap } from "./season-race-recap";

const RACE: AspectSeasonGame = {
  chainId: "0x1",
  game_id: 3,
  name: "frontier-1",
  mode: "frontier",
  status: "Ended",
  clock_scale: 1,
  season_number: 1,
  clock: { start_settling_at: 0, start_main_at: 1_796_212_800, scheduled_end_at: 1_800_532_800, end_at: 1_797_202_800 },
  player_count: 1_188,
  player_state: null,
  aspect_members: { 1: 356, 2: 313, 3: 261, 4: 258 },
  aspect_race: {
    finish_height: 10_000,
    season_days: 18,
    heights: { 1: 800, 2: 4_857, 3: 10_000, 4: 3_220 },
    triumph_percents: { 1: 200, 2: 200, 3: 50, 4: 200 },
    winner: 3,
  },
} as unknown as AspectSeasonGame;

const OWN_RACE = {
  ...RACE,
  player_state: {
    registered: true,
    settled: true,
    structures: [{ category: 1, entity_id: HOME, realm_id: HAVOC_REALM, name: "Ossyulkyyvlash", level: 1, aspect: 3 }],
  },
} as unknown as AspectSeasonGame;

const signIn = () =>
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: REALMS_ID, name: "NightTester", email: "a@example.invalid" },
    },
  });

let unmount: () => Promise<void> = async () => {};
beforeEach(() => {
  vi.spyOn(identityClient, "getSession").mockImplementation(async () => useIdentitySessionStore.getState().session);
  Object.assign(herald, {
    paid: 50_000n * 10n ** 18n,
    ownGlory: 250,
    sites: [7, 7, 9, 11],
    battles: 22,
    battlesGoOn: false,
    fails: false,
    settled: false,
  });
  Object.assign(seasonOne, { own: null, heraldReads: [] });
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
});
afterEach(() => unmount());

const recapOf = (game: AspectSeasonGame) => (
  <SeasonRaceRecap game={game} actions={(posts) => <button>{posts ? "quiet continue" : "gold continue"}</button>} />
);

const mount = async (game: AspectSeasonGame, page: ReactNode = recapOf(game)) => {
  setViewportWidth(1440);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  for (const viewer of [REALMS_ID, null])
    client.setQueryData(["shell", "directory", viewer], { games: [game], failures: [] });
  client.setQueryData(seasonRewardLedgerKey(game.chainId, game.game_id, HOME), {
    postedAt: 1,
    closed: false,
    paid: herald.paid > 0n ? { wallet: "0xb5", amount: herald.paid } : null,
    transactionHash: null,
  });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[resultsHref(gameRefOf(game))]}>
          <Routes>
            <Route path="/results/:id" element={page} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await readsSettled(client);
  await vi.waitFor(() => expect(host.querySelector('[role="status"]')).toBeNull());
  unmount = async () => {
    await act(async () => root.unmount());
    host.remove();
  };
  return host;
};

const card = (host: HTMLElement, name: string) => host.querySelector<HTMLElement>(`[data-card="${name}"]`)!;
const tiles = (host: HTMLElement) =>
  [...host.querySelector("[data-race-deeds]")!.children].map((tile) => tile.textContent);
const podium = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLElement>("[data-race-aspect]")].map((row) => [
    Number(row.dataset.raceAspect) as AspectId,
    ...[...row.querySelectorAll("[data-race-figure]")].map((count) => count.textContent),
  ]);

it("gives a player the four cards of their own season: their Glory's place and prize, the Aspects, their sites and deeds", async () => {
  signIn();
  const host = await mount(OWN_RACE);
  expect(host.querySelector("h1")?.textContent).toBe(words.aspectPage.won(aspectName(3)));
  expect(host.querySelector<HTMLElement>("h1 [data-aspect-burst]")?.dataset).toMatchObject({
    aspectBurst: "3",
    won: "own",
  });
  expect(card(host, "place").textContent).toContain("#2");
  expect(card(host, "place").textContent).toContain(words.recap.ofAspectRealms("2", aspectName(3)));
  expect(card(host, "place").textContent).toContain("50,000");
  expect(podium(host)).toEqual([
    [3, "10,000"],
    [2, "4,857"],
    [4, "3,220"],
    [1, "800"],
  ]);
  expect(host.querySelector<HTMLElement>("[data-race-aspect][data-own]")?.dataset.raceAspect).toBe("3");
  expect(card(host, "sites").textContent).toContain("4");
  expect(tiles(host)).toEqual([
    `250${words.aspectPage.glory}`,
    `310${words.recap.heightAdded}`,
    `22${words.recap.battles}`,
    `1${words.recap.quests}`,
  ]);
  expect(host.textContent).toContain("quiet continue");
});

it("names the LORDS a player was paid on their place card, and none before the race pays them", async () => {
  signIn();
  expect(card(await mount(OWN_RACE), "place").textContent).toContain("50,000");
  await unmount();
  herald.paid = 0n;
  const place = card(await mount(OWN_RACE), "place");
  expect(place.textContent).toContain("#2");
  expect(place.textContent).not.toContain("50,000");
});

it("gives a player the same four cards once the season is settled and Herald holds their quests in its review alone", async () => {
  signIn();
  herald.settled = true;
  const host = await mount(OWN_RACE);
  expect(card(host, "place").textContent).toContain("#2");
  expect(tiles(host)).toEqual([
    `250${words.aspectPage.glory}`,
    `310${words.recap.heightAdded}`,
    `22${words.recap.battles}`,
    `1${words.recap.quests}`,
  ]);
});

it("names the LORDS paid to a player who earned Progress and no Glory, with no place", async () => {
  signIn();
  herald.ownGlory = 0;
  const place = card(await mount(OWN_RACE), "place");
  expect(place.textContent).toContain(`${words.recap.prize} · 50,000 ${sharedWords.lords}`);
  expect(place.textContent).not.toContain("#");
});

it("gives a player who earned no Glory and was paid nothing their Aspect and who won, with no number and no prize", async () => {
  signIn();
  Object.assign(herald, { ownGlory: 0, paid: 0n });
  const place = card(await mount(OWN_RACE), "place");
  expect(place.textContent).toContain(words.seasonReward.youPlayedFor(aspectName(3)));
  expect(place.querySelector("[data-race-winner]")?.textContent).toBe(words.aspectPage.won(aspectName(3)));
  expect([place.textContent?.includes("#"), place.textContent?.includes(words.recap.prize)]).toEqual([false, false]);
  await unmount();

  const lost = {
    ...OWN_RACE,
    aspect_race: { ...OWN_RACE.aspect_race, heights: { 1: 800, 2: 10_000, 3: 4_857, 4: 3_220 }, winner: 2 },
  };
  const losing = card(await mount(lost as AspectSeasonGame), "place");
  expect(losing.textContent).toContain(words.seasonReward.youPlayedFor(aspectName(3)));
  expect(losing.querySelector("[data-race-winner]")?.textContent).toBe(words.aspectPage.won(aspectName(2)));
});

it("leaves a player with cards their sharing on Results, with no Continue beside it; a visitor has Continue", async () => {
  const steps = async () => {
    const host = await mount(OWN_RACE, <ResultsPage />);
    return [...host.querySelectorAll("[data-kind]")].map((step) => step.textContent);
  };
  signIn();
  const own = await steps();
  expect(own.some((step) => step?.includes(words.share.post))).toBe(true);
  expect(own).not.toContain(words.continue);
  await unmount();

  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  expect((await steps()).at(-1)).toBe(words.continue);
});

it("gives a player who fought but cleared no site and earned no Glory their own cards too", async () => {
  signIn();
  Object.assign(herald, { ownGlory: 0, sites: [] });
  const host = await mount(OWN_RACE);
  expect(card(host, "place")).not.toBeNull();
  expect(tiles(host)).toContain(`22${words.recap.battles}`);
});

it("draws the shared image from the same facts at every redraw, so a running clock never makes it again", async () => {
  signIn();
  const drawn: unknown[] = [];
  const Reader = ({ turn }: { turn: number }) => {
    const read = useRaceHome(OWN_RACE);
    if (read.state === "read") drawn.push(read.home);
    return <b>{turn}</b>;
  };
  const root = createRoot(document.createElement("div"));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const draw = (turn: number) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Reader turn={turn} />
        </QueryClientProvider>,
      ),
    );
  await draw(0);
  await vi.waitFor(() => expect(drawn.length).toBeGreaterThan(0));
  await draw(1);
  await draw(2);
  expect(drawn.length).toBeGreaterThan(2);
  expect(new Set(drawn).size).toBe(1);
  await act(async () => root.unmount());
});

it("says at least how many battles when Herald holds more than the one page it reads", async () => {
  signIn();
  Object.assign(herald, { battles: 500, battlesGoOn: true });
  const host = await mount(OWN_RACE);
  expect(tiles(host)).toContain(`500+${words.recap.battles}`);
});

it("shows a visitor the season itself: its Aspects, their members, what was done in it and the first Realm of each", async () => {
  const host = await mount(RACE);
  expect(host.querySelector('[data-card="place"]')).toBeNull();
  expect(podium(host).map(([aspect]) => aspect)).toEqual([3, 2, 4, 1]);
  const rows = (name: string) =>
    [...card(host, name).querySelectorAll<HTMLElement>("[data-field-aspect]")].map((row) => [
      Number(row.dataset.fieldAspect),
      row.lastElementChild?.textContent,
    ]);
  expect(rows("field")).toEqual([
    [3, "261"],
    [2, "313"],
    [4, "258"],
    [1, "356"],
  ]);
  expect(rows("haul")).toEqual([
    [3, "750"],
    [2, "900"],
  ]);
  expect(card(host, "sites").textContent).toContain(`18${words.recap.daysRun}`);
  expect(host.textContent).toContain("gold continue");
});

it("names the podium once when no Aspect finished, on a player's card and on a visitor's", async () => {
  const unwon = {
    ...OWN_RACE,
    aspect_race: { ...OWN_RACE.aspect_race, heights: { 1: 800, 2: 4_857, 3: 4_100, 4: 3_220 }, winner: null },
  } as AspectSeasonGame;
  const headOf = (host: HTMLElement) =>
    [...card(host, "podium").children].slice(0, -1).map((element) => element.textContent);
  signIn();
  expect(headOf(await mount(unwon))).toEqual([`2 · ${words.recap.cardNames.podium}`]);
  await unmount();
  expect(headOf(await mount({ ...unwon, player_state: null }))).toEqual([words.recap.cardNames.podium]);
});

it("says the player's results could not be read, with a retry, never the visitor's view in their place", async () => {
  signIn();
  herald.fails = true;
  const host = await mount(OWN_RACE);
  expect(host.querySelector("[data-recap-overview]")).toBeNull();
  herald.fails = false;
  const retry = [...host.querySelectorAll("button")].find((button) => button.textContent === words.tryAgain)!;
  await act(async () => retry.click());
  await vi.waitFor(() => expect(host.querySelector('[data-card="place"]')).not.toBeNull());
});

it("shows Season 1's results from the saved board, with no chain read, and says once that its Glory is at the new scale", async () => {
  signIn();
  seasonOne.own = 2;
  const host = await mount(SEASON_ONE as AspectSeasonGame, <ResultsPage />);
  await vi.waitFor(() => expect(card(host, "place")).not.toBeNull());
  expect(card(host, "place").textContent).toContain("#2");
  expect(tiles(host)[0]).toContain(words.aspectPage.glory);
  expect(host.textContent!.split(words.recap.seasonOneScale)).toHaveLength(2);
  expect(seasonOne.heraldReads).toEqual([]);
});

it("shows Season 1 to a visitor from the saved board, and never says another season was rescaled", async () => {
  const visitor = await mount(SEASON_ONE as AspectSeasonGame, <ResultsPage />);
  expect([...visitor.querySelectorAll("h1")].map((heading) => heading.textContent)).toContain(
    words.aspectPage.won(aspectName(3)),
  );
  expect(visitor.textContent).toContain(seasonOneRealmName(1));
  expect(seasonOne.heraldReads).toEqual([]);
  await unmount();
  expect((await mount(RACE)).textContent).not.toContain(words.recap.seasonOneScale);
});
