import {
  aspectName,
  formatDuration,
  RACE_POOL_LORDS,
  sharedWords,
  StructureType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { isAccountOpeningMoment, OPENING_MOMENT_KEY_PATTERN, type Session } from "@realms-world/identity";
import { RACE_CLAIM_WINDOW_SECONDS } from "@realms-world/value-ledger/codecs";
import { QueryClient, QueryClientProvider, useIsFetching } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const network = vi.hoisted(() => {
  const nobody = async (_input: string | URL, _init?: RequestInit) => new Response(null, { status: 401 });
  const network = { nobody, answer: nobody };
  vi.stubGlobal("fetch", (input: string | URL, init?: RequestInit) => network.answer(input, init));
  return network;
});
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => ({ url: "https://herald.test/" }),
}));

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { words } from "@/ui/design-system/kit/words";

import { type DirectoryGame, GUARDIAN_QUERY } from "../herald";
import { markResultsSeen } from "../play/seen-results";
import { linkWalletHref, PROFILE_PATH, WALLET_PATH } from "../profile/settings-route";
import {
  deriveSeasonRewardState,
  isTerminalLedgerRead,
  readRewardPopupDismissal,
  seasonEndLine,
  seasonRewardLedgerKey,
  seasonRewardRosterKey,
  shouldShowRewardPopup,
  URGENT_REWARD_WINDOW_SECONDS,
  type SeasonRewardLedgerRead,
} from "./season-reward";
import { lordsTextOf } from "./ledger";
import { lordsWonIn, readSeasonPrizes, seasonPrizesKey } from "./season-prizes";
import { owedRace, readRaceHoldings } from "../../../../value-relay/src/race-facts";
import { resultsHref } from "../season-tab/results-link";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { nonEmpty } from "@/testing/non-empty";
import { useStandingPlace } from "@/launcher/standing";
import { accountAnswers, leaveThePage } from "../standing-prompts-fixture";
import { useIsSeasonRewardRead } from "./season-reward-context";
import { SeasonRewardProvider } from "./season-reward-provider";

const PAID_AT = 1_800_000_000;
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

const OWN_SHARE = 1_250n * 10n ** 18n;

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

const answerSettledHistory = () => {
  network.answer = async (input: string | URL) => {
    const url = new URL(String(input), window.location.origin);
    if (url.pathname !== "/api/directory/history") return new Response(null, { status: 401 });
    const settled = { ...ENDED_SEASON, status: "Settled" };
    const games = [url.searchParams.has("player") ? settled : { ...settled, player_state: null }];
    return Response.json({ games, next: null, failures: [] });
  };
};

const PrizeRead = () => {
  const isRead = useIsSeasonRewardRead();
  const isAsking = useIsFetching() > 0;
  return <output data-prize-read>{isAsking ? "asking" : String(isRead)}</output>;
};
const mountProvider = async (
  ledger: SeasonRewardLedgerRead,
  path = "/",
  settled = false,
  { session = SESSION, roster = ROSTER, season = ENDED_SEASON, won = OWN_SHARE as bigint | null, decided = true } = {},
) => {
  vi.spyOn(identityClient, "getSession").mockResolvedValue(session);
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => account.add(additions));
  useIdentitySessionStore.getState().applySession(session);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(GUARDIAN_QUERY.queryKey, { accountClassHash: "0x2", approver: "0x1" });
  client.setQueryData(["shell", "directory", "0x7"], { games: settled ? [] : [season] });
  if (settled) answerSettledHistory();
  else client.setQueryData(["shell", "history", "all"], []);
  client.setQueryData(seasonRewardRosterKey(ENDED_SEASON.chainId, ENDED_SEASON.game_id, 1), roster);
  client.setQueryData(seasonRewardLedgerKey(ENDED_SEASON.chainId, ENDED_SEASON.game_id, 1), ledger);
  if (won !== null)
    client.setQueryData(
      seasonPrizesKey(
        { chainId: ENDED_SEASON.chainId, gameId: ENDED_SEASON.game_id },
        settled ? "Settled" : "Ended",
        1n,
      ),
      { decided, pools: [{ name: "glory", lords: RACE_POOL_LORDS.glory, share: won }] },
    );

  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <SeasonRewardProvider>
            <PrizeRead />
          </SeasonRewardProvider>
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
const step = () =>
  [...popup()!.querySelectorAll("button")].map((button) => button.textContent).find((said) => said !== "") ?? null;
