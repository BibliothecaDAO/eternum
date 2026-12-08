import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_END_TIMING, RESTING, useDayEndStore } from "@/hooks/store/use-day-end-store";
import { accountAnswers, leaveThePage } from "@/shell/standing-prompts-fixture";
import { readsSettled, stateSettles } from "@/testing/settles";
import { dayOf, Position } from "@bibliothecadao/eternum";
import { formatContentDay } from "@bibliothecadao/types";

import { endedDay } from "../hud/day-clock";

import { RECORDED_DAY } from "./recorded-day-history";
import { WHATS_NEW_PATH } from "@/shell/news/news-route";
import { markNewestNoteRead } from "@/shell/news/newest-note";
import { PATCH_KINDS } from "@/shell/news/patch-note";
import { patchNotes } from "@/shell/generated/patch-notes";
import { seasonThanksRows } from "@/testing/frontier/season-thanks-scenario";
import { SEASON_THANKS } from "@realms-world/identity";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { WhatsNewPopupCard } from "../whats-new-popup";
import {
  DAY_SHARE_WORDS,
  DAY_TOTALS_UNKNOWN,
  NEWS_WORDS,
  NOT_NOW,
  SHOP_WORDS,
  SITES_CLEARED,
  WORDS,
} from "@/ui/design-system/kit/words";

/** Herald's history, answered as prod's answers it: a player's read keeps the events naming them, newest first. */
const herald = vi.hoisted(() => ({
  history: [] as Array<{ block_number: number; transaction_index: number; event_index: number; value: object }>,
  /** History answers once this settles; none: at once. */
  withheld: null as Promise<void> | null,
  /** The chain clock the HUD reads. */
  now: 0,
  /** The game's registry: prod's Playtest ended on 31 Oct 09:46Z, long after day 2. */
  scheduledEndAt: 1793439960,
  game: { end_at: "1793439960" },
}));
/** The game's facts as the HUD and the day's turn read them: its registry, and realm 7 owned by the player. */
const facts = vi.hoisted(() => ({
  get: (model: string, key?: { entity_id?: bigint }) => {
    if (model === "GameRegistry")
      return { ...herald.game, start_main_at: 0, scheduled_end_at: herald.scheduledEndAt, seed: 1n };
    if (model === "SliceRules") return { day_unit_seconds: 4 * 3_600 };
    if (model === "SettlementRules") return { spacing: 100 };
    if (model === "Structure" && key?.entity_id === 7n) return REALM_7;
    if (model === "FragmentCredit" || model === "PackCredit") return facts.credits?.get(model as never, key as never);
    return undefined;
  },
  credits: null as null | NativeFactStore,
  // A game whose complete snapshot holds no race rules ranks players by the sites they cleared.
  absenceKnown: () => ({ known: {} }),
  requireOrAbsent: (model: string) =>
    model === "RaceMember"
      ? { known: { glory: 0n, contribution: 0n } }
      : model === "AltarBar"
        ? { known: { charge: 0 } }
        : { known: {} },
  inGame: () => [],
  sitesAt: () => [],
  structuresOwnedBy: () => [{ entity_id: 7 }],
}));

/** The alerts ask's reading of this device: no owner (no ask) unless a test signs one in. */
const alerts = vi.hoisted(() => ({ owner: null as string | null }));
/** Identity's shared links: the player's link for a day, and the record of its post. */
const shares = vi.hoisted(() => ({
  createShare: vi.fn(async () => "DAY2LINK"),
  sharePosted: vi.fn(async () => {}),
  shareTally: vi.fn(async () => ({
    links: 4,
    posted: 3,
    visits: 12,
    joined: 3,
    activated: 1,
    friendsPaid: 0,
    fragmentsEarned: 0,
  })),
  uploadShareCard: vi.fn(async () => {}),
}));
/** The card's JPEG, as the browser makes it from the drawn card (a canvas jsdom has none of). */
const CARD_JPEG = vi.hoisted(() => new Blob(["card"], { type: "image/jpeg" }));
vi.mock("@/utils/card-image", async (original) => ({
  ...(await original<typeof import("@/utils/card-image")>()),
  cardJpeg: vi.fn(async () => CARD_JPEG),
  cardFile: vi.fn(async () => CARD_FILE),
}));
/** The card's PNG as a phone's share sheet takes it. */
const CARD_FILE = vi.hoisted(() => new File(["card"], "day-card.png", { type: "image/png" }));
/** The signed-in Realms account whose links the share sheet makes. */
const SIGNED_IN = vi.hoisted(() => ({ status: "signed-in" as const, session: { user: { realmsId: "0xa11ce" } } }));
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => SIGNED_IN,
  notificationOwnerOf: () => alerts.owner,
  identityClient: {
    ...shares,
    addOpeningProgress: (additions: { seen?: string[] }) => answers.add(additions),
  },
}));
vi.mock("@/hooks/use-notification-preferences", () => ({
  useNotificationPreferences: () => ({ status: "ready", saved: { level: "off", revision: 1 }, save: vi.fn() }),
}));
vi.mock("@/shell/profile/this-device", () => ({ useThisDevice: () => ({ state: "off", toggle: vi.fn() }) }));
vi.mock("@/pwa/install-state", () => ({ useInstall: () => ({ install: vi.fn() }) }));
vi.mock("@/runtime/world/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/store")>()),
  getActiveGame: () => ({ chainId: "0x1", gameId: 1 }),
}));

