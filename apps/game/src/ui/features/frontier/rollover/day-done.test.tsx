import { act } from "react";
import { creditIdOf } from "@realms-world/identity/account";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_END_TIMING, RESTING, useDayEndStore } from "@/hooks/store/use-day-end-store";
import { accountAnswers, leaveThePage } from "@/shell/standing-prompts-fixture";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { forwardLayers, gameLayers, launcherLayers } from "@/three/game-ui/game-layers";
import { readsSettled, stateSettles } from "@/testing/settles";
import { dayOf, Position } from "@bibliothecadao/eternum";
import { formatContentDay, formatExact, sharedWords } from "@bibliothecadao/types";

import { endedDay } from "../hud/day-clock";

import { RECORDED_DAY } from "./recorded-day-history";
import { frontierNotes, NEWEST_NOTE_LINE } from "@/shell/news/newest-note";
import {
  fragmentsCarries,
  seasonThanksCredits,
  type FragmentsCarry,
  type SeasonThanksCreditOf,
} from "@realms-world/identity";
import { LAB_GAME, wire, wireKey, type LabFact } from "@/testing/frontier/facts";
import {
  creditKeyOf,
  giftLine,
  SEASON_ONE_CARRY,
  SEASON_THANKS,
  seasonThanksCreditId,
  type AccountHistory,
  type SentGift,
} from "@realms-world/identity";
import { useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nonEmpty } from "@/testing/non-empty";
import { words } from "@/ui/design-system/kit/words";
import { alertGroups } from "@/shell/profile/alert-settings";

const chainRowOf = ({ kind, body }: SeasonThanksCreditOf, account: bigint): LabFact => {
  const id = creditIdOf(body.id);
  const model = kind === "fragments" ? "FragmentCredit" : "PackCredit";
  const row =
    "amount" in body
      ? { game_id: body.gameId, id, account, amount: BigInt(body.amount) }
      : { game_id: body.gameId, id, account, pack_id: body.packId };
  return { model, key: wireKey(model, `${body.gameId}:${id}`), value: wire(row) };
};

const keptRows = ({ body }: FragmentsCarry, account: bigint): LabFact[] => {
  const id = creditIdOf(body.id);
  const row = { game_id: body.gameId, id, account, amount: BigInt(body.amount) };
  return [{ model: "FragmentCredit", key: wireKey("FragmentCredit", `${body.gameId}:${id}`), value: wire(row) }];
};