const told = () => popup()?.textContent ?? "";
const closePopup = () =>
  act(async () => document.body.querySelector<HTMLElement>(`[aria-label="${words.notNow}"]`)!.click());

beforeEach(async () => {
  standGameInterfaceInTestPage();
  useStandingPlace.setState({ drawn: true });
  account = accountAnswers();
  await leaveThePage("another");
  window.sessionStorage.clear();
  useIdentitySessionStore.getState().applySession(null);
});

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount();
  vi.restoreAllMocks();
  network.answer = network.nobody;
});

describe("deriveSeasonRewardState", () => {
  const postedAt = 1_700_000_000;
  const base = {
    seasonTitle: "Season 1",
    lords: OWN_SHARE,
    payoutWallet: null,
    ledger: { postedAt, closed: false, paid: null, payment: null } satisfies SeasonRewardLedgerRead,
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
        ledger: { postedAt: null, closed: false, paid: null, payment: null },
        now: postedAt + 3600,
      }),
    ).toEqual({ status: "unposted", seasonTitle: "Season 1", wallet: null });
  });

  it("tells no reward to a player who shares in no pool", () => {
    expect(deriveSeasonRewardState({ ...base, lords: 0n, now: postedAt + 3600 })).toBeNull();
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
        payment: { transactionHash: "0xabc", paidAt: PAID_AT },
      },
      explorerUrl: "https://voyager.online",
    });
    expect(paid).toMatchObject({
      status: "paid",
      lords: 1_420n * 10n ** 18n,
      wallet,
      transactionUrl: "https://voyager.online/tx/0xabc",
      paidAt: PAID_AT,
    });
  });

  it("stops polling for terminal ledger states (null, closed, paid, expired)", () => {
    expect(isTerminalLedgerRead(null, postedAt + 100)).toBe(true);
    expect(isTerminalLedgerRead(undefined, postedAt + 100)).toBe(false);
    expect(isTerminalLedgerRead(base.ledger, postedAt + 3600)).toBe(false);
    expect(isTerminalLedgerRead(base.ledger, postedAt + RACE_CLAIM_WINDOW_SECONDS)).toBe(true);
    expect(isTerminalLedgerRead({ ...base.ledger, closed: true }, postedAt + 3600)).toBe(true);
    const paid = { ...base.ledger, paid: { wallet: "0x1", amount: 1n } };
    const paymentAt = (paidAt: number | null) => ({ ...paid, payment: { transactionHash: "0xabc", paidAt } });
    expect(isTerminalLedgerRead(paymentAt(PAID_AT), postedAt + 3600)).toBe(true);
    expect(isTerminalLedgerRead(paymentAt(null), postedAt + 3600)).toBe(false);
    expect(isTerminalLedgerRead({ ...paid, closed: true }, postedAt + 3600)).toBe(false);
  });
});