/** Realm 7 as the HUD hands it to the day's end: its game and entity (a free home: the game has no Labor rules). */
/** Realm 7, founded as the season opened. */
const REALM_7 = {
  game_id: 1,
  entity_id: 7n,
  owner: BigInt(RECORDED_DAY.player),
  base: { created_at: 0 },
  metadata: { order: 5 },
} as never;

vi.mock("@/hooks/context/game-context", () => ({ useGame: () => ({ setup: { store: facts } }) }));
/** The names reader, one object until a name changes, as the real one is. */
const NAMES_READER = vi.hoisted(() => ({ text: () => "", reading: () => ({ state: "waiting", text: "…" }) }));
vi.mock("@/hooks/use-player-profile", () => ({
  usePlayerNames: () => NAMES_READER,
  usePlayerProfile: () => ({ name: null, portrait: null }),
  usePlayerDisplayName: () => "Ashwalker",
  usePlayerName: () => ({ state: "named", text: "Ashwalker", claimed: true }),
}));
vi.mock("@/runtime/world", () => ({ getActiveGame: () => ({ chainId: "0x1" }) }));
vi.mock("@/hooks/store/use-account-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/store/use-account-store")>()),
  useAccountStore: (select: (state: unknown) => unknown) => select({ account: { address: RECORDED_DAY.player } }),
}));
vi.mock("@/hooks/helpers/use-block-timestamp", () => ({
  useNowSeconds: () => herald.now,
  useCurrentDefaultTick: () => 0,
}));
vi.mock("@/hooks/helpers/use-native-facts", () => ({
  useNativeRevision: () => 0,
  useNativeFacts: () => ({ store: facts }),
  useNativeSelection: (_models: unknown, select: (store: unknown) => unknown) => select(facts),
}));
// The armies are not what this card is about: none ended with the day.
vi.mock("../frontier-home", () => ({ endedHomeArmies: () => [], homecomingAtNextDeploy: () => null }));
vi.mock("@bibliothecadao/eternum", async (importOriginal) => {
  const { RECORDED_DAY: recorded } = await import("./recorded-day-history");
  return {
    ...(await importOriginal<typeof import("@bibliothecadao/eternum")>()),
    buildStoryEventPresentation: () => ({ title: "" }),
    configManager: { getActiveGameId: () => 1 },
    // Realm 7's name, as the card writes it.
    getStructureName: () => ({ name: "Temtinos", originalName: "Temtinos" }),
    // The day's turn reads the game's calendar and the realm's site from the facts: realm 7's day-3 site.
    readExpeditionRules: () => ({
      ...recorded.calendar,
      scheduledEndAt: herald.scheduledEndAt,
      endAt: Number(herald.game.end_at),
      spacing: 100,
    }),
    isExpeditionRealm: () => true,
    expeditionRealmSite: () => ({ col: 650, row: 850 }),
  };
});
vi.mock("@bibliothecadao/eternum/game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum/game-client")>()),
  requireShard: () => ({ url: "https://herald.realms.party", chainId: "0x1", worldAddress: "0xabc" }),
  fetchHeraldGameHistory: async (_shard: unknown, _game: number, read: { limit: number; owner?: string }) => {
    await herald.withheld;
    const named = read.owner && BigInt(read.owner).toString(16);
    const items = herald.history.filter((event) => !named || JSON.stringify(event.value).includes(named));
    return { items: items.slice(0, read.limit), complete_through_block: 166_316, limit: read.limit, offset: 0 };
  },
  // Prod's closing ranks: the player led both days.
  fetchHeraldDayRanks: async () => ({ entries: [{ rank: 1, address: RECORDED_DAY.player }] }),
}));

const { DayDone } = await import("./day-done");
const { useOpeningStore } = await import("../opening/opening-store");
const { cardJpeg } = await import("@/utils/card-image");
const { setViewportWidth } = await import("@/shell/frame/test-viewport");
const { watchDayTurn } = await import("@/ui/features/world/components/expeditions/expedition-rollover");

const RULES = { ...RECORDED_DAY.calendar, scheduledEndAt: herald.scheduledEndAt, spacing: 100 };
const SUMMARY = "section[aria-label='Day 2 complete']";

let host: HTMLDivElement;
let root: Root;
let answers = accountAnswers();

/** Day 2's summary is the player's until they play on in day 3: the game as it stood a minute before they did. */
const BEFORE_PLAYING_ON = {
  now: RECORDED_DAY.playedOn.at - 60,
  history: RECORDED_DAY.history.filter((event) => event.block_number < RECORDED_DAY.playedOn.block),
};

beforeEach(() => {
  notifyManager.setNotifyFunction((notify) => act(notify));
  window.localStorage.clear();
  useDayEndStore.setState(RESTING);
  herald.history = BEFORE_PLAYING_ON.history;
  herald.withheld = null;
  herald.now = BEFORE_PLAYING_ON.now;
  herald.game = { end_at: "1793439960" };
  alerts.owner = null;
  facts.credits = null;
  for (const call of Object.values(shares)) call.mockClear();
  answers = accountAnswers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  act(() => root.unmount());
  host.remove();
  await leaveThePage("another");
  useDayEndStore.setState(RESTING);
  notifyManager.setNotifyFunction((notify) => notify());
});