const seasonThanksRows = (player: string, realmsId: string): LabFact[] =>
  seasonThanksCredits({ chainId: LAB_GAME.chainId, gameId: LAB_GAME.gameId, realmsId }).map((credit) =>
    chainRowOf(credit, BigInt(player)),
  );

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
    if (model === "FragmentCredit" || model === "PackCredit" || model === "Seal")
      return facts.credits?.get(model as never, key as never);
    return undefined;
  },
  rows: (model: string) => facts.credits?.rows(model as never) ?? [],
  credits: null as null | NativeFactStore,
  // A game whose complete snapshot holds no race rules ranks players by the sites they cleared.
  absenceKnown: () => ({ known: {} }),
  requireOrAbsent: (model: string) =>
    model === "RaceMember" ? { known: { glory: 0n, contribution: 0n } } : { known: {} },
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
const accountHistory = vi.hoisted(() => ({
  current: { purchases: [], credits: [], gifts: [], redeemed: [] } as AccountHistory,
}));
/** The signed-in Realms account whose links the share sheet makes. */
const BEFORE_EVERY_NOTE = "2026-01-01T00:00:00.000Z";
const SIGNED_IN = vi.hoisted(() => ({
  status: "signed-in" as const,
  session: { user: { realmsId: "0xa11ce", createdAt: undefined as string | undefined } },
}));
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => SIGNED_IN,
  notificationOwnerOf: () => alerts.owner,
  identityClient: {
    ...shares,
    addOpeningProgress: (additions: { seen?: string[] }) => answers.add(additions),
    accountHistory: async () => accountHistory.current,
  },
}));
vi.mock("@/hooks/use-notification-preferences", () => ({
  useNotificationPreferences: () => ({
    status: "ready",
    saved: { choices: {}, revision: 1, owner: "0x7" },
    save: vi.fn(),
  }),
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
  return {
    ...(await importOriginal<typeof import("@bibliothecadao/eternum")>()),
    buildStoryEventPresentation: () => ({ title: "" }),
    configManager: { getActiveGameId: () => 1 },
    // Realm 7's name, as the card writes it.
    getStructureName: () => ({ name: "Temtinos", originalName: "Temtinos" }),
    // The day's turn reads the game's calendar and the realm's site from the facts: realm 7's day-3 site.
    readExpeditionRules: () => ({
      ...RECORDED_DAY.calendar,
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
    return { items: items.slice(0, read.limit), complete_through_block: 166_316, limit: read.limit, next_cursor: null };
  },
  // Prod's closing ranks: the player led both days.
  fetchHeraldDayRanks: async () => ({ entries: [{ rank: 1, address: RECORDED_DAY.player }] }),
}));

const { DayDone } = await import("./day-done");
const { seeLine, useOpeningStore } = await import("../opening/opening-store");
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
  standGameInterfaceInTestPage();
  notifyManager.setNotifyFunction((notify) => act(notify));
  window.localStorage.clear();
  useDayEndStore.setState(RESTING);
  herald.history = BEFORE_PLAYING_ON.history;
  herald.withheld = null;
  herald.now = BEFORE_PLAYING_ON.now;
  herald.game = { end_at: "1793439960" };
  alerts.owner = null;
  SIGNED_IN.session.user.createdAt = BEFORE_EVERY_NOTE;
  facts.credits = null;
  accountHistory.current = { purchases: [], credits: [], gifts: [], redeemed: [] };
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
const draw = (visiting = false, lessonOwed = false) =>
  root.render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/play"]}>
        <DayDone
          rules={{ ...RULES, endAt: Number(herald.game.end_at) }}
          realm={REALM_7}
          visiting={visiting}
          lessonOwed={lessonOwed}
        />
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
  const share = [...host.querySelectorAll("button")].find((button) => button.textContent === words.dayShare.share);
  await act(async () => share!.click());
  const sheet = document.body.querySelector("section[aria-label='Share your day']")!;
  // A phone draws the tall cut.
  const shown = sheet.querySelector<HTMLElement>(".day-share__frame .day-card")!;
  expect(shown.dataset.cut).toBe("tall");
  expect(shown.querySelector(".day-card__day")?.textContent).toBe("Day 2");
  expect(shown.querySelector(".day-card__realm")?.textContent).toBe("Temtinos");
  // Prod's day 2: its strongest guard fell at a Beasts den.
  expect(shown.querySelector(".day-card__headline")?.textContent).toBe("Beasts cleared");
  expect(shown.querySelector(".day-card__detail")?.textContent).toBe(words.dayShare.guardBeaten("483"));
  // It opened no chest and paid no LORDS: neither is on the card.
  expect([...shown.querySelectorAll(".day-card__haul small")].map((label) => label.textContent)).toEqual([
    "Reveals",
    words.sitesCleared,
    "Labor",
    "Essence",
  ]);
  expect(shares.createShare).toHaveBeenCalledWith({ kind: "frontier-day", chainId: "0x1", gameId: 1, moment: 2 });

  // The link is made as the sheet opens; the post waits for nothing.
  await vi.waitFor(() => expect(sheet.textContent).toContain(words.dayShare.brought("12", "3")));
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
    const open = [...host.querySelectorAll("button")].find((button) => button.textContent === words.dayShare.share);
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
    const share = [...host.querySelectorAll("button")].find((button) => button.textContent === words.dayShare.share);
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
  expect(host.querySelector(`${SUMMARY} [role="status"]`)?.textContent).toBe(words.dayTotalsUnknown);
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
    answers.seen.add(NEWEST_NOTE_LINE);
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
    expect(popup()?.textContent).toContain(words.alertsPopup.brings(alertGroups({}).map((group) => group.label)));
    expect([...answers.seen]).toEqual([NEWEST_NOTE_LINE, "alerts-popup"]);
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

describe("the newest patch note, shown once to each account", () => {
  const newest = frontierNotes[0]!;
  beforeEach(() => {
    alerts.owner = "0x7";
  });
  const card = () => document.body.querySelector(`[role='dialog'][aria-label="${words.app.whatsNew}"]`);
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

  const say = (word: string) =>
    act(async () =>
      [...card()!.querySelectorAll("button")]
        .find((each) => (each.getAttribute("aria-label") ?? each.textContent) === word)!
        .click(),
    );

  it("opens over the player's own map with the note's day, and Open reads it whole", async () => {
    day2Seen();
    await enter();
    expect(card()!.textContent).toContain(words.news.newest(newest.title, formatContentDay(newest.date)));
    await say(words.news.open);
    const changes = [...newest.modes.all, ...newest.modes.frontier];
    for (const { title } of nonEmpty(changes)) expect(card()!.textContent).toContain(title);
  });

  it("closes on Not now and stays closed when the game is entered again", async () => {
    day2Seen();
    await enter();
    await say(words.notNow);
    expect(card()).toBeNull();
    await reload();
    expect(card()).toBeNull();
  });

  it("waits until the match itself holds the screen", async () => {
    day2Seen();
    forwardLayers.bring(launcherLayers);
    await enter();
    expect(card()).toBeNull();
    await act(async () => forwardLayers.bring(gameLayers));
    expect(card()).not.toBeNull();
  });

  it("waits while the day's summary is up", async () => {
    await openTheGame();
    expect(card()).toBeNull();
  });

  it("waits with every other popup while a tutorial step is owed, and opens once none is", async () => {
    day2Seen();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => draw(false, true));
    await readsSettled(client);
    expect(document.body.querySelector("[role='dialog']")).toBeNull();
    expect([...answers.seen]).toEqual([]);
    await act(async () => draw());
    expect(card()).not.toBeNull();
  });

  it.each([
    ["the day after the note", new Date(Date.parse(newest.date) + 24 * 3_600_000).toISOString(), false],
    ["at an unknown date", undefined, false],
    ["the day of the note", `${newest.date}T23:59:59.000Z`, true],
  ])("reaches an account made %s: %s, %s", async (_, createdAt, opens) => {
    SIGNED_IN.session.user.createdAt = createdAt;
    day2Seen();
    await enter();
    expect(card() !== null).toBe(opens);
    expect(answers.seen.has(NEWEST_NOTE_LINE)).toBe(opens);
  });

  it("opens nothing on another player's realm", async () => {
    day2Seen();
    await enter(true);
    expect(card()).toBeNull();
  });
});

describe("the gift reveal, once for each credit into the account", () => {
  beforeEach(() => {
    alerts.owner = "0x7";
    window.localStorage.setItem(`frontier.day-done.1.${RECORDED_DAY.player}`, "2");
    answers.seen.add(NEWEST_NOTE_LINE);
    answers.seen.add("alerts-popup");
    answers.seen.add("starknet-bunker-ask");
    useInGameShopCheckoutStore.getState().close();
  });
  const giftDialog = () =>
    document.body.querySelector(`[role='dialog'][aria-label="${words.gifts.one}"]`) ??
    document.body.querySelector(`[role='dialog'][aria-label="${words.gifts.several}"]`);
  const cards = () =>
    [...(giftDialog()?.querySelectorAll<HTMLElement>("[data-reward]") ?? [])].map((row) => row.textContent);
  const enter = async () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => draw());
    await readsSettled(client);
    await stateSettles(() => expect(useOpeningStore.getState()).toMatchObject({ owner: "0x7", status: "ready" }));
  };
  const reload = async () => {
    act(() => root.unmount());
    root = createRoot(host);
    await enter();
  };
  const collect = async () =>
    act(async () =>
      [...(giftDialog()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === words.shop.collect)!.click(),
    );
  const sent = (sender: string, gift: Partial<SentGift> = {}): SentGift => ({
    credit: creditKeyOf(creditIdOf(sender)),
    chainId: "0x1",
    gameId: 1,
    past: false,
    reason: null,
    ...gift,
  });
  const listGifts = (...gifts: SentGift[]) => {
    accountHistory.current = { ...accountHistory.current, gifts };
  };
  const thanks = (past: boolean) =>
    (["fragments", "pack"] as const).map((kind) =>
      sent(seasonThanksCreditId(kind, SIGNED_IN.session.user.realmsId), {
        past,
        reason: { kind: "label", label: SEASON_THANKS.label },
      }),
    );
  const holdThanks = () => {
    facts.credits = new NativeFactStore();
    facts.credits.applyFacts(seasonThanksRows(RECORDED_DAY.player, SIGNED_IN.session.user.realmsId) as never);
    return facts.credits;
  };
  const credit = (sender: string, amount: number) => {
    const id = creditIdOf(sender);
    return {
      model: "FragmentCredit",
      key: wireKey("FragmentCredit", `1:${id}`),
      value: wire({ game_id: 1, id, account: BigInt(RECORDED_DAY.player), amount: BigInt(amount) }),
    };
  };
  const reasonShown = () => [
    giftDialog()?.getAttribute("aria-label"),
    giftDialog()?.querySelector("[data-message-line]")?.textContent,
  ];

  it("groups the account's new gifts in one reveal, each with what the sender said it was for, and opens it once", async () => {
    holdThanks();
    listGifts(...thanks(false));
    await enter();
    expect(giftDialog()?.getAttribute("aria-label")).toBe(words.gifts.several);
    expect(cards()).toEqual([
      `+${formatExact(SEASON_THANKS.fragments)} ${sharedWords.fragments.other}${SEASON_THANKS.label}`,
      `+${formatExact(1)} ${words.shop.packs[SEASON_THANKS.packId]}${SEASON_THANKS.label}`,
    ]);
    await collect();
    expect(giftDialog()).toBeNull();
    await reload();
    expect(giftDialog()).toBeNull();
  });

  it("shows the Fragments an account kept from Season 1 with the words their carry was sent with", async () => {
    const realmsId = SIGNED_IN.session.user.realmsId;
    const carries = fragmentsCarries({
      chainId: LAB_GAME.chainId,
      gameId: LAB_GAME.gameId,
      realmsId,
      fragments: 150,
    });
    facts.credits = new NativeFactStore();
    facts.credits.applyFacts(carries.flatMap((carry) => keptRows(carry, BigInt(RECORDED_DAY.player))) as never);
    listGifts(
      ...carries.map(({ body }) =>
        sent(body.id, {
          credit: creditKeyOf(creditIdOf(body.id)),
          reason: { kind: "label", label: body.label },
        }),
      ),
    );
    await enter();
    expect(cards()).toEqual([`+${formatExact(150)}${sharedWords.fragments.other}`]);
    expect(reasonShown()).toEqual([words.gifts.one, SEASON_ONE_CARRY.label]);
  });

  it("shows nothing sent before the reveal came, and opens a gift that lands while the player is in the game with what it was for", async () => {
    const held = holdThanks();
    listGifts(...thanks(true));
    await enter();
    expect(giftDialog()).toBeNull();
    listGifts(...thanks(true), sent("friend:0xf00", { reason: { kind: "friend", friend: "Mira" } }));
    await act(async () => {
      held.applyFacts([credit("friend:0xf00", 100)] as never);
      draw();
    });
    await vi.waitFor(() => expect(reasonShown()).toEqual([words.gifts.one, words.gifts.friendReached("Mira")]));
  });

  it.each(["Mira", null])("tells an invited player whose first Veil Boss paid them both (%s)", async (inviter) => {
    facts.credits = new NativeFactStore();
    facts.credits.applyFacts([credit("invited:0xf00", 100)] as never);
    listGifts(sent("invited:0xf00", { reason: { kind: "inviter", inviter } }));
    await enter();
    expect(reasonShown()).toEqual([words.gifts.one, words.gifts.sharedWithInviter(inviter)]);
  });

  it("waits while a checkout is open, then opens only the purchase whose checkout closed before showing it", async () => {
    facts.credits = new NativeFactStore();
    facts.credits.applyFacts([credit("stripe:pi_shown", 1_000), credit("stripe:pi_left", 500)] as never);
    listGifts(sent("stripe:pi_shown"), sent("stripe:pi_left"));
    act(() => useInGameShopCheckoutStore.getState().open({ chainId: "0x1", gameId: 1 }, null, null));
    await enter();
    expect(giftDialog()).toBeNull();
    await act(() => seeLine(giftLine(1, creditIdOf("stripe:pi_shown"))));
    act(() => useInGameShopCheckoutStore.getState().close());
    await vi.waitFor(() => expect(cards()).toEqual([`+${formatExact(500)}${sharedWords.fragments.other}`]));
  });

  it("opens no credit the account's service never sent it, and no gift of another account's", async () => {
    facts.credits = new NativeFactStore();
    facts.credits.applyFacts([credit("bought-in-game", 100)] as never);
    facts.credits.applyFacts(seasonThanksRows("0x7b", SIGNED_IN.session.user.realmsId) as never);
    listGifts(...thanks(false));
    await enter();
    expect(giftDialog()).toBeNull();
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
            <DayDone
              rules={{ ...RULES, endAt: Number(herald.game.end_at) }}
              realm={realm}
              visiting={visiting}
              lessonOwed={false}
            />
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

      const share = [...card.querySelectorAll("button")].find((button) => button.textContent === words.dayShare.share)!;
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
