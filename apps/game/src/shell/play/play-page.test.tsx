import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aspectName, aspects, ordersOfAspect, questCatalog, questObjective, realmName } from "@bibliothecadao/types";
import { getRealmNameById } from "@bibliothecadao/eternum";
import { nativeQuestConstants } from "@bibliothecadao/eternum/game-client";
import { words } from "@/ui/design-system/kit/words";

import { FRONTIER_SEASON } from "../../../../../config/source/frontier/season";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";

import { seasonEnded } from "../season";
import type { SeasonCalendar } from "../season-calendar";
import type { DirectoryGame } from "../herald";
import { IdentityRequestError, type SealCodeRefusal } from "@realms-world/identity";

/** A query as the page reads it: answered with `data`, failed, or still on its way. */
type Read<T> = { data: T | undefined; isSuccess: boolean; isError: boolean; error: unknown; refetch: () => void };
const answered = <T,>(data: T): Read<T> => ({ data, isSuccess: true, isError: false, error: null, refetch: vi.fn() });
const failed = <T,>(): Read<T> => ({
  data: undefined,
  isSuccess: false,
  isError: true,
  error: new Error("503"),
  refetch: vi.fn(),
});

const reads = vi.hoisted(() => ({
  signedIn: true,
  identity: null as null | { status: string; session: unknown; error?: unknown; retry?: () => void },
  directory: null as unknown as Read<{ games: DirectoryGame[] }>,
  calendar: {
    data: { phases: [] },
    isSuccess: true,
    isError: false,
    error: null,
    refetch: () => {},
  } as Read<SeasonCalendar>,
  history: null as unknown as Read<{ games: DirectoryGame[]; next: null; failures: { url: string }[] }>,
  settled: null as unknown as Read<DirectoryGame[]>,
  intent: { order: null, members: {} } as { order: number | null; members: Record<number, number> },
  chosen: [] as number[],
  sealHeld: false,
  redeemed: [] as string[],
  joined: null as unknown,
}));

vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  identityClient: {
    getOrderIntent: async () => reads.intent,
    joinedShare: async () => reads.joined,
    createInvite: async () => ({ code: "ABCD2345", aspect: null }),
    inviteClaimOpen: async () => false,
    chooseOrder: async (order: number) => {
      reads.chosen.push(order);
      const nextMembers = { ...reads.intent.members };
      if (reads.intent.order !== null) {
        const previous = (nextMembers[reads.intent.order] ?? 1) - 1;
        if (previous <= 0) delete nextMembers[reads.intent.order];
        else nextMembers[reads.intent.order] = previous;
      }
      nextMembers[order] = (nextMembers[order] ?? 0) + 1;
      reads.intent = { order, members: nextMembers };
      return reads.intent;
    },
    getSealCode: async () => ({ held: reads.sealHeld }),
    redeemSealCode: async (code: string) => {
      reads.redeemed.push(code);
      if (code.trim().toUpperCase() !== "SEAL2345")
        throw new IdentityRequestError(410, "code_unavailable" satisfies SealCodeRefusal);
      reads.sealHeld = true;
      return { held: true, granted: "seal" };
    },
  },
  useIdentitySession: () =>
    reads.identity ??
    (reads.signedIn
      ? { status: "signed-in", session: { user: { id: "u", realmsId: "0x7" } }, error: null }
      : { status: "anonymous", session: null, error: null }),
}));
vi.mock("../herald", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../herald")>()),
  useDirectory: () => reads.directory,
  useRealmsPlayer: () => ({ ...answered(null), data: "0x4a1" }),
  useRecentResults: () => reads.history,
  useSettledGames: () => reads.settled,
  useLeaderboard: () => ({ data: undefined }),
}));
vi.mock("../season-calendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../season-calendar")>()),
  useSeasonCalendar: () => reads.calendar,
}));
const gameEntryPreload = vi.hoisted(() => ({ primeGameEntry: vi.fn() }));
vi.mock("@/game-entry-preload", () => ({ primeGameEntry: gameEntryPreload.primeGameEntry }));

import { identityClient } from "@/hooks/context/identity-session";

import { setViewportWidth } from "../frame/test-viewport";
import { PlayPage } from "./play-page";

import { useConnectStore } from "../sign-in/connect";
import { readsSettled, stateSettles } from "@/testing/settles";

const HUNT = questCatalog.find((quest) => quest.id === nativeQuestConstants.HUNT)!;

const HOUR = 3_600;
const DAY = 24 * HOUR;

const REALM = {
  entity_id: 1,
  name: realmName(1),
  category: 1,
  realm_id: 3098,
  level: 1,
  coord_x: 0,
  coord_y: 0,
  resources_packed: "0",
  aspect: null,
  has_wonder: false,
  realm_skin: 0,
};
const game = (over: Partial<DirectoryGame>): DirectoryGame =>
  ({
    chainId: "0xa",
    game_id: 1,
    name: "frontier-1",
    mode: "frontier",
    status: "Live",
    clock_scale: 1,
    expedition: null,
    clock: {
      start_settling_at: 0,
      start_main_at: 100,
      scheduled_end_at: 4_000_000_000,
      end_at: 4_000_000_000,
    },
    player_count: 10,
    player_state: {
      registered: false,
      settled: false,
      held_realm_id: null,
      has_home_source: false,
      taken_realm_ids: [],
      fragments: null,
      ancient_seal: false,
      structures: [],
    },
    ...over,
  }) as DirectoryGame;
const ownSeason = game({
  player_state: {
    registered: true,
    settled: true,
    held_realm_id: null,
    has_home_source: false,
    taken_realm_ids: [],
    fragments: null,
    ancient_seal: false,
    structures: [REALM],
  },
} as Partial<DirectoryGame>);

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  vi.useRealTimers();
  await cleanup?.();
  cleanup = null;
  reads.signedIn = true;
  reads.identity = null;
  reads.calendar = answered({ phases: [] });
  reads.intent = { order: null, members: {} };
  reads.chosen = [];
  reads.sealHeld = false;
  reads.redeemed = [];
  reads.joined = null;
  gameEntryPreload.primeGameEntry.mockClear();
  useConnectStore.setState({ request: null });
});

beforeEach(() => {
  reads.settled = answered([]);
});

let queries: QueryClient;

const preselected = (container: Element) =>
  [...container.querySelectorAll('[data-aspect][aria-pressed="true"]')].map((card) => card.getAttribute("data-aspect"));

