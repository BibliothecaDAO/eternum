import {
  aspectName,
  aspects,
  formatDate,
  formatDuration,
  raceRewards,
  StructureType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { isAccountOpeningMoment, OPENING_MOMENT_KEY_PATTERN, type Session } from "@realms-world/identity";
import { RACE_CLAIM_WINDOW_SECONDS } from "@realms-world/value-ledger/codecs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => vi.stubGlobal("fetch", async () => new Response(null, { status: 401 })));

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { words } from "@/ui/design-system/kit/words";

import { type DirectoryGame, GUARDIAN_QUERY } from "../herald";
import { markResultsSeen } from "../play/seen-results";
import { linkWalletHref, WALLET_PATH } from "../profile/settings-route";
import {
  deriveSeasonRewardState,
  isTerminalLedgerRead,
  readRewardPopupDismissal,
  seasonEndLine,
  seasonRewardAmountLords,
  seasonRewardLedgerKey,
  seasonRewardRosterKey,
  shouldShowRewardPopup,
  URGENT_REWARD_WINDOW_SECONDS,
  type SeasonRewardLedgerRead,
} from "./season-reward";
import { resultsHref } from "../season-tab/results-link";
import { accountAnswers, leaveThePage } from "../standing-prompts-fixture";
import { lordsTextOf } from "./ledger";
import { SeasonRewardProvider } from "./season-end-popup";

const mounted: (() => Promise<void>)[] = [];

const ENDED_SEASON: DirectoryGame = {
  chainId: "0x5245414c4d53",
  game_id: 3,
  name: "frontier-0",
  mode: "frontier",
  status: "Ended",
  dev_mode_on: false,
  clock_scale: 1,
  expedition: null,
  season_number: 1,
  clock: {
    start_settling_at: 1_695_000_000,
    start_main_at: 1_695_000_000,
    scheduled_end_at: 1_700_000_000,
    end_at: 1_700_000_000,
  },
  player_count: 100,
  aspect_members: { 1: 2, 2: 2, 3: 1, 4: 1 },
  aspect_race: {
    finish_height: 10_000,
    season_days: 50,
    heights: { 1: 10_000, 2: 8_000, 3: 5_000, 4: 4_000 },
    triumph_percents: { 1: 10, 2: 20, 3: 30, 4: 40 },
    winner: 1,
  },
  player_state: {
    registered: true,
    settled: true,
    held_realm_id: null,
    has_home_source: false,
    taken_realm_ids: [],
    fragments: null,
    ancient_seal: false,
    structures: [
      {
        entity_id: 1,
        category: StructureType.Realm,
        level: 1,
        realm_id: 3098,
        coord_x: null,
        coord_y: null,
        resources_packed: "0",
        aspect: 1,
        has_wonder: false,
        realm_skin: 0,
        name: "Tulleli",
      },
    ],
  },
  registration: null,
  settled_realms_count: 1,
  settled_villages_count: 0,
  settlement: null,
};

const ROSTER = [
  {
    rank: 1,
    entity_id: "1",
    realm_id: 3098,
    owner: "0x1",
    glory: String(3_000n * RESOURCE_PRECISION_BIGINT),
    ancient_seal: false,
  },
  {
    rank: 2,
    entity_id: "2",
    realm_id: 3099,
    owner: "0x2",
    glory: String(1_000n * RESOURCE_PRECISION_BIGINT),
    ancient_seal: false,
  },
];

const SESSION: Session = {
  session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
  user: {
    id: "u",
    realmsId: "0x7",
    name: "Kael",
    email: "kael@realms.test",
    image: null,
    address: null,
  },
} as unknown as Session;

const answerSettledHistory = () =>
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = new URL(String(input), window.location.origin);
    if (url.pathname !== "/api/directory/history") return new Response(null, { status: 401 });
    const settled = { ...ENDED_SEASON, status: "Settled" };
    const games = [url.searchParams.has("player") ? settled : { ...settled, player_state: null }];
    return Response.json({ games, next: null, failures: [] });
  });