describe("the season end popup", () => {
  it("tells how many LORDS wait, closes from its cross, and re-prompts inside <24h", async () => {
    const now = Math.floor(Date.now() / 1000);
    const postedAt = now - 10 * 3600;
    const deadline = postedAt + RACE_CLAIM_WINDOW_SECONDS;

    await mountProvider({ postedAt, closed: false, paid: null, payment: null }, "/");
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain(words.seasonReward.waiting(lordsTextOf(OWN_SHARE)));
    expect(dialog?.querySelector("[data-lords]")?.getAttribute("data-lords")).toBe("waiting");
    expect(dialog?.textContent).toContain(words.seasonReward.automaticLine);
    expect(dialog?.textContent).toContain(words.seasonReward.timeLeftToLink(formatDuration(deadline - now)));
    expect(dialog?.textContent).toContain(words.linkWallet);

    await closePopup();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(readRewardPopupDismissal("0x5245414c4d53:3")).toEqual({ stage: "waiting" });
    expect(
      shouldShowRewardPopup(
        deriveSeasonRewardState({
          seasonTitle: "Season 1",
          lords: OWN_SHARE,
          payoutWallet: null,
          ledger: { postedAt, closed: false, paid: null, payment: null },
          now,
        }),
        readRewardPopupDismissal("0x5245414c4d53:3"),
      ),
    ).toBe(false);

    const urgentPostedAt = now - (RACE_CLAIM_WINDOW_SECONDS - (11 * 3600 + 42 * 60));
    await mountProvider({ postedAt: urgentPostedAt, closed: false, paid: null, payment: null }, "/");
    const urgentDialog = document.body.querySelector('[role="dialog"]');
    expect(urgentDialog?.textContent).toContain(words.seasonReward.linkWalletNow);
    expect(urgentDialog?.textContent).toContain(
      words.seasonReward.timeLeftToLink(formatDuration(urgentPostedAt + RACE_CLAIM_WINDOW_SECONDS - now)),
    );
  });

  it("counts the prize as read only once every read behind it came back, never after one that failed", async () => {
    const paid = { wallet: "0x04a1", amount: OWN_SHARE };
    const ledgerPaidAt = (paidAt: number | null) => ({
      ...OPEN_LEDGER(),
      paid,
      payment: { transactionHash: "0xabc", paidAt },
    });
    const isRead = (page: HTMLElement) => page.querySelector("[data-prize-read]")!.textContent;
    const refused = await mountProvider(ledgerPaidAt(PAID_AT));
    await vi.waitFor(() => expect(isRead(refused)).toBe("false"));
    const undated = await mountProvider(ledgerPaidAt(null), "/", true);
    await vi.waitFor(() => expect(isRead(undated)).toBe("false"));
    const answered = await mountProvider(ledgerPaidAt(PAID_AT), "/", true);
    await vi.waitFor(() => expect(isRead(answered)).toBe("true"));
  });

  it("still prompts once the season is settled and only the player's own history names their realm", async () => {
    const postedAt = Math.floor(Date.now() / 1000) - 3600;
    await mountProvider({ postedAt, closed: false, paid: null, payment: null }, "/", true);
    await vi.waitFor(() =>
      expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(
        words.seasonReward.waiting(lordsTextOf(OWN_SHARE)),
      ),
    );
  });

  const OPEN_LEDGER = (): SeasonRewardLedgerRead => ({
    postedAt: Math.floor(Date.now() / 1000) - 3600,
    closed: false,
    paid: null,
    payment: null,
  });
  const LINKED = { ...SESSION, user: { ...SESSION.user, address: "0x04a1" } } as Session;

  it("tells a winner with no wallet the result, the place, the prize and its deadline, the wallet first", async () => {
    await mountProvider(OPEN_LEDGER());
    expect(popup()?.textContent).toContain(words.aspectPage.won(aspectName(1)));
    expect(popup()?.textContent).toContain(
      words.seasonReward.yourPlace("#1", words.recap.ofAspectRealms("2", aspectName(1))),
    );
    expect(step()).toBe(words.linkWallet);
  });

  it("asks a winner for a wallet before the prizes are posted, with no date to give", async () => {
    await mountProvider({ ...OPEN_LEDGER(), postedAt: null });
    expect(popup()?.textContent).toContain(words.seasonReward.waitingBadge);
    expect(popup()?.querySelector("[data-urgent]")).toBeNull();
    expect(step()).toBe(words.linkWallet);
  });

  it("asks a winner for a wallet at each visit, prizes posted or not, while the account's service is down", async () => {
    account.down = true;
    for (const postedAt of [null, OPEN_LEDGER().postedAt, null]) {
      await mountProvider({ ...OPEN_LEDGER(), postedAt });
      expect(step()).toBe(words.linkWallet);
      await closePopup();
      expect(popup()).toBeNull();
      await mounted.pop()!();
      await leaveThePage();
    }
    expect([...account.seen]).toEqual([]);
  });

  const answerRace = (realm: { glory: bigint; progress: bigint; bosses: number }, decided = true) => {
    const rows: Record<string, Record<string, unknown>[]> = {
      GameRelease: [{ release_id: 52, created_release_id: 52 }],
      RaceResult: decided ? [{ winner: 2, ended_at: "1", scheduled_end_at: "1" }] : [],
      HomeAspect: [{ home: "1", aspect: 1 }],
      RaceMember: [{ entity_id: "1", glory: String(realm.glory), contribution: String(realm.progress) }],
      Achievement: [{ entity_id: "1", achievement: 11, count: String(realm.bosses) }],
    };
    serveRace(rows);
  };
  const answerNode = (method: string) => {
    if (method === "starknet_chainId") return ENDED_SEASON.chainId;
    if (method === "starknet_specVersion") return "0.10.0";
    const block = { status: "ACCEPTED_ON_L2", block_number: 9, block_hash: "0x9", parent_hash: "0x8" };
    return { ...block, timestamp: 1_700_000_000, transactions: [] };
  };
  const serveRace = (rows: Record<string, Record<string, unknown>[]>) => {
    network.answer = async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input), window.location.origin);
      if (url.host === "node.test") {
        const { id, method } = JSON.parse(String(init!.body)) as { id: number; method: string };
        return Response.json({ jsonrpc: "2.0", id, result: answerNode(method) });
      }
      if (url.host !== "herald.test") return new Response(null, { status: 401 });
      const served = url.searchParams
        .get("models")!
        .split(",")
        .map((model) => ({
          model,
          rows: rows[model]!.map((value) => ({ key: "0x1", value: { game_id: 3, ...value } })),
        }));
      return Response.json({ game_id: "3", confirmed_block: 9, models: served });
    };
  };
  const GLORY = RESOURCE_PRECISION_BIGINT;

  it.each([
    ["Glory and no Veil boss", { glory: 500n * GLORY, progress: 0n, bosses: 0 }, null],
    ["Progress only", { glory: 0n, progress: GLORY, bosses: 0 }, "100,000"],
    ["a Veil boss and Progress", { glory: 500n * GLORY, progress: GLORY, bosses: 1 }, "200,000"],
    ["neither", { glory: 0n, progress: 0n, bosses: 0 }, null],
  ])("says the LORDS that wait from the race's own rows once posted: %s", async (_, realm, lords) => {
    answerRace(realm);
    await mountProvider(OPEN_LEDGER(), "/", false, { won: null });
    await vi.waitFor(() => expect(popup()).not.toBeNull());
    if (lords === null) expect(popup()!.querySelector("[data-lords]")).toBeNull();
    else expect(told()).toContain(words.seasonReward.waiting(lords));
    expect(step()).toBe(lords === null ? words.seasonReward.seeSeason : words.linkWallet);
  });

  const FINISHED_RACE = {
    GameRelease: [{ release_id: 52, created_release_id: 52 }],
    RaceResult: [{ winner: 1, ended_at: "1", scheduled_end_at: "1" }],
    HomeAspect: [1, 2, 3, 4].map((home) => ({ home: String(home), aspect: home === 3 ? 2 : 1 })),
    RaceMember: [
      { entity_id: "1", glory: String(701n * GLORY + 1n), contribution: String(311n * GLORY) },
      { entity_id: "2", glory: String(1_999n * GLORY), contribution: String(7n * GLORY + 3n) },
      { entity_id: "3", glory: String(13n * GLORY), contribution: String(1_777n * GLORY) },
      { entity_id: "4", glory: String(5_000n * GLORY), contribution: "0" },
    ],
    Achievement: [1, 2, 3].map((home) => ({ entity_id: String(home), achievement: 11, count: "1" })),
    Structure: [1, 2, 3, 4].map((home) => ({ entity_id: String(home), owner: `0x${home}` })),
  };
  const NODE = { chainId: ENDED_SEASON.chainId, rpcUrl: "https://node.test/", gamesAddress: "0x20", firstRelease: 1 };

  it("shows, on a finished season's rows, the LORDS the relay pays to the last digit, and none before they are posted", async () => {
    serveRace(FINISHED_RACE);
    const paid = owedRace((await readRaceHoldings(NODE, "https://herald.test/", 3))!, 0n).rewards;
    expect(paid.map(({ home }) => home)).toEqual([1n, 2n, 3n]);
    for (const { home, amount } of nonEmpty(paid))
      expect(lordsWonIn((await readSeasonPrizes("https://herald.test/", 3, home))!)).toBe(amount);
    expect(lordsWonIn((await readSeasonPrizes("https://herald.test/", 3, 4n))!)).toBe(0n);

    const own = lordsTextOf(paid[0]!.amount);
    await mountProvider({ ...OPEN_LEDGER(), postedAt: null }, "/", false, { won: null });
    await vi.waitFor(() => expect(told()).toContain(words.seasonReward.waitingBadge));
    expect(told()).not.toContain(own);
    await mounted.pop()!();

    await mountProvider(OPEN_LEDGER(), "/", false, { won: null });
    await vi.waitFor(() => expect(told()).toContain(words.seasonReward.waiting(own)));
  });

  it("says nothing of a season whose result is not written yet", async () => {
    const realm = { glory: 500n * GLORY, progress: GLORY, bosses: 1 };
    answerRace(realm);
    expect((await readSeasonPrizes("https://herald.test/", 3, 1n))?.decided).toBe(true);
    answerRace(realm, false);
    expect((await readSeasonPrizes("https://herald.test/", 3, 1n))?.decided).toBe(false);
    await mountProvider(OPEN_LEDGER(), "/", false, { decided: false });
    expect(popup()).toBeNull();
  });

  it("records the season as told by a line the account's service already keeps, with no season asked for", () => {
    const line = seasonEndLine(ENDED_SEASON.clock.start_main_at);
    expect([OPENING_MOMENT_KEY_PATTERN.test(line), isAccountOpeningMoment(line)]).toEqual([true, true]);
  });

  it("leads a winner with a wallet, and a player with no prize, to their season", async () => {
    await mountProvider(OPEN_LEDGER(), "/", false, { session: LINKED });
    expect(popup()?.textContent).toContain(words.seasonReward.sendingTitle);
    expect(step()).toBe(words.seasonReward.seeSeason);
    await mounted.pop()!();

    const noGlory = ROSTER.map((member) => ({ ...member, glory: "0" }));
    await mountProvider(OPEN_LEDGER(), "/", false, { roster: noGlory, won: 0n });
    expect(popup()?.textContent).toContain(words.seasonReward.youPlayedFor(aspectName(1)));
    expect(step()).toBe(words.seasonReward.seeSeason);
  });

  it("says who won, or that no Aspect finished", async () => {
    const { aspect_race: race } = ENDED_SEASON;
    const lost: DirectoryGame = {
      ...ENDED_SEASON,
      aspect_race: { ...race!, heights: { 1: 8_000, 2: 10_000, 3: 5_000, 4: 4_000 }, winner: 2 },
    };
    await mountProvider(OPEN_LEDGER(), "/", false, { season: lost });
    expect(told()).toContain(words.aspectPage.won(aspectName(2)));
    await mounted.pop()!();

    const unwon: DirectoryGame = {
      ...ENDED_SEASON,
      aspect_race: { ...race!, winner: undefined, finish_height: 20_000 },
    };
    await mountProvider(OPEN_LEDGER(), "/", false, { season: unwon });
    expect(told()).toContain(words.aspectPage.noFinisher);
  });

  it("gives the LORDS paid, and then only leads to the season", async () => {
    const paid = { wallet: "0x04a1", amount: 240n * 10n ** 18n };
    await mountProvider(
      { ...OPEN_LEDGER(), paid, payment: { transactionHash: "0xabc", paidAt: PAID_AT } },
      "/",
      false,
      { session: LINKED },
    );
    expect(popup()!.querySelector("[data-lords=paid]")?.textContent).toBe(
      `240 ${sharedWords.lords}${words.seasonReward.paidChip}`,
    );
    expect(step()).toBe(words.seasonReward.seeSeason);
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
    expect(step()).toBe(words.linkWallet);
  });

  it("opens again with the deadline once the prizes are posted, in a tab that closed it before", async () => {
    await mountProvider({ ...OPEN_LEDGER(), postedAt: null });
    await closePopup();
    expect(popup()).toBeNull();
    await mounted.pop()!();
    await mountProvider(OPEN_LEDGER());
    expect(told()).toContain(words.seasonReward.timeLeftToLink(formatDuration(RACE_CLAIM_WINDOW_SECONDS - 3600)));
  });

  it("is not told to a player who already met the season on its Results, unless a prize waits", async () => {
    markResultsSeen(`${ENDED_SEASON.chainId}:${ENDED_SEASON.game_id}`);
    await mountProvider(OPEN_LEDGER(), "/", false, { session: LINKED });
    expect(popup()).toBeNull();
    await mounted.pop()!();
    await mountProvider(OPEN_LEDGER());
    expect(step()).toBe(words.linkWallet);
  });

  it("opens over the Hall's Wins, whatever page the address leads back to", async () => {
    await mountProvider(OPEN_LEDGER(), `${PROFILE_PATH}?next=%2Fseason#wins`);
    expect(step()).toBe(words.linkWallet);
  });

  it("stays away from the two pages it leads to: the wallet tab (#wallet or ?next=) and the Results", async () => {
    const now = Math.floor(Date.now() / 1000);
    const ledger: SeasonRewardLedgerRead = { postedAt: now - 3600, closed: false, paid: null, payment: null };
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

it("keeps what a player had written on the page when they sign in", async () => {
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <SeasonRewardProvider>
            <input />
          </SeasonRewardProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  mounted.push(() => act(async () => root.unmount()));
  container.querySelector("input")!.value = "half a word";
  await act(async () => useIdentitySessionStore.getState().applySession(SESSION));
  expect(container.querySelector("input")!.value).toBe("half a word");
});