const mount = async (width = 1440) => {
  setViewportWidth(width);
  localStorage.clear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const render = () =>
    act(async () =>
      root.render(
        <QueryClientProvider client={queries}>
          <MemoryRouter initialEntries={["/"]}>
            <Routes>
              <Route path="/" element={<PlayPage />} />
              <Route path="/results/:id" element={<p data-opened-results>opened</p>} />
              <Route path="/g/:chain/:id" element={<p data-entered-game>entered</p>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
  await render();
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return { render, text: () => container.textContent ?? "", container };
};

const settle = async () => {
  await stateSettles(() => expect(queries.isMutating(), "choices in flight").toBe(0));
  await readsSettled(queries);
};

const press = (container: HTMLElement, word: string) =>
  act(async () =>
    [...container.querySelectorAll("button")].find((button) => button.textContent?.includes(word))!.click(),
  );

it("names the player's home on the season's card as the game names it, not by the catalogue Realm its number points at", async () => {
  reads.directory = answered({ games: [ownSeason] });
  reads.history = answered({ games: [], next: null, failures: [] });
  const page = await mount();
  const heading = [...page.container.querySelectorAll("[data-play-item] h3")].map((title) => title.textContent);
  expect(heading).toContain(realmName(1));
  expect(page.text()).not.toContain(getRealmNameById(3098));
});

it("keeps the games that answered usable while the player's results fail, in full or in part", async () => {
  reads.directory = answered({ games: [ownSeason] });
  reads.history = failed();
  const page = await mount();
  expect(page.text()).toContain(words.app.enterRealm);
  expect(page.text()).toContain("Results unavailable.");

  reads.history = answered({ games: [], next: null, failures: [{ url: "https://shard" }] });
  await page.render();
  expect(page.text()).toContain(words.app.enterRealm);
  expect(page.text()).toContain("Results unavailable.");
});

it.each([
  [1, "1 player"],
  [14, "14 players"],
])("counts a season's %i players in the right number on its card (qa-app-2 P3-12)", async (count, says) => {
  reads.directory = answered({ games: [game({ player_count: count })] });
  reads.history = answered({ games: [], next: null, failures: [] });
  const page = await mount();
  const chips = [...page.container.querySelectorAll(".app-chip")].map((chip) => chip.textContent);
  expect(chips).toContain(says);
  expect(page.text()).not.toMatch(/\b1 [Pp]layers\b/);
});

it.each([1440, 390])(
  "renders one procedural 3D race stage with 4 Aspect stat cards at 0 height and rising stages on %ipx, today's quest, and never shows Blitz",
  async (width) => {
    reads.directory = answered({ games: [ownSeason] });
    reads.history = answered({ games: [], next: null, failures: [] });
    const noRace = await mount(width);
    expect(noRace.container.querySelectorAll("[data-race-stage]")).toHaveLength(0);
    expect(noRace.container.querySelectorAll(".hyper-art__svg")).toHaveLength(0);
    expect(noRace.container.querySelector('section[aria-label="Blitz"]')).toBeNull();
    expect(noRace.text()).not.toContain("No Blitz scheduled");
    await cleanup?.();

    reads.directory = answered({
      games: [
        game({
          ...ownSeason,
          aspect_members: { 1: 12, 2: 9, 3: 6, 4: 3 },
          aspect_race: {
            finish_height: 10_000,
            season_days: 50,
            heights: { 1: 0, 2: 0, 3: 0, 4: 0 },
            triumph_percents: { 1: 150, 2: 200, 3: 50, 4: 200 },
          },
        }),
      ],
    });
    const zero = await mount(width);
    expect(zero.container.querySelectorAll("[data-race-stage]")).toHaveLength(1);
    expect(zero.container.querySelectorAll(".hyper-art__svg")).toHaveLength(0);
    expect(zero.container.querySelectorAll(".hyper-tile")).toHaveLength(4);
    expect([...zero.container.querySelectorAll(".hyper-tile")].map((node) => node.getAttribute("data-stage"))).toEqual([
      "0",
      "0",
      "0",
      "0",
    ]);
    await cleanup?.();

    reads.directory = answered({
      games: [
        game({
          ...ownSeason,
          day_index: 11,
          day_ends_at: Math.floor(Date.now() / 1000) + 3_600,
          aspect_members: { 1: 42, 2: 31, 3: 18, 4: 9 },
          aspect_race: {
            finish_height: 10_000,
            season_days: 50,
            heights: { 1: 7_500, 2: 2_500, 3: 0, 4: 0 },
            triumph_percents: { 1: 150, 2: 200, 3: 50, 4: 200 },
          },
          player_state: {
            ...ownSeason.player_state!,
            today_quest: { quest_id: nativeQuestConstants.HUNT, progress: 0, target: 1, labor: 1_500 },
          },
        }),
      ],
    });
    const known = await mount(width);
    expect(known.container.querySelectorAll("[data-race-stage]")).toHaveLength(1);
    expect(known.container.querySelectorAll(".hyper-art__svg")).toHaveLength(0);
    const tiles = [...known.container.querySelectorAll(".hyper-tile")];
    expect(tiles.map((node) => node.getAttribute("data-stage"))).toEqual(["3", "1", "0", "0"]);
    expect(tiles.map((node) => node.querySelectorAll(".aspect-card__pip[data-done]").length)).toEqual([3, 1, 0, 0]);
    expect(tiles.map((node) => node.querySelector(".aspect-card__count")?.textContent)).toEqual([
      "7,500",
      "2,500",
      "0",
      "0",
    ]);
    expect([...known.container.querySelectorAll("[data-race-goal]")].map((goal) => goal.textContent)).toEqual([
      words.seasonBoard.goal(10_000),
    ]);
    expect(known.container.querySelectorAll(`button[aria-label="${words.app.whatsNew}"]`)).toHaveLength(0);
    expect(tiles.map((node) => node.querySelector(".aspect-card__members")?.textContent)).toEqual([
      "42",
      "31",
      "18",
      "9",
    ]);
    expect(known.container.querySelector("[data-play-today]")?.textContent).toContain(
      words.dayBanner.summary(questObjective(HUNT), 0, 1, 1_500),
    );
    expect(known.container.querySelector("[data-play-invite]")).not.toBeNull();
    expect(known.container.querySelectorAll('[role="timer"]')).toHaveLength(1);
    expect(known.text()).not.toContain(words.tomorrowLasts(0).words);
  },
);

it("renders rehearsal games as compact secondary cards under InviteCard with speed badge and secondary Join/Resume actions", async () => {
  const rehearsal = game({
    game_id: 4,
    name: "rehearsal-4x",
    clock_scale: 4,
    day_index: 2,
    day_ends_at: Math.floor(Date.now() / 1000) + 3_600,
    player_count: 18,
  });
  reads.directory = answered({ games: [ownSeason, rehearsal] });
  reads.history = answered({ games: [], next: null, failures: [] });
  const joinable = await mount();
  const sidePanels = [...joinable.container.querySelectorAll(".play-side > *")];
  expect(sidePanels.at(-1)?.querySelector("[data-play-rehearsal]")).not.toBeNull();
  const card = joinable.container.querySelector('[data-play-item="0xa:4"]')!.closest(".app-panel")!;
  expect(card.querySelector(".app-panel__head h2")?.textContent).toBe(words.play.rehearsal);
  expect(card.textContent).not.toContain("rehearsal-4x");
  expect(card.textContent).toContain(words.play.rehearsalBadge("4×"));
  expect(card.textContent).toContain("Day 3 · 18 players");
  const joinBtn = card.querySelector<HTMLButtonElement>("button")!;
  expect(joinBtn.textContent).toBe(words.play.joinRehearsal);
  expect(joinBtn.dataset.kind).toBe("secondary");
  expect(card.querySelector('button[data-kind="primary"]')).toBeNull();
  await cleanup?.();

  const mineRehearsal = game({
    ...rehearsal,
    player_state: ownSeason.player_state,
  });
  reads.directory = answered({ games: [ownSeason, mineRehearsal] });
  const resumable = await mount();
  const mineCard = resumable.container.querySelector('[data-play-item="0xa:4"]')!.closest(".app-panel")!;
  expect(mineCard.textContent).toContain("Day 3 · 18 players");
  const resumeBtn = mineCard.querySelector<HTMLButtonElement>("button")!;
  expect(resumeBtn.textContent).toBe("Resume");
  expect(resumeBtn.dataset.kind).toBe("secondary");
  await cleanup?.();

  reads.signedIn = false;
  reads.directory = answered({ games: [ownSeason, rehearsal] });
  const signedOut = await mount();
  const signedOutBtn = signedOut.container
    .querySelector('[data-play-item="0xa:4"]')!
    .querySelector<HTMLButtonElement>("button")!;
  expect(signedOutBtn.textContent).toBe(words.play.joinRehearsal);
  await act(async () => signedOutBtn.click());
  expect(gameEntryPreload.primeGameEntry).toHaveBeenCalledTimes(1);
  expect(useConnectStore.getState().request?.next).toBe("/g/0xa/4");
});

it("shows unseen ended Frontier season results beside a live Frontier lead", async () => {
  const ended = game({
    ...ownSeason,
    game_id: 2,
    season_number: 1,
    status: "Ended",
    clock: {
      start_settling_at: 0,
      start_main_at: 100,
      scheduled_end_at: 1_700_000_000,
      end_at: 1_700_000_000,
    },
  });
  reads.directory = answered({ games: [ownSeason, ended] });
  reads.history = answered({ games: [], next: null, failures: [] });
  const page = await mount();
  const resultRow = page.container.querySelector('[data-play-item="0xa:2"]');
  expect(resultRow).not.toBeNull();
  const button = resultRow?.querySelector<HTMLButtonElement>('button[data-play-verb="results"]');
  expect(button?.textContent).toBe("Results");
  await act(async () => button!.click());
  expect(page.container.querySelector("[data-opened-results]")).not.toBeNull();
});

it.each(["Registration", "Live"] as const)("offers no entry for a retired Eternum game in %s", async (status) => {
  const retired = game({
    game_id: 9,
    mode: "eternum",
    status,
    player_state: { ...ownSeason.player_state, registered: true },
  } as Partial<DirectoryGame>);
  reads.directory = answered({ games: [ownSeason, retired] });
  reads.history = answered({ games: [], next: null, failures: [] });
  const page = await mount();
  expect(page.container.querySelector('[data-play-item="0xa:9"]')).toBeNull();
  expect(page.container.querySelector('section[aria-label="Eternum"]')).toBeNull();
  expect(page.container.querySelector('[data-play-verb="resume"]')?.textContent).toBe(words.app.enterRealm);
});

it("says the season calendar did not answer when it fails", async () => {
  reads.directory = answered({ games: [ownSeason] });
  reads.history = answered({ games: [], next: null, failures: [] });
  reads.calendar = failed();
  const page = await mount();
  expect(page.text()).toContain(words.seasonError);
});

describe("the season's countdown, while its first day is ahead and Play has no game to lead with", () => {
  const now = Math.floor(Date.now() / 1000);
  const startsAt = now + 14 * DAY + 3 * HOUR + 20 * 60 + 9;
  const seasonFrom = (from: number, season = 2): SeasonCalendar => ({
    phases: [
      {
        phase: "frontier",
        season,
        startsAt: new Date(from * 1000).toISOString(),
        endsAt: new Date((from + 50 * DAY) * 1000).toISOString(),
      },
    ],
  });
  const liveTestnet = (mine = false) =>
    game({
      game_id: 4,
      name: "testnet-1795479180",
      clock_scale: 1,
      player_count: 18,
      ...(mine ? { player_state: ownSeason.player_state } : {}),
    });
  const quietPlay = () => {
    reads.history = answered({ games: [], next: null, failures: [] });
  };
  const clockUnits = (container: HTMLElement) =>
    ["days", "hours", "minutes", "seconds"].map(
      (unit) => container.querySelector(`[data-countdown-unit="${unit}"] .countdown-clock__value`)?.textContent,
    );

  it("ticks the live countdown every second with role=timer and aria-label", async () => {
    vi.useFakeTimers();
    const baseMs = Date.UTC(2026, 10, 23, 12, 0, 0);
    vi.setSystemTime(baseMs);
    const fixedNow = Math.floor(baseMs / 1000);
    const fixedStartsAt = fixedNow + 8 * DAY + 14 * HOUR + 5 * 60 + 9;
    reads.signedIn = false;
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(fixedStartsAt));
    quietPlay();
    const page = await mount();
    const timer = page.container.querySelector('[role="timer"]')!;
    expect(timer.getAttribute("aria-label")).toBe("Starts in 8d 15h");
    expect(clockUnits(page.container)).toEqual(["08", "14", "05", "09"]);

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(clockUnits(page.container)).toEqual(["08", "14", "05", "08"]);

    await act(async () => {
      vi.advanceTimersByTime(9000);
    });
    expect(clockUnits(page.container)).toEqual(["08", "14", "04", "59"]);
  });

  it("shows a signed-out visitor the UTC date, live countdown, Pre-register when no testnet is live, and optional 4 Aspects", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 10, 23, 12, 0, 0));
    const fixedStartsAt = Date.UTC(2026, 11, 2, 12, 0, 0) / 1000;
    reads.signedIn = false;
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(fixedStartsAt, FRONTIER_SEASON));
    quietPlay();
    const page = await mount();
    const countdown = page.container.querySelector("[data-season-countdown]")!;
    expect(countdown.textContent).toContain("Opens 2 December, 12:00 UTC");
    expect(countdown.querySelectorAll('[role="timer"]')).toHaveLength(1);
    expect(countdown.textContent).toContain(
      `4 Aspects, ${Number(release.definition.economy.race.Some.season_days)} days, one hyperstructure to build.`,
    );
    expect([...countdown.querySelectorAll("[data-aspect]")].map((node) => node.getAttribute("data-aspect"))).toEqual(
      aspects.map(({ name }) => name),
    );
    expect(countdown.querySelector("[data-preseason-testnet]")).toBeNull();
    expect(countdown.textContent).toContain(words.countdown.free);
    expect(countdown.querySelectorAll('button[data-kind="primary"]')).toHaveLength(1);

    await act(async () => countdown.querySelector<HTMLButtonElement>('[data-aspect="Luminary"]')!.click());
    expect(useConnectStore.getState().request).toEqual({ next: null });

    useConnectStore.setState({ request: null });
    await press(page.container, words.preseason.register);
    expect(useConnectStore.getState().request).toEqual({ next: null });
  });

  it("promises no number of days for a season this client's rules do not play yet", async () => {
    reads.signedIn = false;
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(startsAt, FRONTIER_SEASON + 1));
    quietPlay();
    const page = await mount();
    expect(page.container.querySelector("[data-season-countdown]")?.textContent).toContain(
      words.countdown.line(aspects.length, null),
    );
  });

  it("shows Final testnet live as the single gold CTA for signed-out visitors when a testnet is live", async () => {
    reads.signedIn = false;
    reads.directory = answered({ games: [liveTestnet(false)] });
    reads.calendar = answered(seasonFrom(startsAt));
    quietPlay();
    const page = await mount();
    const countdown = page.container.querySelector("[data-season-countdown]")!;
    expect(countdown.textContent).toContain("Final testnet live");
    expect(countdown.textContent).not.toContain("testnet-1795479180");
    expect(countdown.textContent).toContain(words.countdown.rehearsalLine(words.play.finalTestnet, 2));
    expect(countdown.textContent).toContain(words.countdown.free);
    expect(countdown.textContent).not.toContain(words.countdown.create);
    const primaries = countdown.querySelectorAll('button[data-kind="primary"]');
    expect(primaries).toHaveLength(1);
    expect(primaries[0]?.textContent).toBe("Play Final testnet");

    await press(page.container, "Play Final testnet");
    expect(useConnectStore.getState().request).toEqual({ next: "/g/0xa/4" });
  });

  it("labels rehearsals via seasonTitle, keeps Final testnet in the hero callout ahead of newer 4x rehearsals, and keeps additional rehearsals reachable", async () => {
    const registrationRehearsal = game({
      game_id: 5,
      name: "rehearsal-4x",
      status: "Registration",
      clock_scale: 4,
      clock: {
        start_settling_at: 0,
        start_main_at: now + 2 * HOUR,
        scheduled_end_at: 4_000_000_000,
        end_at: 4_000_000_000,
      },
    });
    reads.signedIn = false;
    reads.directory = answered({ games: [registrationRehearsal] });
    reads.calendar = answered(seasonFrom(startsAt));
    quietPlay();
    const pending = await mount();
    expect(pending.text()).not.toContain(words.play.finalTestnet);
    expect(pending.text()).not.toContain("rehearsal-4x");
    expect(pending.text()).not.toContain("live");
    expect(pending.text()).toContain("Rehearsal opens soon.");
    const pendingBtn = pending.container.querySelector<HTMLButtonElement>('button[data-kind="primary"]')!;
    expect(pendingBtn.textContent).toBe(words.countdown.playRehearsal(words.play.rehearsal));
    expect(pendingBtn.disabled).toBe(true);
    await cleanup?.();

    const liveRehearsal = { ...registrationRehearsal, status: "Live" as const };
    reads.directory = answered({ games: [liveRehearsal, liveTestnet(false)] });
    const both = await mount();
    expect(both.container.querySelector('button[data-kind="primary"]')?.textContent).toBe("Play Final testnet");
    expect(both.container.querySelector('[data-play-item="0xa:5"]')).not.toBeNull();
    expect(both.text()).not.toContain("testnet-1795479180");
    expect(both.text()).not.toContain("rehearsal-4x");
    expect(both.container.querySelectorAll('button[data-kind="primary"]')).toHaveLength(1);
  });

  it("lands a signed-in player with no Aspect directly on the countdown with Play or Resume Final testnet and optional Aspect selection", async () => {
    reads.directory = answered({ games: [liveTestnet(false)] });
    reads.calendar = answered(seasonFrom(startsAt));
    const [giants, skill] = ordersOfAspect(1);
    reads.intent = { order: null, members: { [giants!.orderId]: 30, [skill!.orderId]: 9 } };
    quietPlay();
    const page = await mount();
    await settle();

    const countdown = page.container.querySelector("[data-season-countdown]")!;
    expect(countdown.querySelectorAll('[role="timer"]')).toHaveLength(1);
    expect(countdown.querySelector('button[data-kind="primary"]')?.textContent).toBe("Play Final testnet");
    expect(countdown.querySelectorAll('button[data-kind="primary"]')).toHaveLength(1);
    expect(countdown.textContent).toContain(words.preseason.line);
    const invite = countdown.querySelector("[data-season-invite]")?.textContent;
    expect(invite).toContain(words.referrals.invite);
    expect(invite).toContain(words.preseason.friendTicket);
    expect(invite).not.toContain(words.referrals.reward);
    expect(countdown.querySelector('[data-aspect="Prowess"]')?.textContent).toContain("39");
    expect(countdown.querySelector("[data-aspect-shared]")).toBeNull();
    expect(countdown.textContent).not.toContain("100,000 LORDS");

    await press(page.container, "Play Final testnet");
    expect(page.container.querySelector("[data-entered-game]")).not.toBeNull();
    await cleanup?.();

    reads.directory = answered({ games: [liveTestnet(true)] });
    const resumable = await mount();
    await settle();
    expect(resumable.container.querySelector('button[data-kind="primary"]')?.textContent).toBe("Resume Final testnet");
  });

  it("counts every pre-registered player, signed in or out, and shows a player who picked that they are in", async () => {
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(startsAt));
    const [giants, skill] = ordersOfAspect(1);
    reads.intent = { order: null, members: { [giants!.orderId]: 30, [skill!.orderId]: 9 } };
    quietPlay();
    reads.signedIn = false;
    const visitor = await mount();
    await settle();
    expect(visitor.container.querySelector("[data-registered-players]")?.textContent).toBe(words.preseason.count(39));
    expect(visitor.container.querySelector('button[data-kind="primary"]')?.textContent).toBe(words.preseason.register);
    expect(visitor.container.querySelector("[data-registered]")).toBeNull();
    await cleanup?.();

    reads.signedIn = true;
    reads.intent = { ...reads.intent, order: giants!.orderId };
    const player = await mount();
    await settle();
    expect(player.container.querySelector("[data-registered]")?.textContent).toBe(words.preseason.registeredLine);
  });

  it("lists each level's prizes for the season they are given in, and none for another", async () => {
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(startsAt));
    quietPlay();
    const page = await mount();
    await settle();
    expect(
      [...page.container.querySelectorAll("[data-prize-level]")].map((level) => [
        level.getAttribute("data-prize-level"),
        [...level.querySelectorAll("[data-prize]")].map((prize) => prize.textContent),
      ]),
    ).toEqual([
      ["100", [words.preseason.prize["welcome-pack"](20)]],
      ["250", [words.preseason.prize.seal(15)]],
      ["500", [words.preseason.prize.fragments(20, 500)]],
      ["750", [words.preseason.prize.seal(15), words.preseason.prize.fragments(5, 2_000)]],
      ["1000", [words.preseason.prize["realms-nft"](1), words.preseason.prize.fragments(8, 2_500)]],
    ]);
    expect(page.container.querySelectorAll("[data-prize] img")).toHaveLength(7);
    await cleanup?.();
    reads.calendar = answered({ phases: seasonFrom(startsAt).phases.map((phase) => ({ ...phase, season: 3 })) });
    const next = await mount();
    await settle();
    expect(next.container.querySelector("[data-season-countdown]")?.textContent).toContain(words.preseason.title(3));
    expect(next.container.querySelector("[data-preregistration-prizes]")).toBeNull();
  });

  it("keeps the countdown for a player with results still to open, and shows those results beside it", async () => {
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(startsAt));
    reads.history = answered({
      games: [game({ game_id: 3, season_number: 1, status: "Settled", player_state: ownSeason.player_state })],
      next: null,
      failures: [],
    });
    const page = await mount();
    await settle();
    const countdown = page.container.querySelector("[data-season-countdown]")!;
    expect(countdown.querySelectorAll('[data-play-verb="results"]')).toHaveLength(1);
    expect(countdown.querySelectorAll('button[data-kind="primary"]')).toHaveLength(0);
  });

  it("lets a signed-in player pick an Aspect and Order, then switch to another Aspect and Order", async () => {
    reads.directory = answered({ games: [liveTestnet(false)] });
    reads.calendar = answered(seasonFrom(startsAt));
    const [giants] = ordersOfAspect(1);
    const [perfection] = ordersOfAspect(2);
    reads.intent = { order: giants!.orderId, members: { [giants!.orderId]: 30 } };
    quietPlay();
    const page = await mount();
    await settle();

    const prowessCard = page.container.querySelector<HTMLButtonElement>('[data-aspect="Prowess"]')!;
    expect(prowessCard.getAttribute("aria-pressed")).toBe("true");
    expect(prowessCard.querySelector("[data-aspect-joined]")?.textContent).toBe(words.preseason.joined);
    expect(prowessCard.querySelector("[data-chosen-order]")?.textContent).toContain(giants!.fullOrderName);

    await act(async () => page.container.querySelector<HTMLButtonElement>('[data-aspect="Luminary"]')!.click());
    expect([...document.body.querySelectorAll("[data-order]")].map((row) => row.getAttribute("data-order"))).toEqual(
      ordersOfAspect(2).map(({ fullOrderName }) => fullOrderName),
    );
    await act(async () =>
      document.body.querySelector<HTMLButtonElement>(`[data-order="${perfection!.fullOrderName}"]`)!.click(),
    );
    await press(document.body, `Play as ${perfection!.orderName}`);
    await settle();

    expect(reads.chosen).toEqual([perfection!.orderId]);
    expect(page.container.querySelector('[data-aspect="Prowess"]')?.getAttribute("aria-pressed")).toBe("false");
    const luminaryCard = page.container.querySelector('[data-aspect="Luminary"]')!;
    expect(luminaryCard.getAttribute("aria-pressed")).toBe("true");
    expect(luminaryCard.querySelector("[data-aspect-joined]")?.textContent).toBe(words.preseason.joined);
    expect(luminaryCard.querySelector("[data-chosen-order]")?.textContent).toContain(perfection!.fullOrderName);
  });

  it("puts the Aspect a friend invited the account to first and preselected, with who invited it; a game invite is ignored and the Aspect with the fewest members preselected", async () => {
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(startsAt));
    reads.joined = { kind: "aspect", chainId: null, gameId: null, moment: 3, name: "Dana" };
    quietPlay();
    const page = await mount();
    await settle();
    const cards = [...page.container.querySelectorAll("[data-aspect]")];
    expect(cards.map((card) => card.getAttribute("data-aspect"))).toEqual(["Havoc", "Prowess", "Luminary", "Insight"]);
    expect(page.container.querySelectorAll("[data-aspect-invited]")).toHaveLength(1);
    expect(cards[0]!.querySelector("[data-aspect-invited]")?.textContent).toBe(words.aspectStep.invitedBy("Dana"));
    expect(preselected(page.container)).toEqual([aspectName(3)]);

    await cleanup?.();
    reads.joined = { kind: "aspect", chainId: "0xa", gameId: 1, moment: 3, name: "Dana" };
    const again = await mount();
    await settle();
    expect(
      [...again.container.querySelectorAll("[data-aspect]")].map((card) => card.getAttribute("data-aspect")),
    ).toEqual(aspects.map(({ name }) => name));
    expect(again.container.querySelector("[data-aspect-invited]")).toBeNull();
    expect(preselected(again.container)).toEqual([aspectName(1)]);
  });

  it("renders SealCodeCard as a compact secondary disclosure with a secondary submit button and holds a valid code", async () => {
    reads.directory = answered({ games: [liveTestnet(false)] });
    reads.calendar = answered(seasonFrom(startsAt));
    reads.intent = { order: ordersOfAspect(1)[0]!.orderId, members: {} };
    quietPlay();
    const page = await mount();
    await settle();

    const card = () => page.container.querySelector("[data-seal-code]")!;
    expect(card().getAttribute("data-seal-code")).toBe("open");
    expect(card().textContent).toContain(words.sealCode.haveCode);
    expect(card().querySelector("input")).toBeNull();

    await act(async () => card().querySelector<HTMLButtonElement>(".seal-disclosure__toggle")!.click());
    expect(card().querySelector("input")).not.toBeNull();
    const submitBtn = card().querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submitBtn.dataset.kind).toBe("secondary");
    expect(page.container.querySelectorAll('button[data-kind="primary"]')).toHaveLength(1);

    const type = (text: string) =>
      act(() => {
        const input = card().querySelector("input")!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await type("TAKEN234");
    await act(async () => submitBtn.click());
    await settle();
    expect(card().querySelector(".app-field__line")?.textContent).toBe(words.sealCode.refused.code_unavailable);
    await type("seal2345");
    expect(card().querySelector(".app-field__line")).toBeNull();
    await act(async () => submitBtn.click());
    await settle();
    expect(reads.redeemed).toEqual(["TAKEN234", "seal2345"]);
    expect(card().getAttribute("data-seal-code")).toBe("held");
    expect(card().textContent).toContain(words.sealCode.held);
    expect(card().querySelector("input")!.value).toBe("");
  });

  it("says a choice that was not kept did not go through, and keeps it on Try again", async () => {
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(startsAt));
    quietPlay();
    const keep = identityClient.chooseOrder;
    identityClient.chooseOrder = vi.fn(async () => {
      throw new Error("503");
    });
    try {
      const page = await mount();
      await settle();
      const [giants] = ordersOfAspect(1);
      await act(async () => page.container.querySelector<HTMLButtonElement>('[data-aspect="Prowess"]')!.click());
      await act(async () =>
        document.body.querySelector<HTMLButtonElement>(`[data-order="${giants!.fullOrderName}"]`)!.click(),
      );
      await press(document.body, `Play as ${giants!.orderName}`);
      await settle();
      expect(document.body.textContent).toContain(words.seasonError);
      expect(
        [...document.body.querySelectorAll("button")].filter((each) => each.textContent === words.tryAgain),
      ).toHaveLength(1);

      identityClient.chooseOrder = keep;
      await press(document.body, words.tryAgain);
      await settle();
      expect(reads.chosen).toEqual([giants!.orderId]);
      expect(page.container.querySelector('[data-aspect="Prowess"]')?.getAttribute("aria-pressed")).toBe("true");
    } finally {
      identityClient.chooseOrder = keep;
    }
  });

  it("refetches the kept Order when chooseOrder returns 409 aspect_chosen after Season 1 starts", async () => {
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(startsAt));
    quietPlay();
    const titans = ordersOfAspect(1).at(-1)!;
    const keep = identityClient.chooseOrder;
    identityClient.chooseOrder = vi.fn(async () => {
      reads.intent = { order: titans.orderId, members: { [titans.orderId]: 1 } };
      const { IdentityRequestError } = await import("@realms-world/identity");
      throw new IdentityRequestError(409, "aspect_chosen");
    });
    try {
      const page = await mount();
      await settle();
      const [perfection] = ordersOfAspect(2);
      await act(async () => page.container.querySelector<HTMLButtonElement>('[data-aspect="Luminary"]')!.click());
      await act(async () =>
        document.body.querySelector<HTMLButtonElement>(`[data-order="${perfection!.fullOrderName}"]`)!.click(),
      );
      await press(document.body, `Play as ${perfection!.orderName}`);
      await settle();
      expect(page.container.querySelector('[data-aspect="Prowess"]')?.getAttribute("aria-pressed")).toBe("true");
      expect(page.container.querySelector('[data-aspect="Prowess"] [data-chosen-order]')?.textContent).toContain(
        titans.fullOrderName,
      );
    } finally {
      identityClient.chooseOrder = keep;
    }
  });

  it("keeps the countdown and rehearsal CTA usable when orderIntent fails without showing fabricated member counts", async () => {
    reads.directory = answered({ games: [liveTestnet(false)] });
    reads.calendar = answered(seasonFrom(startsAt));
    quietPlay();
    const keep = identityClient.getOrderIntent;
    identityClient.getOrderIntent = vi.fn(async () => {
      throw new Error("503");
    });
    try {
      const page = await mount();
      await settle();
      expect(page.container.querySelectorAll('[role="timer"]')).toHaveLength(1);
      expect(page.container.querySelector('button[data-kind="primary"]')?.textContent).toBe("Play Final testnet");
      expect(page.container.querySelectorAll("[data-aspect]")).toHaveLength(0);
      expect(page.text()).toContain(words.seasonError);
    } finally {
      identityClient.getOrderIntent = keep;
    }
  });

  it("keeps Play while a read has not answered", async () => {
    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(startsAt));
    reads.history = failed();
    const page = await mount();
    expect(page.container.querySelector("[data-season-countdown]")).toBeNull();
    expect(page.text()).toContain(words.tryAgain);
  });

  it("gives Play back once a game leads it, or once the first day has come", async () => {
    reads.signedIn = false;
    reads.directory = answered({ games: [ownSeason] });
    reads.calendar = answered(seasonFrom(startsAt));
    quietPlay();
    const page = await mount();
    expect(page.container.querySelector("[data-season-countdown]")).toBeNull();

    reads.directory = answered({ games: [] });
    reads.calendar = answered(seasonFrom(now - 60));
    await page.render();
    expect(page.container.querySelector("[data-season-countdown]")).toBeNull();
    expect(page.container.querySelector('[data-play-verb="results"]')).not.toBeNull();
  });
});