const PROD_DAY_2 = ["+7.2KEssence", "+524Labor", "0Glory"];
const PROD_DAY_1 = ["+6KEssence", "+2.7KLabor", "0Glory"];
const SUMMARY_SHOWN = "section[aria-label$=' complete']";

let client: QueryClient;
/** Draws the HUD's day end at the clock as it stands. */
let path = "";
const Where = () => {
  path = useLocation().pathname;
  return null;
};
const draw = (visiting = false) =>
  root.render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/play"]}>
        <Where />
        <DayDone rules={{ ...RULES, endAt: Number(herald.game.end_at) }} realm={REALM_7} visiting={visiting} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const totalsShown = () =>
  [...(host.querySelector(SUMMARY)?.querySelectorAll("[data-total]") ?? [])].map((cell) => cell.textContent);
const phase = () => useDayEndStore.getState().phase;
/** The summary's way into the new day, under Share your day. */
const continueButton = () =>
  [...(host.querySelector(SUMMARY)?.querySelectorAll("button") ?? [])].find(
    (button) => button.textContent === "Begin Day 3",
  )!;

/** Opens the game with day 2 ended overnight, before the player played on, and reads the summary's totals. */
const openTheGame = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => draw());
  // History answers, then the summary opens over the new day.
  await vi.waitFor(() => expect(host.querySelector(SUMMARY)).not.toBeNull());
  return totalsShown();
};

/**
 * In the game as day 2 ends, the player having read day 1's summary the day before: the HUD opens a second before the
 * end with history's first answer withheld, then the chain clock turns and the rollover begins the moment.
 */
const endDay2WithHistoryWithheld = async () => {
  vi.useFakeTimers();
  let answer!: () => void;
  herald.withheld = new Promise<void>((resolve) => (answer = resolve));
  window.localStorage.setItem(`frontier.day-done.1.${RECORDED_DAY.player}`, "1");
  const { end } = endedDay(RULES, BEFORE_PLAYING_ON.now)!;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  herald.now = end - 1;
  await act(async () => draw());
  herald.now = end + 1;
  await act(async () => {
    draw();
    useDayEndStore.getState().begin("live");
  });
  await act(() => vi.advanceTimersByTimeAsync(DAY_END_TIMING.veil * 1_000));
  return async () => {
    await act(async () => answer());
    await act(() => vi.advanceTimersByTimeAsync(100));
  };
};
const seconds = (count: number) => act(() => vi.advanceTimersByTimeAsync(count * 1_000));

it("sums the player's own day 2 as prod's history holds it, not the tail of the game's newest stories", async () => {
  const cells = await openTheGame();
  expect(cells).toEqual(PROD_DAY_2);
  const kinds = [...host.querySelectorAll(`${SUMMARY} [data-day-lines] .ui-event__icon`)].map((icon) =>
    icon.getAttribute("data-icon"),
  );
  expect(kinds.length).toBeGreaterThan(0);
  expect(new Set(kinds).size).toBe(kinds.length);
});

it("shares day 2 as its card and a post: its best moment, the numbers it moved, and the player's own link", async () => {
  await openTheGame();
  const share = [...host.querySelectorAll("button")].find((button) => button.textContent === DAY_SHARE_WORDS.share);
  await act(async () => share!.click());
  const sheet = document.body.querySelector("section[aria-label='Share your day']")!;
  // A phone draws the tall cut.
  const shown = sheet.querySelector<HTMLElement>(".day-share__frame .day-card")!;
  expect(shown.dataset.cut).toBe("tall");
  expect(shown.querySelector(".day-card__day")?.textContent).toBe("Day 2");
  expect(shown.querySelector(".day-card__realm")?.textContent).toBe("Temtinos");
  // Prod's day 2: its strongest guard fell at a Beasts den.
  expect(shown.querySelector(".day-card__headline")?.textContent).toBe("Beasts cleared");
  expect(shown.querySelector(".day-card__detail")?.textContent).toBe(DAY_SHARE_WORDS.guardBeaten("483"));
  // It opened no chest and paid no LORDS: neither is on the card.
  expect([...shown.querySelectorAll(".day-card__haul small")].map((label) => label.textContent)).toEqual([
    "Reveals",
    SITES_CLEARED,
    "Labor",
    "Essence",
  ]);
  expect(shares.createShare).toHaveBeenCalledWith({ kind: "frontier-day", chainId: "0x1", gameId: 1, moment: 2 });

  // The link is made as the sheet opens; the post waits for nothing.
  await vi.waitFor(() => expect(sheet.textContent).toContain(DAY_SHARE_WORDS.brought("12", "3")));
  // The link unfurls as the wide cut, which a phone's sheet draws out of sight and makes into its image at once, on the
  // device: nothing is published before a way to post is pressed.
  const wide = sheet.querySelector<HTMLElement>(".day-share__out-of-sight .day-card")!;
  expect(wide.dataset.cut).toBe("wide");
  expect(cardJpeg).toHaveBeenCalledWith(wide, { width: 1200, height: 675 });
  expect(shares.uploadShareCard).not.toHaveBeenCalled();
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  const post = [...sheet.querySelectorAll("button")].find((button) => button.textContent?.endsWith("Post on X"));
  await act(async () => post!.click());
  const intent = new URL(String(open.mock.calls[0]![0]));
  expect(intent.searchParams.get("url")).toBe(`${window.location.origin}/s/DAY2LINK?via=x`);
  expect(intent.searchParams.get("text")).toBe("Frontier · Day 2 · #1\n🧭 35 · 🚩 5\n🐺🐺🛡️🌀🛡️🌀🐺");
  expect(shares.sharePosted).toHaveBeenCalledWith("DAY2LINK");
  // The press publishes the card the link unfurls as.
  await vi.waitFor(() => expect(shares.uploadShareCard).toHaveBeenCalledWith("DAY2LINK", CARD_JPEG));
  open.mockRestore();
});