const mountProvider = async (
  ledger: SeasonRewardLedgerRead,
  path = "/",
  settled = false,
  { session = SESSION, roster = ROSTER, season = ENDED_SEASON } = {},
) => {
  vi.spyOn(identityClient, "getSession").mockResolvedValue(session);
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => account.add(additions));
  useIdentitySessionStore.getState().applySession(session);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(GUARDIAN_QUERY.queryKey, { publicKey: "0x1", accountClassHash: "0x2" });
  client.setQueryData(["shell", "directory", "0x7"], { games: settled ? [] : [season] });
  if (settled) answerSettledHistory();
  else client.setQueryData(["shell", "history", "all"], []);
  client.setQueryData(seasonRewardRosterKey(ENDED_SEASON.chainId, ENDED_SEASON.game_id, 1), roster);
  client.setQueryData(seasonRewardLedgerKey(ENDED_SEASON.chainId, ENDED_SEASON.game_id, 1), ledger);

  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <SeasonRewardProvider>{null}</SeasonRewardProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
};

let account = accountAnswers();
const popup = () => document.body.querySelector<HTMLElement>('[role="dialog"]');
const steps = () =>
  [...popup()!.querySelectorAll<HTMLElement>("[data-kind]")].map((button) => [button.dataset.kind, button.textContent]);
const closePopup = () =>
  act(async () => document.body.querySelector<HTMLElement>(`[aria-label="${words.close}"]`)!.click());

beforeEach(async () => {
  account = accountAnswers();
  await leaveThePage("another");
  window.sessionStorage.clear();
  useIdentitySessionStore.getState().applySession(null);
});

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount();
  vi.restoreAllMocks();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
});

describe("seasonRewardAmountLords", () => {
  it("matches raceRewards exactly and splits the finish bonus between Aspects tied at the finish height", () => {
    const tied = {
      aspect_race: {
        finish_height: 10_000,
        season_days: 50,
        heights: { 1: 10_000, 2: 10_000, 3: 5_000, 4: 4_000 },
        triumph_percents: { 1: 10, 2: 20, 3: 30, 4: 40 },
        winner: 2 as const,
      },
    };
    const fromRelay = (aspect: 1 | 2) =>
      raceRewards({
        winner: 2,
        heights: aspects.map(({ id }) => ({ aspect: id, height: tied.aspect_race.heights[id] })),
        members: ROSTER.map((member) => ({ home: BigInt(member.entity_id), aspect, glory: BigInt(member.glory) })),
      }).rewards;

    const expectedAspect1Own = fromRelay(1).find((row) => row.home === 1n)!.amount;
    const expectedAspect2Own = fromRelay(2).find((row) => row.home === 1n)!.amount;

    expect(seasonRewardAmountLords(tied, 1, 1, ROSTER)).toBe(expectedAspect1Own);
    expect(seasonRewardAmountLords(tied, 1, 2, ROSTER)).toBe(expectedAspect2Own);
    expect(expectedAspect2Own).toBe(expectedAspect1Own);
    expect(seasonRewardAmountLords({ aspect_race: { ...tied.aspect_race, winner: undefined } }, 1, 2, ROSTER)).toBe(0n);
    expect(seasonRewardAmountLords(tied, 99, 2, ROSTER)).toBe(0n);
  });
});