describe("once the season is over", () => {
  const wonSeason = game({
    season_number: 1,
    status: "Settled",
    clock: {
      start_settling_at: 0,
      start_main_at: 1_796_212_800,
      scheduled_end_at: 1_800_532_800,
      end_at: 1_797_202_800,
    },
    aspect_members: { 1: 4, 2: 3, 3: 2, 4: 1 },
    aspect_race: {
      finish_height: 10_000,
      season_days: 50,
      heights: { 1: 800, 2: 4_857, 3: 10_000, 4: 3_220 },
      triumph_percents: { 1: 200, 2: 200, 3: 50, 4: 200 },
      winner: 3,
    },
    player_state: null,
  });

  it("leads a signed-out visitor to the result, naming the season and who won it, and invites no friend to it", async () => {
    reads.signedIn = false;
    reads.directory = answered({ games: [] });
    reads.history = answered({ games: [], next: null, failures: [] });
    reads.settled = answered([wonSeason]);
    const page = await mount();
    const lead = page.container.querySelector('[data-play-item="0xa:1"]')!;
    expect(lead.textContent).toContain(seasonEnded(wonSeason));
    expect(lead.textContent).toContain(words.aspectPage.won(aspectName(3)));
    expect(page.container.querySelector("[data-play-invite]")).toBeNull();
    await press(page.container, words.app.results);
    expect(page.container.querySelector("[data-opened-results]")).not.toBeNull();
  });

  it("says the results are on their way or failed, never that there is no season", async () => {
    reads.signedIn = false;
    reads.directory = answered({ games: [] });
    reads.history = answered({ games: [], next: null, failures: [] });
    reads.settled = failed();
    const page = await mount();
    expect(page.container.querySelector("[data-play-item]")).toBeNull();
    expect(page.text()).toContain(words.tryAgain);
  });
});