it("shares a phone's day through its own share sheet: the card, the post's line and the link it was posted from", async () => {
  const share = vi.fn(async (_data: ShareData) => {});
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { canShare: () => true, share }));
  try {
    await openTheGame();
    const open = [...host.querySelectorAll("button")].find((button) => button.textContent === DAY_SHARE_WORDS.share);
    await act(async () => open!.click());
    const sheet = document.body.querySelector("section[aria-label='Share your day']")!;
    const buttons = () => [...sheet.querySelectorAll<HTMLButtonElement>("button")];
    // The image is made before the press, while the button says so.
    await vi.waitFor(() => expect(buttons().map((button) => button.textContent)).toContain("Share"));
    const system = buttons().find((button) => button.textContent === "Share")!;
    // Share is the sheet's one verb; Post on X stands under it.
    expect(system.dataset.kind).toBe("primary");
    expect(buttons().find((button) => button.textContent?.endsWith("Post on X"))?.dataset.kind).toBe("secondary");

    // The press publishes the card; closing the phone's sheet then records no post.
    expect(shares.uploadShareCard).not.toHaveBeenCalled();
    share.mockRejectedValueOnce(Object.assign(new Error("closed"), { name: "AbortError" }));
    await act(async () => system.click());
    expect(shares.uploadShareCard).toHaveBeenCalledWith("DAY2LINK", CARD_JPEG);
    expect(shares.sharePosted).not.toHaveBeenCalled();
    expect(sheet.querySelector("[role='alert']")).toBeNull();

    await act(async () => system.click());
    expect(share).toHaveBeenLastCalledWith({
      files: [CARD_FILE],
      text: "Frontier · Day 2 · #1\n🧭 35 · 🚩 5\n🐺🐺🛡️🌀🛡️🌀🐺",
      url: `${window.location.origin}/s/DAY2LINK?via=system`,
    });
    expect(shares.sharePosted).toHaveBeenCalledWith("DAY2LINK");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("draws a desktop's day card in the wide cut, the one its link unfurls as, and no second copy", async () => {
  setViewportWidth(1440);
  try {
    await openTheGame();
    const share = [...host.querySelectorAll("button")].find((button) => button.textContent === DAY_SHARE_WORDS.share);
    await act(async () => share!.click());
    const sheet = document.body.querySelector("section[aria-label='Share your day']")!;
    const cards = [...sheet.querySelectorAll<HTMLElement>(".day-card")];
    expect(cards.map((card) => card.dataset.cut)).toEqual(["wide"]);
    await vi.waitFor(() => expect(cardJpeg).toHaveBeenLastCalledWith(cards[0], { width: 1200, height: 675 }));
    expect(shares.uploadShareCard).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("shows a dash for each total, and says why, when the player's history no longer reaches the day's start", async () => {
  // Five hundred later stories of the player's own, late in day 2, push its start out of the one page Herald gives.
  const { end } = endedDay(RULES, BEFORE_PLAYING_ON.now)!;
  const later = Array.from({ length: 500 }, (_, index) => ({
    block_number: 170_000 + index,
    transaction_index: 0,
    event_index: 0,
    model: "StoryEvent",
    transaction_hash: `0x${(index + 1).toString(16)}`,
    value: {
      game_id: "0x1",
      owner: RECORDED_DAY.player,
      entity_id: "0x0",
      tx_hash: `0x${(index + 1).toString(16)}`,
      timestamp: `0x${(end - 60).toString(16)}`,
      story: { TroopsTransferred: { amount: "0x1", source: { Explorer: "0x1" }, target: { Explorer: "0x2" } } },
    },
  }));
  herald.history = [...later, ...BEFORE_PLAYING_ON.history];
  expect(await openTheGame()).toEqual(["—Essence", "—Labor", "0Glory"]);
  expect(host.querySelector(`${SUMMARY} [role="status"]`)?.textContent).toBe(DAY_TOTALS_UNKNOWN);
});

it("shows a dash for each total, and says history did not answer, with Try again, when the read fails", async () => {
  herald.withheld = Promise.reject(new Error("Herald is down"));
  herald.withheld.catch(() => undefined);
  expect(await openTheGame()).toEqual(["—Essence", "—Labor", "0Glory"]);
  expect(host.querySelector(`${SUMMARY} [role="alert"]`)?.textContent).toBe("Day totals unavailableTry again");
});

describe("the alerts popup, which waits for the day's end", () => {
  /** Day 3, today: the summary of day 2 opens over it. */
  const today = () =>
    dayOf(
      { ...RULES, scheduledEndAt: herald.scheduledEndAt, endAt: Number(herald.game.end_at) },
      BEFORE_PLAYING_ON.now,
    )!;
  const popup = () => document.body.querySelector("[role='dialog'][aria-label='Know when to come back']");
  /** Day 2's end already gone through on this device: the map opens clear. */
  const day2Seen = () => {
    window.localStorage.setItem(`frontier.day-done.1.${RECORDED_DAY.player}`, "2");
    markNewestNoteRead();
  };
  const settle = async () => {
    await stateSettles(() =>
      expect(useOpeningStore.getState()).toMatchObject({ owner: alerts.owner, status: "ready" }),
    );
    await readsSettled(client);
  };

  it("opens nothing while the day's summary is up, and spends nothing", async () => {
    alerts.owner = "0x7";
    await openTheGame();
    expect(host.querySelector(SUMMARY)).not.toBeNull();
    expect(popup()).toBeNull();
    expect(answers.seen.size).toBe(0);
  });

  it("opens over the player's own map once the day's end is gone through", async () => {
    alerts.owner = "0x7";
    day2Seen();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => draw());
    await settle();
    expect(host.querySelector(SUMMARY)).toBeNull();
    expect(popup()?.textContent).toContain(
      "A push for each day's opening, Deep sites you can take, rested armies, fights, results and messages.",
    );
    expect([...answers.seen]).toEqual(["alerts-popup"]);
  });

  it("gives the screen to a day's end that begins while it stands unanswered", async () => {
    alerts.owner = "0x7";
    day2Seen();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => draw());
    await settle();
    expect(popup()).not.toBeNull();
    // The next day's turn: the rollover begins the moment over the map.
    await act(async () => useDayEndStore.getState().begin("live"));
    expect(phase()).toBe("veil");
    expect(popup()).toBeNull();
  });

  it("opens nothing on another player's realm", async () => {
    alerts.owner = "0x7";
    day2Seen();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => draw(true));
    await settle();
    expect(popup()).toBeNull();
  });

  it("opens nothing on the season's last day: no day follows for its push", async () => {
    alerts.owner = "0x7";
    day2Seen();
    herald.game = { end_at: String(today().end) };
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => draw());
    await settle();
    expect(popup()).toBeNull();
  });
});