describe("deriveSeasonRewardState", () => {
  const postedAt = 1_700_000_000;
  const base = {
    seasonTitle: "Season 1",
    earnedLords: 1_420n * 10n ** 18n,
    payoutWallet: null,
    ledger: { postedAt, closed: false, paid: null, transactionHash: null } satisfies SeasonRewardLedgerRead,
  };

  it("uses postedAt + RACE_CLAIM_WINDOW_SECONDS for waiting, urgent <24h, and expired windows", () => {
    const normal = deriveSeasonRewardState({ ...base, now: postedAt + 3600 });
    expect(normal?.status).toBe("waiting");
    if (normal?.status === "waiting") {
      expect(normal.deadline).toBe(postedAt + RACE_CLAIM_WINDOW_SECONDS);
      expect(normal.urgent).toBe(false);
    }

    const urgent = deriveSeasonRewardState({
      ...base,
      now: postedAt + RACE_CLAIM_WINDOW_SECONDS - URGENT_REWARD_WINDOW_SECONDS + 60,
    });
    expect(urgent?.status).toBe("waiting");
    if (urgent?.status === "waiting") {
      expect(urgent.urgent).toBe(true);
    }

    expect(deriveSeasonRewardState({ ...base, now: postedAt + RACE_CLAIM_WINDOW_SECONDS })).toBeNull();
    expect(deriveSeasonRewardState({ ...base, ledger: null, now: postedAt + 3600 })).toBeNull();
    expect(
      deriveSeasonRewardState({
        ...base,
        ledger: { postedAt: null, closed: false, paid: null, transactionHash: null },
        now: postedAt + 3600,
      }),
    ).toMatchObject({ status: "unposted", lords: base.earnedLords, wallet: null });
  });

  it("keeps a reward under 1 LORDS as earned, never as nothing", () => {
    const half = deriveSeasonRewardState({ ...base, earnedLords: 10n ** 18n / 2n, now: postedAt + 3600 });
    expect(half).toMatchObject({ status: "waiting", lords: 10n ** 18n / 2n });
  });

  it("transitions to sending once a wallet is linked and paid once the ledger records payment", () => {
    const wallet = "0x04a1";
    const sending = deriveSeasonRewardState({ ...base, payoutWallet: wallet, now: postedAt + 3600 });
    expect(sending?.status).toBe("sending");

    const paid = deriveSeasonRewardState({
      ...base,
      payoutWallet: wallet,
      now: postedAt + 3600,
      ledger: {
        postedAt,
        closed: false,
        paid: { wallet, amount: 1_420n * 10n ** 18n },
        transactionHash: "0xabc",
      },
      explorerUrl: "https://voyager.online",
    });
    expect(paid).toMatchObject({
      status: "paid",
      lords: 1_420n * 10n ** 18n,
      wallet,
      transactionUrl: "https://voyager.online/tx/0xabc",
    });
  });

  it("stops polling for terminal ledger states (null, closed, paid, expired)", () => {
    expect(isTerminalLedgerRead(null, postedAt + 100)).toBe(true);
    expect(isTerminalLedgerRead(undefined, postedAt + 100)).toBe(false);
    expect(isTerminalLedgerRead(base.ledger, postedAt + 3600)).toBe(false);
    expect(isTerminalLedgerRead(base.ledger, postedAt + RACE_CLAIM_WINDOW_SECONDS)).toBe(true);
    expect(isTerminalLedgerRead({ ...base.ledger, closed: true }, postedAt + 3600)).toBe(true);
    expect(isTerminalLedgerRead({ ...base.ledger, paid: { wallet: "0x1", amount: 1n } }, postedAt + 3600)).toBe(true);
  });
});