it("omits a dash on an unnumbered season, hides static LORDS claims, and renders Invite friends below Hyperstructures when signed out", async () => {
  reads.signedIn = false;
  const activeSeason = game({
    season_number: null,
    clock_scale: 1,
    day_index: 2,
    day_ends_at: Math.floor(Date.now() / 1000) + 3_600,
    aspect_members: { 1: 4, 2: 3, 3: 2, 4: 1 },
    aspect_race: {
      finish_height: 7_500,
      season_days: 30,
      heights: { 1: 1_200, 2: 800, 3: 0, 4: 0 },
      triumph_percents: { 1: 150, 2: 200, 3: 50, 4: 200 },
    },
  });
  reads.directory = answered({ games: [activeSeason] });
  reads.history = answered({ games: [], next: null, failures: [] });
  const page = await mount();
  expect(page.text()).toContain("Season · Day 3 of 30");
  expect(page.text()).not.toContain("Season —");
  expect(page.text()).not.toContain("LORDS per height point");
  expect(page.text()).not.toContain("first finisher");
  const sidePanels = [...page.container.querySelectorAll(".play-side > *")];
  expect(sidePanels).toHaveLength(2);
  expect(sidePanels[0]!.querySelectorAll(".hyper-tile")).toHaveLength(4);
  expect(sidePanels[1]!.querySelector("[data-play-invite]")).not.toBeNull();
  expect(sidePanels[1]!.textContent).toContain(words.referrals.reward);
  const inviteButton = sidePanels[1]!.querySelector<HTMLButtonElement>("button")!;
  expect(inviteButton.textContent).toBe(words.referrals.invite);
  expect(inviteButton.dataset.kind).toBe("secondary");
});