describe("the newest patch note, shown once on this device", () => {
  const newest = patchNotes[0]!;
  const card = () => document.body.querySelector(`[role='dialog'][aria-label="${WORDS.whatsNew}"]`);
  const button = (word: string) => [...(card()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === word)!;
  const day2Seen = () => window.localStorage.setItem(`frontier.day-done.1.${RECORDED_DAY.player}`, "2");
  const enter = async (visiting = false) => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => draw(visiting));
    await readsSettled(client);
  };
  const reload = async () => {
    act(() => root.unmount());
    root = createRoot(host);
    await enter();
  };

  it("opens over the player's own map with the note's day and its leading changes, highlights first", async () => {
    day2Seen();
    await enter();
    const shown = card()!;
    expect(shown.textContent).toContain(NEWS_WORDS.newest(newest.title, formatContentDay(newest.date)));
    const changes = [...newest.modes.all, ...newest.modes.frontier];
    const byWeight = PATCH_KINDS.flatMap((kind) => changes.filter((change) => change.kind === kind)).slice(0, 3);
    expect([...shown.querySelectorAll("li")].map((row) => row.querySelector("b")?.textContent)).toEqual(
      byWeight.map((change) => change.title),
    );
  });

  it("closes with Not now in one tap and stays closed when the game is entered again", async () => {
    day2Seen();
    await enter();
    await act(async () => button(NOT_NOW).click());
    expect(card()).toBeNull();
    await reload();
    expect(card()).toBeNull();
  });

  it("opens the full note from its button, and counts it read", async () => {
    day2Seen();
    await enter();
    await act(async () => button(NEWS_WORDS.readAll).click());
    expect(path).toBe(WHATS_NEW_PATH);
    await reload();
    expect(card()).toBeNull();
  });

  it("opens on the season's thanks for an account the thanks route credited, even once the note was read, and only once", async () => {
    facts.credits = new NativeFactStore();
    facts.credits.applyFacts(seasonThanksRows(RECORDED_DAY.player, SIGNED_IN.session.user.realmsId) as never);
    day2Seen();
    markNewestNoteRead();
    await enter();
    const thanked = document.body.querySelector("[role='dialog'][data-standing-popup='whats-new']");
    expect([
      thanked?.querySelector("[data-season-thanks] > b")?.textContent,
      thanked?.querySelectorAll("li").length,
    ]).toEqual([
      NEWS_WORDS.thanks(SEASON_THANKS.fragments, SHOP_WORDS.packs[SEASON_THANKS.packId]),
      Math.min(3, newest.modes.all.length + newest.modes.frontier.length),
    ]);
    await act(async () => [...thanked!.querySelectorAll("button")].find((b) => b.textContent === NOT_NOW)!.click());
    await reload();
    expect(document.body.querySelector("[role='dialog'][data-standing-popup='whats-new']")).toBeNull();
  });

  it("still thanks a second player on this device after the first closed their thanks", async () => {
    const first = SIGNED_IN.session.user.realmsId;
    const second = "0xb0b";
    facts.credits = new NativeFactStore();
    facts.credits.applyFacts([
      ...seasonThanksRows(RECORDED_DAY.player, first),
      ...seasonThanksRows(RECORDED_DAY.player, second),
    ] as never);
    day2Seen();
    await enter();
    await act(async () => button(NOT_NOW).click());
    SIGNED_IN.session.user.realmsId = second;
    try {
      await reload();
      expect(card()?.querySelector("[data-season-thanks]")).not.toBeNull();
    } finally {
      SIGNED_IN.session.user.realmsId = first;
    }
  });

  it("heads the thanks with the season's players as Herald counts them", async () => {
    const thanks = {
      realmsId: "0xa11ce",
      fragments: 100,
      packId: "Expedition" as const,
      season: { name: "Spring cup", players: 512 },
    };
    await act(async () =>
      root.render(
        <MemoryRouter>
          <WhatsNewPopupCard ask={{ thanks, close: () => {} }} />
        </MemoryRouter>,
      ),
    );
    expect(document.body.querySelector("[data-standing-popup='whats-new']")?.getAttribute("aria-label")).toBe(
      NEWS_WORDS.seasonPlayers(512, "Spring cup"),
    );
  });

  it("shows no thanks to an account it did not credit, whoever else it credited", async () => {
    facts.credits = new NativeFactStore();
    facts.credits.applyFacts(seasonThanksRows("0x7b", SIGNED_IN.session.user.realmsId) as never);
    day2Seen();
    await enter();
    expect([card() !== null, card()?.querySelector("[data-season-thanks]") ?? null]).toEqual([true, null]);
  });

  it("waits while the day's summary is up", async () => {
    await openTheGame();
    expect(card()).toBeNull();
  });

  it("opens nothing on another player's realm", async () => {
    day2Seen();
    await enter(true);
    expect(card()).toBeNull();
  });
});