describe("the season end popup", () => {
  const expectedLords = seasonRewardAmountLords({ aspect_race: ENDED_SEASON.aspect_race! }, 1, 1, ROSTER);

  it("shows earned LORDS through SeasonRewardProvider, closes from its cross, and re-prompts inside <24h", async () => {
    const now = Math.floor(Date.now() / 1000);
    const postedAt = now - 10 * 3600;
    const deadline = postedAt + RACE_CLAIM_WINDOW_SECONDS;

    await mountProvider({ postedAt, closed: false, paid: null, transactionHash: null }, "/");
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain(lordsTextOf(expectedLords));
    expect(dialog?.textContent).toContain(words.seasonReward.automaticLine);
    expect(dialog?.textContent).toContain(words.linkWalletBy(formatDate(deadline)));
    expect(dialog?.textContent).toContain(words.linkWallet);

    await closePopup();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(readRewardPopupDismissal("0x5245414c4d53:3")).toEqual({ stage: "waiting" });
    expect(
      shouldShowRewardPopup(
        deriveSeasonRewardState({
          seasonTitle: "Season 1",
          earnedLords: expectedLords,
          payoutWallet: null,
          ledger: { postedAt, closed: false, paid: null, transactionHash: null },
          now,
        }),
        readRewardPopupDismissal("0x5245414c4d53:3"),
      ),
    ).toBe(false);

    const urgentPostedAt = now - (RACE_CLAIM_WINDOW_SECONDS - (11 * 3600 + 42 * 60));
    await mountProvider({ postedAt: urgentPostedAt, closed: false, paid: null, transactionHash: null }, "/");
    const urgentDialog = document.body.querySelector('[role="dialog"]');
    expect(urgentDialog?.textContent).toContain(words.seasonReward.linkWalletNow);
    expect(urgentDialog?.textContent).toContain(
      words.seasonReward.urgentTitle(
        formatDuration(urgentPostedAt + RACE_CLAIM_WINDOW_SECONDS - now),
        lordsTextOf(expectedLords),
      ),
    );
  });

  it("still prompts once the season is settled and only the player's own history names their realm", async () => {
    const postedAt = Math.floor(Date.now() / 1000) - 3600;
    await mountProvider({ postedAt, closed: false, paid: null, transactionHash: null }, "/", true);
    await vi.waitFor(() =>
      expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(lordsTextOf(expectedLords)),
    );
  });

  const OPEN_LEDGER = (): SeasonRewardLedgerRead => ({
    postedAt: Math.floor(Date.now() / 1000) - 3600,
    closed: false,
    paid: null,
    transactionHash: null,
  });
  const LINKED = { ...SESSION, user: { ...SESSION.user, address: "0x04a1" } } as Session;
  const NO_GLORY = ROSTER.map((member) => ({ ...member, glory: "0" }));

  it("tells a winner with no wallet the result, the place, the prize and its deadline, the wallet first", async () => {
    await mountProvider(OPEN_LEDGER());
    expect(popup()?.textContent).toContain(words.aspectPage.won(aspectName(1)));
    expect(popup()?.textContent).toContain(
      words.seasonReward.yourPlace("#1", words.recap.ofAspectRealms("2", aspectName(1))),
    );
    expect(steps()).toEqual([
      ["primary", words.linkWallet],
      ["secondary", words.seasonReward.seeSeason],
    ]);
  });

  it("asks a winner for a wallet before the prizes are posted, with no date to give", async () => {
    await mountProvider({ ...OPEN_LEDGER(), postedAt: null });
    expect(popup()?.textContent).toContain(lordsTextOf(expectedLords));
    expect(popup()?.querySelector("[data-urgent]")).toBeNull();
    expect(steps()[0]).toEqual(["primary", words.linkWallet]);
  });

  it("asks a winner for a wallet at each visit, prizes posted or not, while the account's service is down", async () => {
    account.down = true;
    for (const postedAt of [null, OPEN_LEDGER().postedAt, null]) {
      await mountProvider({ ...OPEN_LEDGER(), postedAt });
      expect(steps()[0]).toEqual(["primary", words.linkWallet]);
      await closePopup();
      expect(popup()).toBeNull();
      await mounted.pop()!();
      await leaveThePage();
    }
    expect([...account.seen]).toEqual([]);
  });

  it("records the season as told by a line the account's service already keeps, with no season asked for", () => {
    const line = seasonEndLine(ENDED_SEASON.clock.start_main_at);
    expect([OPENING_MOMENT_KEY_PATTERN.test(line), isAccountOpeningMoment(line)]).toEqual([true, true]);
  });

  it("leads a winner with a wallet, and a player with no prize, to their season", async () => {
    await mountProvider(OPEN_LEDGER(), "/", false, { session: LINKED });
    expect(popup()?.textContent).toContain(words.seasonReward.sendingTitle);
    expect(steps()).toEqual([["primary", words.seasonReward.seeSeason]]);
    await mounted.pop()!();

    await mountProvider(OPEN_LEDGER(), "/", false, { roster: NO_GLORY });
    expect(popup()?.textContent).toContain(words.seasonReward.youPlayedFor(aspectName(1)));
    expect(steps()).toEqual([["primary", words.seasonReward.seeSeason]]);
  });

  it("bursts the winning Aspect's mark, larger for its own players, and nothing when no Aspect finished", async () => {
    const burst = () => {
      const { aspectBurst, won } = popup()!.querySelector<HTMLElement>("[data-aspect-burst]")?.dataset ?? {};
      return [aspectBurst, won];
    };
    const { aspect_race: race } = ENDED_SEASON;
    const lost: DirectoryGame = {
      ...ENDED_SEASON,
      aspect_race: { ...race!, heights: { 1: 8_000, 2: 10_000, 3: 5_000, 4: 4_000 }, winner: 2 },
    };
    await mountProvider(OPEN_LEDGER(), "/", false, { season: lost });
    expect(popup()?.textContent).toContain(words.aspectPage.won(aspectName(2)));
    expect(burst()).toEqual(["2", "theirs"]);
    await mounted.pop()!();

    await mountProvider(OPEN_LEDGER());
    expect(burst()).toEqual(["1", "own"]);
    await mounted.pop()!();

    const unwon: DirectoryGame = {
      ...ENDED_SEASON,
      aspect_race: { ...race!, winner: undefined, finish_height: 20_000 },
    };
    await mountProvider(OPEN_LEDGER(), "/", false, { season: unwon });
    expect(popup()?.textContent).toContain(words.aspectPage.noFinisher);
    expect(burst()).toEqual([undefined, undefined]);
  });

  it("is told once an account, and again at each visit only while a prize waits", async () => {
    const visit = (wallet: boolean) => mountProvider(OPEN_LEDGER(), "/", false, wallet ? { session: LINKED } : {});
    await visit(true);
    await closePopup();
    expect(popup()).toBeNull();
    expect([...account.seen]).toEqual([seasonEndLine(ENDED_SEASON.clock.start_main_at)]);
    await mounted.pop()!();

    await leaveThePage();
    await visit(true);
    expect(popup()).toBeNull();
    await mounted.pop()!();

    await leaveThePage();
    await visit(false);
    expect(steps()[0]).toEqual(["primary", words.linkWallet]);
  });

  it("opens again with the deadline once the prizes are posted, in a tab that closed it before", async () => {
    await mountProvider({ ...OPEN_LEDGER(), postedAt: null });
    await closePopup();
    expect(popup()).toBeNull();
    await mounted.pop()!();
    await mountProvider(OPEN_LEDGER());
    expect(popup()?.querySelector("[data-urgent]")).not.toBeNull();
  });

  it("is not told to a player who already met the season on its Results, unless a prize waits", async () => {
    markResultsSeen(`${ENDED_SEASON.chainId}:${ENDED_SEASON.game_id}`);
    await mountProvider(OPEN_LEDGER(), "/", false, { session: LINKED });
    expect(popup()).toBeNull();
    await mounted.pop()!();
    await mountProvider(OPEN_LEDGER());
    expect(steps()[0]).toEqual(["primary", words.linkWallet]);
  });

  it("stays away from the two pages it leads to: the wallet tab (#wallet or ?next=) and the Results", async () => {
    const now = Math.floor(Date.now() / 1000);
    const ledger: SeasonRewardLedgerRead = { postedAt: now - 3600, closed: false, paid: null, transactionHash: null };
    for (const itsPage of [
      WALLET_PATH,
      linkWalletHref("/shop"),
      resultsHref({ chainId: ENDED_SEASON.chainId, gameId: ENDED_SEASON.game_id }),
    ]) {
      await mountProvider(ledger, itsPage);
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
      await mounted.pop()!();
    }
  });
});