it("renders a real-speed Final testnet card without a speed chip and with Play/Resume Final testnet CTAs", async () => {
  const testnet = game({
    game_id: 6,
    name: "testnet-1795479180",
    clock_scale: 1,
    day_index: 2,
    day_ends_at: Math.floor(Date.now() / 1000) + 3_600,
    player_count: 14,
  });
  reads.directory = answered({ games: [ownSeason, testnet] });
  reads.history = answered({ games: [], next: null, failures: [] });
  const joinable = await mount();
  const card = joinable.container.querySelector('[data-play-item="0xa:6"]')!.closest(".app-panel")!;
  expect(card.querySelector(".app-panel__head h2")?.textContent).toBe(words.play.finalTestnet);
  expect(card.querySelector(".app-panel__cue")).toBeNull();
  expect(card.textContent).not.toContain("testnet-1795479180");
  const playBtn = card.querySelector<HTMLButtonElement>("button")!;
  expect(playBtn.textContent).toBe("Play Final testnet");
  expect(playBtn.dataset.kind).toBe("secondary");
  await cleanup?.();

  reads.directory = answered({ games: [ownSeason, { ...testnet, player_state: ownSeason.player_state }] });
  const resumable = await mount();
  const resumeBtn = resumable.container
    .querySelector('[data-play-item="0xa:6"]')!
    .querySelector<HTMLButtonElement>("button")!;
  expect(resumeBtn.textContent).toBe("Resume Final testnet");
});