describe("history answering late as the day ends in the game", () => {
  afterEach(() => {
    vi.useRealTimers();
    client.clear();
  });

  it("waits in the summary for an answer that comes within its time, then shows the day", async () => {
    const answer = await endDay2WithHistoryWithheld();
    expect(phase()).toBe("summary");
    expect(host.querySelector(SUMMARY)).toBeNull();
    await seconds(DAY_END_TIMING.summaryWait / 2);
    expect(phase()).toBe("summary");
    await answer();
    expect(totalsShown()).toEqual(PROD_DAY_2);
    act(() => continueButton().click());
    expect(phase()).toBe("nightfall");
  });

  it("goes on into the new day when the answer is late, then opens the summary once it comes", async () => {
    const answer = await endDay2WithHistoryWithheld();
    await seconds(DAY_END_TIMING.summaryWait + DAY_END_TIMING.nightfall);
    expect(phase()).toBe("black");
    act(() => useDayEndStore.getState().markLandReady());
    await seconds(DAY_END_TIMING.black);
    await seconds(DAY_END_TIMING.dawn);
    expect(phase()).toBe("day");
    expect(host.querySelector(SUMMARY)).toBeNull();
    await answer();
    expect(useDayEndStore.getState()).toMatchObject({ phase: "summary", arrival: "later" });
    expect(totalsShown()).toEqual(PROD_DAY_2);
    act(() => continueButton().click());
    await seconds(DAY_END_TIMING.nightfall);
    expect(phase()).toBe("black");
    expect(window.localStorage.getItem(`frontier.day-done.1.${RECORDED_DAY.player}`)).toBe("1");
    act(() => useDayEndStore.getState().markLandReady());
    expect(window.localStorage.getItem(`frontier.day-done.1.${RECORDED_DAY.player}`)).toBe("2");
  });
});