it("draws the signed-out Play board immediately while identity is pending or failed, shows retry on failure, and upgrades once signed in", async () => {
  const openSeason = game({
    game_id: 1,
    name: "frontier-1",
    season_number: 1,
    aspect_race: {
      finish_height: 10_000,
      season_days: 50,
      heights: { 1: 400, 2: 200, 3: 0, 4: 0 },
      triumph_percents: { 1: 150, 2: 200, 3: 50, 4: 200 },
    },
    player_state: null,
  });
  const retry = vi.fn();
  reads.identity = {
    status: "loading",
    session: null,
    error: null,
    retry,
  };
  reads.directory = answered({ games: [openSeason] });
  reads.history = answered({ games: [], next: null, failures: [] });
  const pending = await mount();
  expect(pending.container.querySelector('[data-state="unknown"][aria-busy="true"]')).not.toBeNull();
  expect(pending.text()).not.toContain(words.app.playFree);
  expect(pending.text()).not.toContain("Sign-in unavailable.");
  await cleanup?.();

  reads.identity = {
    status: "loading",
    session: null,
    error: new DOMException("The app's service did not answer in time", "TimeoutError"),
    retry,
  };
  const errored = await mount();
  expect(errored.text()).not.toContain(words.app.playFree);
  expect(errored.text()).toContain("Sign-in unavailable.");
  await press(errored.container, words.tryAgain);
  expect(retry).toHaveBeenCalledTimes(1);
  await cleanup?.();

  reads.identity = {
    status: "signed-in",
    session: { user: { id: "u", realmsId: "0x7" } },
    error: null,
    retry,
  };
  reads.directory = answered({
    games: [{ ...openSeason, player_state: ownSeason.player_state }],
  });
  const upgraded = await mount();
  expect(upgraded.text()).toContain(words.app.enterRealm);
  expect(upgraded.text()).not.toContain(words.app.playFree);
  expect(upgraded.text()).not.toContain("Sign-in unavailable.");
});

it("hides TodayQuestPanel for a Live lead season when the player has no realm, and shows it once they have one", async () => {
  const day = { day_index: 3, day_ends_at: Math.floor(Date.now() / 1000) + 3_600 };
  const quest = { quest_id: nativeQuestConstants.HUNT, progress: 0, target: 1, labor: 1_500 };

  reads.directory = answered({
    games: [
      game({
        ...day,
        player_state: {
          ...game({}).player_state!,
          today_quest: quest,
        },
      }),
    ],
  });
  reads.history = answered({ games: [], next: null, failures: [] });
  const withoutRealm = await mount();
  expect(withoutRealm.container.querySelector("[data-play-today]")).toBeNull();
  expect(withoutRealm.container.querySelector(".play-side")).toBeNull();
  expect(withoutRealm.text()).not.toContain("Today");
  await cleanup?.();

  reads.directory = answered({
    games: [game({ ...day, player_state: null })],
  });
  const nullPlayerState = await mount();
  expect(nullPlayerState.container.querySelector("[data-play-today]")).toBeNull();
  expect(nullPlayerState.container.querySelector(".play-side")).toBeNull();
  await cleanup?.();

  reads.directory = answered({
    games: [
      game({
        ...ownSeason,
        ...day,
        player_state: {
          ...ownSeason.player_state!,
          today_quest: quest,
        },
      }),
    ],
  });
  const withRealm = await mount();
  expect(withRealm.container.querySelector("[data-play-today]")?.textContent).toContain(
    words.dayBanner.summary(questObjective(HUNT), 0, 1, 1_500),
  );
  expect(withRealm.text()).toContain("Today");
});