describe("a device arriving in a new day", () => {
  const MARK = `frontier.day-done.1.${RECORDED_DAY.player}`;
  /** Realm 7's day-3 site, where the camera must end up. */
  const NEW_SITE = Position.fromContract({ x: 650, y: 850 });
  const navigate = vi.fn();
  let stopRollover = () => {};
  /** The last block's time while the block clock lags the chain's; null: it keeps up. */
  let lateBlockAt: number | null = null;

  /** Opens the game: the HUD's day end and the day's turn, on the game's clocks, with the camera's moves recorded. */
  const openTheGameHere = async ({ visiting = false, realm = REALM_7 } = {}) => {
    stopRollover = watchDayTurn({
      store: facts as never,
      gameId: 1,
      player: RECORDED_DAY.player,
      chainNow: () => herald.now,
      blockNow: () => lateBlockAt ?? herald.now,
      reproject: () => {},
      navigate,
    });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <DayDone rules={{ ...RULES, endAt: Number(herald.game.end_at) }} realm={realm} visiting={visiting} />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    await act(() => vi.advanceTimersByTimeAsync(100));
  };
  /** The page boots again (a lost GPU): the route and the browser's storage stay, the HUD and the turn start over. */
  const bootThePageAgain = async () => {
    act(() => root.unmount());
    stopRollover();
    client.clear();
    useDayEndStore.setState(RESTING);
    root = createRoot(host);
    await openTheGameHere();
  };
  /** Through the black and the dawn, onto the new day. */
  const throughTheBlack = async () => {
    await seconds(DAY_END_TIMING.nightfall);
    await seconds(DAY_END_TIMING.black);
    await seconds(DAY_END_TIMING.dawn);
  };

  beforeEach(() => {
    lateBlockAt = null;
    vi.useFakeTimers();
    navigate.mockClear();
  });

  afterEach(() => {
    stopRollover();
    vi.useRealTimers();
    client.clear();
  });

  it("goes through the end of a day it opened after with no summary to read, so the camera comes onto the realm", async () => {
    // Day 2 not played: nothing in the player's history, no army ended with it.
    herald.history = [];
    await openTheGameHere();
    expect(host.querySelector(SUMMARY)).toBeNull();
    expect(useDayEndStore.getState()).toMatchObject({ phase: "nightfall", arrival: "later", summary: "none" });
    await throughTheBlack();
    expect(phase()).toBe("day");
    expect(navigate.mock.calls).toEqual([[NEW_SITE]]);
    expect(window.localStorage.getItem(MARK)).toBe("2");
  });

  it("moves the camera onto the realm when the page boots again in the fall to black, before it moved", async () => {
    herald.history = [];
    await openTheGameHere();
    expect(phase()).toBe("nightfall");
    expect(window.localStorage.getItem(MARK)).toBeNull();
    await bootThePageAgain();
    await throughTheBlack();
    expect(phase()).toBe("day");
    expect(navigate.mock.calls).toEqual([[NEW_SITE]]);
    expect(window.localStorage.getItem(MARK)).toBe("2");
  });

  it("leaves the player on the map past the black's longest hold while the block lags, then moves the camera once", async () => {
    herald.history = [];
    // The last block is still day 2's: the realm's day-3 site is not on the map yet.
    lateBlockAt = endedDay(RULES, BEFORE_PLAYING_ON.now)!.end - 1;
    await openTheGameHere();
    expect(phase()).toBe("nightfall");
    await seconds(DAY_END_TIMING.nightfall + DAY_END_TIMING.blackHold + DAY_END_TIMING.dawn);
    expect(phase()).toBe("day");
    await seconds(5);
    expect(phase()).toBe("day");
    expect(navigate).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(MARK)).toBeNull();
    lateBlockAt = null;
    await seconds(1);
    expect(phase()).toBe("day");
    expect(navigate.mock.calls).toEqual([[NEW_SITE]]);
    expect(window.localStorage.getItem(MARK)).toBe("2");
  });

  it("shows the summary on a device opened before the player played on in the new day", async () => {
    await openTheGameHere();
    expect(useDayEndStore.getState()).toMatchObject({ phase: "summary", arrival: "later", summary: "shown" });
    expect(totalsShown()).toEqual(PROD_DAY_2);
  });

  it("skips the summary once the player played on in the new day on another device, and still brings the camera onto the realm", async () => {
    // Prod: the player placed a building in day 3 at 05:56Z, then opened the game here at 06:26Z.
    herald.history = RECORDED_DAY.history;
    herald.now = RECORDED_DAY.openedAt;
    await openTheGameHere();
    expect(host.querySelector(SUMMARY)).toBeNull();
    expect(useDayEndStore.getState()).toMatchObject({ phase: "nightfall", arrival: "later", summary: "none" });
    await throughTheBlack();
    expect(phase()).toBe("day");
    expect(navigate.mock.calls).toEqual([[NEW_SITE]]);
    expect(window.localStorage.getItem(MARK)).toBe("2");
  });

  describe('a player back after a day they skipped (owner, 10 Nov 2026: "I played day 1 but not day 2, its day 3 now")', () => {
    const DAY_1 = "section[aria-label='Day 1 complete']";
    /** The player's history without their own day-2 stories: they played day 1 and skipped day 2. */
    const skippingDay2 = (history: typeof herald.history) => {
      const day2 = endedDay(RULES, BEFORE_PLAYING_ON.now)!;
      const player = BigInt(RECORDED_DAY.player).toString(16);
      return history.filter(({ value }) => {
        const at = Number(BigInt((value as { timestamp?: string }).timestamp ?? 0));
        return !(JSON.stringify(value).includes(player) && at >= day2.start && at < day2.end);
      });
    };

    it("offers the day they played, its totals and its share, then goes on into day 3 with the camera on the realm", async () => {
      herald.history = skippingDay2(BEFORE_PLAYING_ON.history);
      await openTheGameHere();
      const card = host.querySelector(DAY_1)!;
      expect([...card.querySelectorAll("[data-total]")].map((cell) => cell.textContent)).toEqual(PROD_DAY_1);

      const share = [...card.querySelectorAll("button")].find(
        (button) => button.textContent === DAY_SHARE_WORDS.share,
      )!;
      await act(async () => share.click());
      const sheet = document.body.querySelector("section[aria-label='Share your day']")!;
      expect(sheet.querySelector(".day-share__frame .day-card__day")?.textContent).toBe("Day 1");
      expect(shares.createShare).toHaveBeenCalledWith({ kind: "frontier-day", chainId: "0x1", gameId: 1, moment: 1 });
      act(() => sheet.querySelector<HTMLButtonElement>("button[aria-label='Close']")!.click());

      act(() =>
        [...card.querySelectorAll<HTMLButtonElement>("button")]
          .find((button) => button.textContent === "Begin Day 3")!
          .click(),
      );
      await throughTheBlack();
      expect(phase()).toBe("day");
      expect(navigate.mock.calls).toEqual([[NEW_SITE]]);
      expect(window.localStorage.getItem(MARK)).toBe("2");
    });

    it("offers it no more once this device went through a day's end after it", async () => {
      herald.history = skippingDay2(BEFORE_PLAYING_ON.history);
      window.localStorage.setItem(MARK, "1");
      await openTheGameHere();
      expect(host.querySelector(SUMMARY_SHOWN)).toBeNull();
      expect(useDayEndStore.getState()).toMatchObject({ phase: "nightfall", arrival: "later", summary: "none" });
      await throughTheBlack();
      expect(navigate.mock.calls).toEqual([[NEW_SITE]]);
    });

    it("offers it no more once they played on in day 3", async () => {
      herald.history = skippingDay2(RECORDED_DAY.history);
      herald.now = RECORDED_DAY.openedAt;
      await openTheGameHere();
      expect(host.querySelector(SUMMARY_SHOWN)).toBeNull();
      expect(useDayEndStore.getState()).toMatchObject({ summary: "none" });
    });
  });

  it("does not play a day's end again on a device that went through it, summary or none", async () => {
    window.localStorage.setItem(MARK, "2");
    await openTheGameHere();
    expect(host.querySelector(SUMMARY)).toBeNull();
    expect(phase()).toBe("day");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("plays no end of a day that closed before the realm was founded: a new player stays where they arrived", async () => {
    herald.history = [];
    // Founded a minute into day 3, after day 2 had ended.
    const founded = endedDay(RULES, herald.now)!.end + 60;
    await openTheGameHere({
      realm: {
        game_id: 1,
        entity_id: 7n,
        owner: BigInt(RECORDED_DAY.player),
        base: { created_at: founded },
        metadata: { order: 5 },
      } as never,
    });
    await seconds(DAY_END_TIMING.nightfall + DAY_END_TIMING.black + DAY_END_TIMING.dawn);
    expect(host.querySelector(SUMMARY)).toBeNull();
    expect(phase()).toBe("day");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("plays and marks nothing while visiting another realm", async () => {
    await openTheGameHere({ visiting: true });
    expect(host.querySelector(SUMMARY)).toBeNull();
    expect(phase()).toBe("day");
    expect(window.localStorage.getItem(MARK)).toBeNull();
  });

  it("marks the day gone through only once Continue's black has the camera on the realm's new site", async () => {
    await openTheGameHere();
    expect(totalsShown()).toEqual(PROD_DAY_2);
    act(() => continueButton().click());
    expect(phase()).toBe("nightfall");
    expect(window.localStorage.getItem(MARK)).toBeNull();
    await throughTheBlack();
    expect(navigate.mock.calls).toEqual([[NEW_SITE]]);
    expect(window.localStorage.getItem(MARK)).toBe("2");
  });

  it("plays no day's end and shows no summary when the day that ended was the season's last", async () => {
    // The season ended with day 2: the season-over card tells that end.
    herald.game = { end_at: String(endedDay(RULES, BEFORE_PLAYING_ON.now)!.end) };
    await openTheGameHere();
    await seconds(DAY_END_TIMING.summaryWait);
    expect(host.querySelector(SUMMARY)).toBeNull();
    expect(phase()).toBe("day");
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("the chain clock turning in the game", () => {
  afterEach(() => {
    vi.useRealTimers();
    client.clear();
  });

  it.each([
    ["a day's end", "1793439960", "veil"],
    ["the season's end", null, "day"],
  ])("at %s, the rollover rolls the mist only for a day's", async (_turn, endAt, after) => {
    vi.useFakeTimers();
    const { end } = endedDay(RULES, BEFORE_PLAYING_ON.now)!;
    herald.game = { end_at: endAt ?? String(end) };
    // The player went through day 1's end the day before.
    window.localStorage.setItem(`frontier.day-done.1.${RECORDED_DAY.player}`, "1");
    herald.now = end - 1;
    const stop = watchDayTurn({
      store: facts as never,
      gameId: 1,
      player: RECORDED_DAY.player,
      chainNow: () => herald.now,
      blockNow: () => herald.now,
      reproject: () => {},
      navigate: () => {},
    });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => draw());
    herald.now = end + 1;
    await act(async () => draw());
    await seconds(1);
    expect(phase()).toBe(after);
    expect(host.querySelector(SUMMARY)).toBeNull();
    stop();
  });
});