it("disables every game-entry button on Play and Countdown while directory status is not Live, regardless of client clock", async () => {
  const now = Math.floor(Date.now() / 1000);
  const seasonStarts = now + 10 * DAY;
  const calendar: SeasonCalendar = {
    phases: [
      {
        phase: "frontier",
        season: 2,
        startsAt: new Date(seasonStarts * 1000).toISOString(),
        endsAt: new Date((seasonStarts + 50 * DAY) * 1000).toISOString(),
      },
    ],
  };
  const futureClock = {
    start_settling_at: now + 3 * HOUR,
    start_main_at: now + 3 * HOUR,
    scheduled_end_at: 4_000_000_000,
    end_at: 4_000_000_000,
  };
  const pastClock = {
    start_settling_at: now - 60,
    start_main_at: now - 60,
    scheduled_end_at: 4_000_000_000,
    end_at: 4_000_000_000,
  };

  reads.signedIn = false;
  reads.calendar = answered(calendar);
  reads.history = answered({ games: [], next: null, failures: [] });
  reads.directory = answered({
    games: [
      game({
        game_id: 4,
        name: "testnet-1795479180",
        status: "Registration",
        clock_scale: 1,
        clock: pastClock,
      }),
    ],
  });
  const countdownLocked = await mount();
  const calloutBtn = countdownLocked.container.querySelector<HTMLButtonElement>("[data-preseason-testnet] button")!;
  expect(calloutBtn.textContent).toBe("Play Final testnet");
  expect(calloutBtn.disabled).toBe(true);
  expect(countdownLocked.container.querySelector("[data-preseason-testnet]")?.textContent).toContain("Starts");
  await act(async () => calloutBtn.click());
  expect(gameEntryPreload.primeGameEntry).not.toHaveBeenCalled();
  expect(useConnectStore.getState().request).toBeNull();
  expect(countdownLocked.container.querySelector("[data-entered-game]")).toBeNull();
  await cleanup?.();

  reads.signedIn = true;
  reads.calendar = answered({ phases: [] });
  reads.directory = answered({
    games: [
      game({
        game_id: 1,
        name: "frontier-1",
        status: "Created",
        clock: futureClock,
      }),
      game({
        game_id: 5,
        name: "rehearsal-4x",
        status: "Registration",
        clock_scale: 4,
        clock: futureClock,
      }),
    ],
  });
  const playLocked = await mount();
  const heroBtn = playLocked.container.querySelector<HTMLButtonElement>(
    '[data-play-item="0xa:1"] [data-play-verb="play"]',
  )!;
  const rehearsalBtn = playLocked.container.querySelector<HTMLButtonElement>(
    '[data-play-item="0xa:5"] [data-play-verb="play"]',
  )!;
  expect(heroBtn.disabled).toBe(true);
  expect(rehearsalBtn.disabled).toBe(true);
  expect(playLocked.container.querySelector('[data-play-item="0xa:1"]')?.textContent).toContain("Starts");
  expect(playLocked.container.querySelector('[data-play-item="0xa:5"]')?.textContent).toContain("Starts");
  await act(async () => heroBtn.click());
  await act(async () => rehearsalBtn.click());
  expect(gameEntryPreload.primeGameEntry).not.toHaveBeenCalled();
  expect(playLocked.container.querySelector("[data-entered-game]")).toBeNull();
  await cleanup?.();

  reads.signedIn = false;
  reads.directory = answered({
    games: [
      game({
        game_id: 1,
        name: "frontier-1",
        status: "Registration",
        clock: futureClock,
      }),
    ],
  });
  const signedOutHeroLocked = await mount();
  const signedOutHeroBtn = signedOutHeroLocked.container.querySelector<HTMLButtonElement>(
    '[data-play-item="0xa:1"] [data-play-verb="play"]',
  )!;
  expect(signedOutHeroBtn.disabled).toBe(true);
  expect(signedOutHeroLocked.container.querySelector('[data-play-item="0xa:1"]')?.textContent).toContain("Starts");
  await act(async () => signedOutHeroBtn.click());
  expect(useConnectStore.getState().request).toBeNull();
  await cleanup?.();

  reads.signedIn = true;
  reads.directory = answered({
    games: [
      game({
        game_id: 1,
        name: "frontier-1",
        status: "Live",
        clock: futureClock,
      }),
    ],
  });
  const playLive = await mount();
  const liveHeroBtn = playLive.container.querySelector<HTMLButtonElement>(
    '[data-play-item="0xa:1"] [data-play-verb="play"]',
  )!;
  expect(liveHeroBtn.disabled).toBe(false);
  await act(async () => liveHeroBtn.click());
  expect(gameEntryPreload.primeGameEntry).toHaveBeenCalledTimes(1);
  expect(playLive.container.querySelector("[data-entered-game]")).not.toBeNull();
});
