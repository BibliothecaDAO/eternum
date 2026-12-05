import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FragmentSpendCommand } from "@bibliothecadao/eternum";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const appChannel = vi.hoisted(() => ({ current: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  distributionChannel: () => appChannel.current,
  allowsWebCheckout: () => appChannel.current === "web",
}));
const { EVM_TOKENS, SOL_TOKENS } = vi.hoisted(() => ({
  EVM_TOKENS: [
    { key: "usdc", symbol: "USDC", decimals: 6 },
    { key: "eth", symbol: "ETH", decimals: 18 },
  ] as const,
  SOL_TOKENS: [
    { key: "usdc", symbol: "USDC", decimals: 6 },
    { key: "sol", symbol: "SOL", decimals: 9 },
  ] as const,
}));
const paymentMethods = vi.hoisted(() => ({
  read: {
    starknet: true,
    evm: null as { chainId: 1 | 11155111; tokens: typeof EVM_TOKENS; privyAppId: string } | null,
    solana: null as { cluster: "mainnet-beta" | "devnet"; tokens: typeof SOL_TOKENS; privyAppId: string } | null,
    stripe: null as { publishableKey: string } | null,
  },
}));

const l2 = vi.hoisted(() => ({ lords: "0x10e5" }));
vi.mock("@/runtime/l2-rpc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/l2-rpc")>()),
  get L2_LORDS() {
    return l2.lords;
  },
  l2Provider: () => ({ callContract: async () => [`0x${(10n ** 24n).toString(16)}`, "0x0"] }),
}));
vi.mock("@/hooks/context/starknet-provider", async () => ({
  StarknetProvider: (await import("@/ui/modules/identity/test-wallet.test-support")).StandInStarknetProvider,
}));
const sessionWallet = vi.hoisted(() => ({ address: "0x4a1" as string | null, starknet: "0x4a1" as string | null }));
vi.mock("@/hooks/context/identity-session", async (original) => ({
  ...(await original<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({
    status: "signed-in",
    session: { user: { realmsId: "realms-1", address: sessionWallet.address, starknetWallet: sessionWallet.starknet } },
  }),
}));
const defaultWallet = vi.hoisted(() => ({
  read: { wallet: null as null | undefined | { address: string }, failed: false, retry: () => {} },
}));
const directoryGames = vi.hoisted(() => ({
  games: [] as {
    chainId: string;
    game_id: number;
    name: string;
    season_number?: number;
    mode: string;
    status: string;
    clock_scale?: number;
    quest_bonus_percent?: number | null;
    clock: { start_main_at: number; end_at: number };
    player_state?: {
      ancient_seal: boolean;
      welcome_pack: boolean;
      structures: never[];
      fragments: number | null;
      fragment_spends?: FragmentSpendCommand[];
    };
  }[],
  isError: false,
  error: null as unknown,
  refetch: () => {},
}));
vi.mock("@/hooks/context/default-wallet", () => ({ useDefaultWallet: () => defaultWallet.read }));
const sounds = vi.hoisted(() => ({ play: vi.fn() }));
vi.mock("@/audio/sound-cues", async (original) => ({
  ...(await original<typeof import("@/audio/sound-cues")>()),
  playSound: sounds.play,
}));
const gameCommands = vi.hoisted(() => ({
  signer: { address: "0x5e1" },
  awaitBlock: vi.fn(),
  submitted: [] as { gameId: number; call: string; signer: unknown }[],
  answer: { status: "SUCCEEDED", block: 41 } as { status: "SUCCEEDED" | "REJECTED"; block: number | null } | Error,
  held: Promise.resolve() as Promise<void>,
  askReceipt:
    vi.fn<
      (
        rpc: unknown,
        world: string,
        hash: string,
      ) => Promise<{ hash: string; status: "SUCCEEDED" | "REJECTED"; block: number }>
    >(),
}));
vi.mock("../gameplay-signer", () => ({ gameplaySignerFor: async () => gameCommands.signer }));
vi.mock("@/init/bootstrap", () => ({
  attachGameClient: async (context: { gameId: number }) => {
    const call =
      (name: string) =>
      async ({ signer }: { signer: unknown }) => {
        gameCommands.submitted.push({ gameId: context.gameId, call: name, signer });
        return { transaction_hash: "0x5ea1" };
      };
    return {
      setup: {
        systemCalls: { buy_seal: call("buy_seal"), buy_gift_seal: call("buy_gift_seal") },
        network: { provider: { provider: {} } },
      },
      shard: { worldAddress: "0x1ab" },
      waitForAction: async (hash: string) => {
        await gameCommands.held;
        if (gameCommands.answer instanceof Error) throw gameCommands.answer;
        return { hash, ...gameCommands.answer, revertReason: "seal already held" };
      },
    };
  },
}));
vi.mock("@bibliothecadao/eternum/game-client", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/eternum/game-client")>()),
  waitForConfirmedActionReceipt: gameCommands.askReceipt,
}));
vi.mock("../herald", async (original) => ({
  ...(await original<typeof import("../herald")>()),
  useAwaitDirectoryBlock: () => gameCommands.awaitBlock,
  useDirectory: () => ({
    data: directoryGames.isError ? undefined : { games: directoryGames.games },
    isPending: false,
    isError: directoryGames.isError,
    error: directoryGames.error,
    refetch: directoryGames.refetch,
  }),
}));
const sessionSignedIn = vi.hoisted(() => ({ current: true }));
vi.mock("../profile/profile-pages", () => ({
  SignedInOnly: ({
    children,
    fallback,
  }: {
    children: (account: string, owner: string) => ReactNode;
    fallback: (card: ReactNode) => ReactNode;
  }) => (sessionSignedIn.current ? children("realms-1", "realms-1") : fallback(<div data-sign-in-card />)),
}));

import { splitLordsPayment } from "@realms-world/chain";
import { createIdentityClient, IdentityRequestError } from "@realms-world/identity";
import { ANCIENT_SEAL, aspects, formatCharge } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_PRICE_CENTS,
  TransactionNoAnswerError,
} from "@bibliothecadao/eternum/game-client";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { holdOnce } from "@/hooks/store/use-actions-in-flight";
import { paySealOnce } from "@/hooks/store/use-seal-payment";
import { SEAL_ART_URL, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { packContents, REPEATABLE_SHOP_PACKS, purchaseItems } from "@/ui/features/frontier/value/shop-items";
import { installWallet } from "@/ui/modules/identity/test-wallet.test-support";

import { setViewportWidth } from "../frame/test-viewport";
import { SEASON_SPENDS_FRAGMENTS } from "../season";
import { FragmentsPage } from "./fragments-page";
import { FRAGMENTS_PATH } from "./fragments-route";
import { DEFAULT_FRAGMENT_BUNDLE, useInGameShopCheckoutStore } from "./in-game-checkout-store";
import { InGameShopCheckoutHost } from "./shop-checkout-drawer";
import { shortAddress } from "@/ui/design-system/kit/address";
import {
  CANCEL,
  CHECKOUT_METHOD_WORDS,
  CLOSE,
  FRAGMENTS_PAGE_WORDS,
  SEAL_CODE_WORDS,
  SEASON_ERROR,
  SHOP_WORDS,
  TRY_AGAIN,
  VALUE_WORDS,
  WALLET_WORDS,
} from "@/ui/design-system/kit/words";

const WALLET = "0x4a1";
const DIRECT_CARDS = '[data-offer-buy]:not([data-offer-buy^="fragments:"])';
const WEI = 10n ** 18n;
const GAME = { chainId: "0x52", gameId: 7 };
const QUOTE_SPLIT = splitLordsPayment(2_750n * WEI);
const QUOTE = {
  id: "quote-1",
  lordsWei: String(2_750n * WEI),
  token: "0x10e5",
  treasury: "0x7a",
  treasuryWei: String(QUOTE_SPLIT.treasuryWei),
  veLords: "0x91b",
  veLordsWei: String(QUOTE_SPLIT.veLordsWei),
  expiresAt: Math.floor(Date.now() / 1000) + 600,
};
const unmounts: (() => Promise<void>)[] = [];

const rewardsShown = (root: Element | null) =>
  [...(root?.querySelectorAll(".shop-offers__reward, .reward-reveal__card") ?? [])].map(
    (reward) => `${reward.querySelector("b")?.textContent} ${reward.querySelector("small")?.textContent}`,
  );

const itemsOf = (purchase: Parameters<typeof purchaseItems>[0], questBonusPercent: number | null) =>
  purchaseItems(purchase, questBonusPercent).map(({ figure, label }) => `${figure} ${label}`);

const Where = () => {
  const { pathname, search, hash } = useLocation();
  return <output data-where>{`${pathname}${search}${hash}`}</output>;
};

const LIVE_GAME = {
  chainId: GAME.chainId,
  game_id: GAME.gameId,
  name: "frontier-1795248000",
  season_number: 1,
  mode: "frontier",
  status: "Live",
  clock_scale: 1,
  quest_bonus_percent: 50,
  clock: { start_main_at: 100, end_at: 9_999_999_999 },
};

const mount = async (entry: string = FRAGMENTS_PATH, spends: boolean | "default" = true) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route
              path="/shop"
              element={spends === "default" ? <FragmentsPage /> : <FragmentsPage spends={spends} />}
            />
            <Route path="*" element={<Where />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  unmounts.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
};

const payInConfirm = (kind: "fragments" | "dollars") =>
  document.querySelector<HTMLButtonElement>(`[role="dialog"] [data-shop-pay="${kind}"]`);

const mountOpenDrawer = async (
  buySelector: string = '[data-offer-buy="fragments:500"]',
  spends: boolean | "default" = true,
) => {
  if (directoryGames.games.length === 0) directoryGames.games = [LIVE_GAME];
  const container = await mount(FRAGMENTS_PATH, spends);
  const button = container.querySelector<HTMLButtonElement>(buySelector);
  if (button && !container.querySelector("[data-shop-checkout-drawer]")) {
    await act(async () => button.click());
    const dollars = payInConfirm("dollars");
    if (dollars) await act(async () => dollars.click());
  }
  return container;
};

const mountInGameCheckout = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  unmounts.push(async () => {
    useInGameShopCheckoutStore.getState().close();
    await act(async () => root.unmount());
    container.remove();
  });
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/g/0x52/7/map"]}>
          <Routes>
            <Route path="/g/:chain/:game/:scene" element={<InGameShopCheckoutHost />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  return container;
};

const openSealConfirm = (page: HTMLElement) =>
  act(async () => page.querySelector<HTMLButtonElement>('[data-shop-offer="seal"]')!.click());

const openSealCheckout = async (page: HTMLElement) => {
  await openSealConfirm(page);
  await act(async () => payInConfirm("dollars")!.click());
};

const chooseSealFor = (label: string) =>
  act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] [role="tab"]')]
      .find((tab) => tab.textContent === label)!
      .click(),
  );

const press = (container: HTMLElement, text: string) =>
  act(async () =>
    [...container.querySelectorAll("button")].find((button) => button.textContent?.includes(text))!.click(),
  );

const payInChosenToken = async (container: HTMLElement) => {
  await settled(() => expect(container.querySelector("[data-wallet-action]")).not.toBeNull());
  await act(async () => container.querySelector<HTMLButtonElement>("[data-wallet-action]")!.click());
};

const settled = async (check: () => void) => {
  await act(async () => {
    await import("../value/wallet-actions");
  });
  await vi.waitFor(async () => {
    await act(async () => {});
    check();
  });
};

const inFlight = (payment: { quoteId: string; hash: string | null; fragments: number; rail: string }) =>
  JSON.stringify({ owner: null, nonce: null, expiresAt: null, at: 1, ...payment });

beforeEach(() => {
  vi.spyOn(identityClient, "shopPaymentMethods").mockImplementation(async () => paymentMethods.read);
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
});

afterEach(async () => {
  sounds.play.mockClear();
  for (const unmount of unmounts.splice(0)) await unmount();
  appChannel.current = "web";
  paymentMethods.read = {
    starknet: true,
    evm: null,
    solana: null,
    stripe: null,
  };
  l2.lords = QUOTE.token;
  sessionSignedIn.current = true;
  sessionWallet.address = WALLET;
  sessionWallet.starknet = WALLET;
  defaultWallet.read = { wallet: null, failed: false, retry: () => {} };
  directoryGames.games = [];
  directoryGames.isError = false;
  directoryGames.error = null;
  directoryGames.refetch = () => {};
  gameCommands.awaitBlock.mockReset();
  gameCommands.submitted = [];
  gameCommands.answer = { status: "SUCCEEDED", block: 41 };
  gameCommands.held = Promise.resolve();
  gameCommands.askReceipt.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("offers the store's Fragment bundles in dollars without steering Seal buyers into the $10 bundle, and pays its quote as one LORDS transfer", async () => {
  const wallet = installWallet("argentX", { account: WALLET });
  const price = vi
    .spyOn(identityClient, "priceFragments")
    .mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  const pay = vi.spyOn(identityClient, "payFragments").mockResolvedValue({ state: "delivered", fragments: 500 });
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "delivered", fragments: 500 });
  const page = await mountOpenDrawer();
  const packs = [...page.querySelectorAll("[data-drawer-fragment-packs] button")];
  expect(packs.map((pack) => pack.textContent)).toEqual([
    "100 Fragments$1.00",
    "500 Fragments$5.00",
    "1,000 Fragments$10.00",
  ]);
  expect(packs.map((pack) => pack.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
  expect(page.querySelector('[data-fragment-bundle="1000"]')?.textContent).not.toContain(SHOP_WORDS.pass);
  expect(page.textContent).not.toContain("ETH");
  await press(page, "Pay $5.00");
  expect(price).toHaveBeenCalledWith(GAME, 500);
  expect(page.querySelector("[data-fragment-quote] .app-figure")?.textContent).toBe(FRAGMENTS_PAGE_WORDS.price(500));
  expect(page.textContent).not.toContain("Paid as");
  await payInChosenToken(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  expect(wallet.transactions()[0]).toEqual([
    {
      contract_address: QUOTE.token,
      entry_point: "transfer",
      calldata: [QUOTE.treasury, QUOTE.treasuryWei, "0"],
    },
    {
      contract_address: QUOTE.token,
      entry_point: "transfer",
      calldata: [QUOTE.veLords, QUOTE.veLordsWei, "0"],
    },
  ]);
  await settled(() => expect(document.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(pay).toHaveBeenCalledWith(QUOTE.id, "0xtx");
  const reveal = document.querySelector("[data-fragments-delivered]");
  expect(reveal?.textContent).toContain(SHOP_WORDS.fragmentsAdded);
  expect(reveal?.textContent).toContain("+500");
  await press(document.body, SHOP_WORDS.collect);
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
});

it("names the wallet whose balances it lists", async () => {
  installWallet("argentX", { account: WALLET, approves: false });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  const page = await mountOpenDrawer();
  await press(page, "Pay $5.00");
  await settled(() => expect(page.querySelector("[data-pay-tokens]")).not.toBeNull());
  expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.payFrom("0x4a1"));
  expect(page.querySelector("[data-pay-tokens] button")?.textContent).toContain("Holds 1,000,000");
  expect(page.textContent).not.toContain("You hold");
});

it("says a price that expired before the payment was read, and offers the packs again", async () => {
  installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  vi.spyOn(identityClient, "payFragments").mockRejectedValue(new IdentityRequestError(410, "quote_expired"));
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockRejectedValue(new IdentityRequestError(410, "quote_expired"));
  const page = await mountOpenDrawer();
  await press(page.querySelector("[data-shop-checkout-drawer]")!, "500 Fragments");
  await press(page, "Pay $5.00");
  await payInChosenToken(page);
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.refused.quote_expired));
  await press(page, "Get Fragments");
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
});

it("says when a day's Fragments are bought already, and pays nothing", async () => {
  const wallet = installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "priceFragments").mockRejectedValue(new IdentityRequestError(429, "daily_cap"));
  const page = await mountOpenDrawer();
  await press(page, "Pay $5.00");
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.dailyCap));
  expect(wallet.transactions()).toEqual([]);
});

it("follows a payment kept from before the page closed by its quote, asks again after a failed read, and reports nothing again", async () => {
  installWallet("argentX", { account: WALLET });
  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: "0xsent", fragments: 500, rail: "starknet" }),
  );
  const pay = vi.spyOn(identityClient, "payFragments");
  const status = vi
    .spyOn(identityClient, "fragmentQuoteStatus")
    .mockRejectedValueOnce(new IdentityRequestError(503, "unavailable"))
    .mockResolvedValue({ state: "delivered", fragments: 500 });
  const page = await mountOpenDrawer();
  await settled(() => expect(page.textContent).toContain("Try again"));
  expect(page.querySelector("[data-drawer-fragment-packs]")).toBeNull();
  await press(page, "Try again");
  await settled(() => expect(document.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(status.mock.calls).toEqual([[QUOTE.id], [QUOTE.id]]);
  expect(pay).not.toHaveBeenCalled();
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).toBeNull();
});

it("asks the wallet nothing until the player presses Pay in the token it chose", async () => {
  const wallet = installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  const page = await mountOpenDrawer();
  await press(page, "Pay $5.00");
  await settled(() =>
    expect(page.querySelector("[data-wallet-action]")?.textContent).toContain(FRAGMENTS_PAGE_WORDS.payIn(500, "LORDS")),
  );
  expect(wallet.transactions()).toEqual([]);
  await payInChosenToken(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
});

it("keeps a payment whose wallet answer was lost in flight, and offers no second Pay for it", async () => {
  const lost = Promise.reject(new Error("the answer was lost"));
  lost.catch(() => {});
  const wallet = installWallet("argentX", { account: WALLET, signs: lost });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "awaiting" });
  const page = await mountOpenDrawer();
  await press(page, "Pay $5.00");
  await payInChosenToken(page);
  await settled(() => expect(page.textContent).toContain(VALUE_WORDS.onItsWay));
  expect(page.querySelector("[data-wallet-action]")).toBeNull();
  expect(wallet.transactions()).toHaveLength(1);
  expect(JSON.parse(localStorage.getItem("realms.payment-in-flight:realms-1")!)).toMatchObject({
    quoteId: QUOTE.id,
    hash: null,
    nonce: "0x5",
  });
});

it("offers to read the account's wallet again when its read failed, rather than waiting on it", async () => {
  const retry = vi.fn();
  defaultWallet.read = { wallet: undefined, failed: true, retry };
  const page = await mountOpenDrawer();
  expect(page.textContent).toContain(WALLET_WORDS.walletUnread);
  await press(page, "Try again");
  expect(retry).toHaveBeenCalledOnce();
});

it("resolves the active Frontier season on /shop, offers only the 3 preset Fragment bundles (no custom input), and displays real Spend uses", async () => {
  setViewportWidth(1440);
  directoryGames.games = [
    {
      chainId: GAME.chainId,
      game_id: GAME.gameId,
      name: "frontier-1795248000",
      season_number: 3,
      mode: "frontier",
      status: "Live",
      clock_scale: 1,
      quest_bonus_percent: 50,
      clock: { start_main_at: 100, end_at: 9_999_999_999 },
    },
  ];
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({
    gifts: [
      {
        eventId: "e1",
        chainId: GAME.chainId,
        gameId: GAME.gameId,
        purchaseId: "1",
        redeemed: false,
        redeemedAt: null,
        code: "GIFT9999",
      },
    ],
  });
  const price = vi
    .spyOn(identityClient, "priceFragments")
    .mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  const page = await mount("/shop");
  await vi.waitFor(() => expect(page.querySelector('[data-gifted-code="GIFT9999"]')).not.toBeNull());
  expect(page.querySelector('[data-gifted-code="GIFT9999"]')?.textContent).toContain(SHOP_WORDS.giftCodeReady);
  const seal = page.querySelector('[data-shop-offer="seal"]');
  const welcome = page.querySelector('[data-shop-offer="Welcome"]');
  expect(seal?.textContent).toContain(SHOP_WORDS.pass);
  for (const perk of purchaseItems({ kind: "seal" }, 50)) expect(seal?.textContent).toContain(perk.line);
  for (const perk of purchaseItems({ kind: "pack", packId: "Welcome" }, 50))
    expect(welcome?.textContent).toContain(perk.line);
  expect(seal?.textContent).toContain(SHOP_WORDS.oncePerSeason);
  expect(welcome?.textContent).toContain(SHOP_WORDS.oncePerSeason);
  expect(page.querySelector("[data-shop-spend]")?.textContent).not.toContain("Founder");
  expect(welcome?.querySelector("img")?.getAttribute("src")).toBe(shopPackArt("Welcome"));
  expect(seal?.querySelector("img")?.getAttribute("src")).toBe(SEAL_ART_URL);
  expect(page.querySelector('[data-shop-pack="FillRelics10"] img')?.getAttribute("src")).toBe(
    shopPackArt("FillRelics10"),
  );
  expect(page.querySelector('[data-offer-buy="seal"]')).not.toBeNull();
  expect(page.querySelector('[data-offer-buy="pack:Welcome"]')).not.toBeNull();
  for (const packId of REPEATABLE_SHOP_PACKS) {
    expect(page.querySelector(`[data-offer-buy="pack:${packId}"]`)).not.toBeNull();
  }
  const catalog = page.querySelector("[data-app-shop-packs]");
  for (const packId of REPEATABLE_SHOP_PACKS) {
    expect(catalog?.querySelector(`[data-shop-pack="${packId}"]`)?.textContent).toContain(SHOP_WORDS.packs[packId]);
  }
  expect(catalog?.textContent).not.toContain(SHOP_WORDS.packs.Welcome);
  for (const { kind, count } of packContents("Expedition")) {
    expect(catalog?.querySelector('[data-shop-pack="Expedition"]')?.innerHTML).toContain(
      SHOP_WORDS.itemCount(kind, count),
    );
  }
  expect(page.querySelector("[data-fragment-custom]")).toBeNull();
  expect(
    [...page.querySelectorAll("[data-fragment-bundle]")].map((node) => node.getAttribute("data-fragment-bundle")),
  ).toEqual(["100", "500", "1000"]);
  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="fragments:500"]')!.click());
  expect(page.querySelector("[data-shop-checkout-drawer]")).not.toBeNull();
  await press(page, "Pay $5.00");
  expect(price).toHaveBeenCalledWith(GAME, 500);
});

it("shows a retryable failure on /shop when the season directory fails instead of claiming no season is live", async () => {
  setViewportWidth(1440);
  const refetch = vi.fn();
  directoryGames.isError = true;
  directoryGames.error = new Error("502");
  directoryGames.refetch = refetch;
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const page = await mount("/shop");
  expect(page.textContent).toContain(SEASON_ERROR);
  expect(page.textContent).not.toContain("No live Frontier season right now");
  await press(page, "Try again");
  expect(refetch).toHaveBeenCalledOnce();
});

it.each([1440, 390])(
  "closes Fragment purchases and spends cleanly at %ipx when spends are off, while keeping Ancient Seal code redemption working",
  async (width) => {
    setViewportWidth(width);
    vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
    const redeem = vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({ held: true });
    const page = await mount("/shop", false);
    expect(page.querySelector("[data-shop-page]")).not.toBeNull();
    expect(page.querySelector("[data-shop-closed]")).not.toBeNull();
    expect(page.textContent).toContain("Fragments shop closed");
    expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.closedLine);
    expect(page.querySelector("[data-fragment-packs]")).toBeNull();
    expect(page.querySelector("[data-fragment-custom]")).toBeNull();
    expect(page.querySelector("[data-shop-spend]")).toBeNull();
    expect(page.querySelector('[role="tablist"]')).toBeNull();
    expect(page.textContent).not.toContain("Pay $");
    expect(page.textContent).not.toContain("Refill stamina");
    expect(page.textContent).not.toContain("Reroll Oath");
    await vi.waitFor(() => expect(page.querySelector('[data-seal-code="open"]')).not.toBeNull());
    const input = page.querySelector<HTMLInputElement>('[data-seal-code="open"] input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "SEAL2345");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      page.querySelector<HTMLFormElement>('[data-seal-code="open"] form')!.requestSubmit();
    });
    expect(redeem).toHaveBeenCalledWith("SEAL2345");
    await vi.waitFor(() => expect(page.querySelector('[data-seal-code="held"]')).not.toBeNull());
    expect(document.querySelector(`[aria-label="${SHOP_WORDS.sealYours}"]`)).toBeNull();
    expect(sounds.play).not.toHaveBeenCalledWith("shop.reward");
    expect(page.textContent).toContain("Your Ancient Seal is held");
  },
);

it("defaults FragmentsPage open on dev even before Stripe keys are configured and exposes testnet rails", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 11155111, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
    solana: { cluster: "devnet", tokens: SOL_TOKENS, privyAppId: "privy-test-app" },
    stripe: null,
  };
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const page = await mountOpenDrawer('[data-offer-buy="fragments:500"]', "default");
  expect(SEASON_SPENDS_FRAGMENTS).toBe(true);
  expect(page.querySelector("[data-shop-closed]")).toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
  await vi.waitFor(() => expect(page.querySelector("[data-payment-rails]")).not.toBeNull());
  expect([...page.querySelectorAll("[data-rail]")].map((node) => node.getAttribute("data-rail"))).toEqual([
    "evm",
    "solana",
    "starknet",
  ]);
});

it("lets a player without a wallet browse packs and apply a Seal code, and proves a Starknet wallet inside the checkout at Pay", async () => {
  setViewportWidth(1440);
  sessionWallet.address = null;
  sessionWallet.starknet = null;
  defaultWallet.read = { wallet: null, failed: false, retry: () => {} };
  directoryGames.games = [
    {
      chainId: GAME.chainId,
      game_id: GAME.gameId,
      name: "frontier-1795248000",
      season_number: 1,
      mode: "frontier",
      status: "Live",
      clock_scale: 1,
      quest_bonus_percent: 50,
      clock: { start_main_at: 100, end_at: 9_999_999_999 },
    },
  ];
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const redeem = vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({ held: true, granted: "seal" });
  const price = vi.spyOn(identityClient, "priceFragments");
  const page = await mount("/shop");

  expect(page.querySelector('[data-shop-offer="seal"]')).not.toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();

  await vi.waitFor(() => expect(page.querySelector('[data-seal-code="open"]')).not.toBeNull());
  const input = page.querySelector<HTMLInputElement>('[data-seal-code="open"] input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "SEAL2345");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    page.querySelector<HTMLFormElement>('[data-seal-code="open"] form')!.requestSubmit();
  });
  expect(redeem).toHaveBeenCalledWith("SEAL2345");
  await vi.waitFor(() => expect(page.querySelector('[data-seal-code="held"]')).not.toBeNull());
  expect(page.textContent).toContain(SEAL_CODE_WORDS.held);
  expect(sounds.play).toHaveBeenCalledWith("shop.reward");
  const reveal = document.querySelector(`[role="dialog"][aria-label="${SHOP_WORDS.sealYours}"]`);
  expect(reveal?.textContent).toContain(SHOP_WORDS.aspectSkins);
  await press(document.body, SHOP_WORDS.collect);
  expect(document.querySelector(`[aria-label="${SHOP_WORDS.sealYours}"]`)).toBeNull();
  expect(price).not.toHaveBeenCalled();

  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="fragments:1000"]')!.click());
  installWallet("braavos", { account: "0x5b2" });
  await press(page, FRAGMENTS_PAGE_WORDS.pay(1_000));
  expect(price).not.toHaveBeenCalled();
  expect(page.querySelector("[data-starknet-wallet-proof]")).not.toBeNull();
  expect(page.querySelector("[data-payment-rails]")).toBeNull();
  const link = vi.spyOn(identityClient, "linkWallet").mockResolvedValue({ address: "0x5b2" });
  const refresh = vi.spyOn(useIdentitySessionStore.getState(), "refresh").mockResolvedValue();
  price.mockResolvedValue({ fragments: 1_000, cents: 1_000, quote: QUOTE });
  const braavosRow = () =>
    [...page.querySelectorAll<HTMLButtonElement>("[data-starknet-wallet-proof] button")].find((button) =>
      button.textContent?.includes(WALLET_WORDS.braavos),
    );
  await settled(() => expect(braavosRow()).toBeDefined());
  await act(async () => braavosRow()!.click());
  await vi.waitFor(() => expect(link).toHaveBeenCalledOnce());
  expect(BigInt(link.mock.calls[0]![0].address)).toBe(0x5b2n);
  expect(link.mock.calls[0]![0]).not.toHaveProperty("code");
  expect(refresh).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(price).toHaveBeenCalledWith(GAME, 1_000));
  await vi.waitFor(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.payFrom(shortAddress("0x5b2"))));
});

it("offers the Realms wallet first and prices from it with the passkey when the account has one", async () => {
  setViewportWidth(1440);
  sessionWallet.address = null;
  sessionWallet.starknet = "0x5b2";
  defaultWallet.read = { wallet: { address: "0xd3f" }, failed: false, retry: () => {} };
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 11155111, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
    solana: null,
    stripe: null,
  };
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const price = vi
    .spyOn(identityClient, "priceFragments")
    .mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  const page = await mountOpenDrawer('[data-offer-buy="fragments:500"]', "default");
  await vi.waitFor(() => expect(page.querySelector("[data-payment-rails]")).not.toBeNull());
  const methods = [...page.querySelectorAll("[data-rail]")];
  expect(methods.map((node) => node.getAttribute("data-rail"))).toEqual(["realms", "evm", "starknet"]);
  expect(methods.map((node) => node.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
  expect(methods[0]!.textContent).toBe(`${CHECKOUT_METHOD_WORDS.realms.name}${CHECKOUT_METHOD_WORDS.realms.detail}`);
  expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.payFrom(shortAddress("0xd3f")));

  await act(async () => page.querySelector<HTMLButtonElement>('[data-rail="starknet"]')!.click());
  expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.payFrom(shortAddress("0x5b2")));
  await act(async () => page.querySelector<HTMLButtonElement>('[data-rail="realms"]')!.click());
  const passkeyFee = vi
    .spyOn(identityClient, "buildDefaultWalletCall")
    .mockRejectedValue(new IdentityRequestError(503, "paymaster_unavailable"));
  await press(page, FRAGMENTS_PAGE_WORDS.pay(500));
  expect(price).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(passkeyFee).toHaveBeenCalled());
  expect(page.querySelector("[data-payment-rails]")).toBeNull();
  expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.payFrom(shortAddress("0xd3f")));
  expect(page.textContent).not.toContain(FRAGMENTS_PAGE_WORDS.payFrom(shortAddress("0x5b2")));
});

it("renders the Option B single-column gallery on phone and opens Checkout in a bottom sheet drawer", async () => {
  setViewportWidth(390);
  directoryGames.games = [
    {
      chainId: GAME.chainId,
      game_id: GAME.gameId,
      name: "frontier-1795248000",
      season_number: 1,
      mode: "frontier",
      status: "Live",
      clock_scale: 1,
      quest_bonus_percent: 50,
      clock: { start_main_at: 100, end_at: 9_999_999_999 },
    },
  ];
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const page = await mount("/shop");

  expect(page.querySelector("[data-shop-spend]")).not.toBeNull();
  expect(page.querySelector('[data-shop-offer="Welcome"]')).not.toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  await openSealCheckout(page);
  expect(page.querySelector(".shop-drawer--sheet")).not.toBeNull();
  expect(page.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();

  await act(async () =>
    page.querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${CLOSE}"]`)!.click(),
  );
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
});

it("tells a Seal holder on the Welcome Pack that the Seal gives its quest rewards bonus already, and nobody else", async () => {
  setViewportWidth(1440);
  const seasonGame = (ancient_seal: boolean) => ({
    chainId: GAME.chainId,
    game_id: GAME.gameId,
    name: "frontier-1795248000",
    season_number: 1,
    mode: "frontier",
    status: "Live",
    clock_scale: 1,
    quest_bonus_percent: 50,
    clock: { start_main_at: 100, end_at: 9_999_999_999 },
    player_state: { ancient_seal, welcome_pack: false, structures: [] as never[], fragments: null },
  });
  for (const held of [true, false]) {
    directoryGames.games = [seasonGame(held)];
    const page = await mount("/shop");
    const welcome = page.querySelector('[data-shop-offer="Welcome"]');
    expect(welcome).not.toBeNull();
    expect(welcome!.textContent!.includes(SHOP_WORDS.bonusHeld(ANCIENT_SEAL))).toBe(held);
  }
});

const SEAL_FRAGMENTS = nativeFragmentConstants.SEAL_FRAGMENTS;

const gameBeforeItsStart = (
  sealHeld: boolean,
  fragments: number,
  fragment_spends: FragmentSpendCommand[] = ["BuySeal", "BuyGiftSeal"],
) => ({
  ...LIVE_GAME,
  status: "Registration",
  clock: { start_main_at: 9_000_000_000, end_at: 9_999_999_999 },
  player_state: { ancient_seal: sealHeld, welcome_pack: false, structures: [], fragments, fragment_spends },
});

it.each([["BuySeal"], ["BuyGiftSeal"]] as const)(
  "offers a Seal for Fragments in the app's Shop only as the game sells it, when it sells %s alone",
  async (sold) => {
    directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS, [sold])];
    const page = await mount("/shop");
    await openSealConfirm(page);
    for (const [label, command] of [
      [SHOP_WORDS.forMe, "BuySeal"],
      [SHOP_WORDS.asGift, "BuyGiftSeal"],
    ] as const) {
      await chooseSealFor(label);
      expect(payInConfirm("fragments") !== null, label).toBe(command === sold);
      expect(payInConfirm("dollars")).not.toBeNull();
    }
  },
);

it("leads the app's Seal confirm with its dollar price and offers its Fragments price beside it, for me and as a gift", async () => {
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
  const page = await mount("/shop");
  await openSealConfirm(page);
  for (const sealFor of [SHOP_WORDS.forMe, SHOP_WORDS.asGift]) {
    await chooseSealFor(sealFor);
    expect(payInConfirm("dollars")?.dataset.kind).toBe("primary");
    expect(payInConfirm("fragments")?.dataset.kind).toBe("secondary");
  }
});

it("lists every game supply the game's catalog sells beside the code field, under one heading, with its name and Fragment price", async () => {
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
  const page = await mount("/shop");
  await vi.waitFor(() => expect(page.querySelector(".shop-code-row [data-seal-code]")).not.toBeNull());
  const supplies = page.querySelector(".shop-code-row [data-shop-supplies]");
  expect(supplies?.querySelector("[data-shop-supplies-heading]")?.textContent).toBe(SHOP_WORDS.gameSupplies);
  expect(
    [...(supplies?.querySelectorAll("[data-shop-supply]") ?? [])].map((supply) =>
      supply.getAttribute("data-shop-supply"),
    ),
  ).toEqual([...SHOP_ITEM_KINDS]);
  for (const kind of SHOP_ITEM_KINDS) {
    const supply = supplies?.querySelector(`[data-shop-supply="${kind}"]`);
    expect(supply?.textContent).toContain(SHOP_WORDS.items[kind].name);
    expect(supply?.querySelector(`[aria-label="${SHOP_WORDS.fragments(SHOP_ITEM_PRICE[kind])}"]`)?.textContent).toBe(
      formatCharge(SHOP_ITEM_PRICE[kind]),
    );
  }
});

it("sells the Ancient Seal for Fragments from the app Shop in a game before its start, as the game's own command, after showing its price", async () => {
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
  const page = await mount("/shop");
  const card = page.querySelector<HTMLButtonElement>('[data-offer-buy="seal"]');
  expect(card?.disabled).toBe(false);
  expect([...card!.querySelectorAll("[data-offer-price] > span")].map((price) => price.textContent)).toEqual([
    formatCharge(SEAL_FRAGMENTS),
    FRAGMENTS_PAGE_WORDS.price(SEAL_PRICE_CENTS),
  ]);
  await openSealConfirm(page);
  expect(gameCommands.submitted).toEqual([]);
  expect(payInConfirm("fragments")?.textContent).toBe(SHOP_WORDS.payFragments(SEAL_FRAGMENTS));
  expect(payInConfirm("fragments")?.disabled).toBe(false);
  expect(payInConfirm("dollars")?.textContent).toBe(FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS));
  await act(async () => payInConfirm("fragments")!.click());
  await settled(() => expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41));
  expect(gameCommands.submitted).toEqual([{ gameId: GAME.gameId, call: "buy_seal", signer: gameCommands.signer }]);
  await settled(() => expect(payInConfirm("fragments")).toBeNull());
  expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).not.toContain(SHOP_WORDS.passFailed);
});

it("offers the Seal for Fragments only to a player holding its price, and says when the game refused it", async () => {
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS - 1)];
  const short = await mount("/shop");
  await openSealConfirm(short);
  expect(payInConfirm("fragments")?.disabled).toBe(true);
  expect(payInConfirm("dollars")?.disabled).toBe(false);
  await chooseSealFor(SHOP_WORDS.asGift);
  expect(payInConfirm("fragments")?.disabled).toBe(true);
  await unmounts.pop()!();

  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
  gameCommands.answer = { status: "REJECTED", block: 41 };
  const page = await mount("/shop");
  await openSealConfirm(page);
  await act(async () => payInConfirm("fragments")!.click());
  await settled(() =>
    expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(SHOP_WORDS.passFailed),
  );
  expect(gameCommands.awaitBlock).not.toHaveBeenCalled();
  expect(payInConfirm("fragments")).toBeNull();
  expect(page.querySelector<HTMLButtonElement>('[data-offer-buy="seal"]')?.disabled).toBe(false);
});

const payForAGiftWithoutAnAnswer = async (page: HTMLElement) => {
  gameCommands.answer = new TransactionNoAnswerError("0x5ea1");
  let give = (_status: "SUCCEEDED" | "REJECTED") => {};
  gameCommands.askReceipt.mockImplementation(
    (_rpc, _world, hash) => new Promise((resolve) => (give = (status) => resolve({ hash, status, block: 41 }))),
  );
  await openSealConfirm(page);
  await chooseSealFor(SHOP_WORDS.asGift);
  await act(async () => payInConfirm("fragments")!.click());
  await settled(() => expect(gameCommands.askReceipt.mock.calls.map((call) => call[2])).toEqual(["0x5ea1"]));
  return (status: "SUCCEEDED" | "REJECTED") => act(async () => give(status));
};

const expectSealPaymentsHeld = async () => {
  for (const sealFor of [SHOP_WORDS.forMe, SHOP_WORDS.asGift]) {
    await chooseSealFor(sealFor);
    for (const kind of ["fragments", "dollars"] as const) {
      expect(payInConfirm(kind)?.disabled).toBe(true);
      await act(async () => payInConfirm(kind)!.click());
    }
    expect(payInConfirm("fragments")?.textContent).toBe(SHOP_WORDS.gifting);
  }
  expect(gameCommands.submitted.map(({ call }) => call)).toEqual(["buy_gift_seal"]);
  expect(document.querySelector("[data-shop-checkout-drawer]")).toBeNull();
};

it("holds an unanswered Seal payment through closing and reopening its confirm until the game confirms it", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  const codes = vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  const page = await mount("/shop");
  await settled(() => expect(codes).toHaveBeenCalled());
  const listed = codes.mock.calls.length;
  const give = await payForAGiftWithoutAnAnswer(page);
  await expectSealPaymentsHeld();
  await press(document.body, CANCEL);
  await openSealConfirm(page);
  await expectSealPaymentsHeld();
  expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).not.toContain(SHOP_WORDS.giftFailed);
  await give("SUCCEEDED");
  await settled(() => expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41));
  await settled(() => expect(codes.mock.calls.length).toBeGreaterThan(listed));
  expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).not.toContain(SHOP_WORDS.giftFailed);
  await openSealConfirm(page);
  expect(payInConfirm("fragments")?.disabled).toBe(false);
});

it("says an unanswered Seal payment failed only once the game refuses it, and then takes another", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  const page = await mount("/shop");
  const give = await payForAGiftWithoutAnAnswer(page);
  const card = page.querySelector('[data-shop-offer="seal"]');
  expect(card?.textContent).not.toContain(SHOP_WORDS.giftFailed);
  await give("REJECTED");
  await settled(() => expect(card?.textContent).toContain(SHOP_WORDS.giftFailed));
  expect(gameCommands.awaitBlock).not.toHaveBeenCalled();
  await openSealConfirm(page);
  expect(payInConfirm("fragments")?.disabled).toBe(false);
});

it("keeps an unanswered Seal payment held after the player leaves the Shop and comes back", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  const give = await payForAGiftWithoutAnAnswer(await mount("/shop"));
  await unmounts.pop()!();
  const back = await mount("/shop");
  await openSealConfirm(back);
  await expectSealPaymentsHeld();
  await give("SUCCEEDED");
  await settled(() => expect(payInConfirm("fragments")?.disabled).toBe(false));
});

it("says a Seal payment was refused to a player who left the Shop before the game answered", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  const give = await payForAGiftWithoutAnAnswer(await mount("/shop"));
  await unmounts.pop()!();
  const back = await mount("/shop");
  await give("REJECTED");
  await settled(() =>
    expect(back.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(SHOP_WORDS.giftFailed),
  );
  await unmounts.pop()!();
  const later = await mount("/shop");
  expect(later.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(SHOP_WORDS.giftFailed);
});

it("holds the app's Seal payments, dollars too, while a Seal payment sent in the game waits for its answer", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  let answer = () => {};
  const inGame = holdOnce("seal", GAME.gameId, "buy_seal", () => new Promise<void>((resolve) => (answer = resolve)));
  const page = await mount("/shop");
  await openSealConfirm(page);
  for (const kind of ["fragments", "dollars"] as const) expect(payInConfirm(kind)?.disabled).toBe(true);
  expect(payInConfirm("fragments")?.textContent).toBe(SHOP_WORDS.getting);
  await act(async () => {
    answer();
    await inGame;
  });
  for (const kind of ["fragments", "dollars"] as const) expect(payInConfirm(kind)?.disabled).toBe(false);
  expect(gameCommands.submitted).toEqual([]);
});

it("shows a Seal payment's refusal from the game on the app's Seal card, until a Seal payment goes through", async () => {
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
  await paySealOnce(GAME.gameId, "buy_seal", () => Promise.reject(new Error("refused"))).catch(() => {});
  const page = await mount("/shop");
  const card = () => page.querySelector('[data-shop-offer="seal"]')?.textContent;
  expect(card()).toContain(SHOP_WORDS.passFailed);
  await act(() => paySealOnce(GAME.gameId, "buy_seal", async () => "0x3"));
  expect(card()).not.toContain(SHOP_WORDS.passFailed);
});

it("sends one Seal payment for a double press", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  const page = await mount("/shop");
  await openSealConfirm(page);
  await act(async () => {
    const pay = payInConfirm("fragments")!;
    pay.click();
    pay.click();
  });
  await settled(() => expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41));
  expect(gameCommands.submitted.map(({ call }) => call)).toEqual(["buy_seal"]);
});

it("holds every Seal payment in Fragments while one is being sent, and leaves open the gift the player turned to", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  let settle = () => {};
  gameCommands.held = new Promise<void>((resolve) => {
    settle = resolve;
  });
  const page = await mount("/shop");
  await openSealConfirm(page);
  await act(async () => payInConfirm("fragments")!.click());
  await settled(() => expect(gameCommands.submitted).toHaveLength(1));
  expect(payInConfirm("fragments")?.disabled).toBe(true);
  expect(payInConfirm("fragments")?.textContent).toBe(SHOP_WORDS.getting);
  await chooseSealFor(SHOP_WORDS.asGift);
  expect(payInConfirm("fragments")?.disabled).toBe(true);
  await act(async () => payInConfirm("fragments")!.click());
  await act(async () => settle());
  await settled(() => expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41));
  expect(gameCommands.submitted.map(({ call }) => call)).toEqual(["buy_seal"]);
  expect(document.querySelector(`[role="dialog"][aria-label="${SHOP_WORDS.giftPass}"]`)).not.toBeNull();
  expect(payInConfirm("fragments")?.disabled).toBe(false);
});

it.each([
  ["before the player holds one", false],
  ["once the player holds one", true],
])("gifts an Ancient Seal for Fragments from the app Shop %s, and lists the new code", async (_when, held) => {
  directoryGames.games = [gameBeforeItsStart(held, SEAL_FRAGMENTS)];
  const codes = vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  const page = await mount("/shop");
  await settled(() => expect(codes).toHaveBeenCalled());
  const listed = codes.mock.calls.length;
  expect(page.querySelector('[data-shop-offer="seal"]')?.getAttribute("data-offer-buy")).toBe(
    held ? "gift:seal" : "seal",
  );
  await openSealConfirm(page);
  if (held) expect(document.querySelector('[role="dialog"] [role="tab"]')).toBeNull();
  else await chooseSealFor(SHOP_WORDS.asGift);
  expect(document.querySelector(`[role="dialog"][aria-label="${SHOP_WORDS.giftPass}"]`)?.textContent).toContain(
    SHOP_WORDS.giftNote,
  );
  await act(async () => payInConfirm("fragments")!.click());
  await settled(() => expect(codes.mock.calls.length).toBeGreaterThan(listed));
  expect(gameCommands.submitted).toEqual([{ gameId: GAME.gameId, call: "buy_gift_seal", signer: gameCommands.signer }]);
  expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41);
});

it("shows the Seal's +50% for the season and a skin for every Aspect in the app whatever the player holds", async () => {
  setViewportWidth(1440);
  for (const [ancient_seal, welcome_pack] of [
    [false, false],
    [false, true],
    [true, false],
  ]) {
    directoryGames.games = [
      {
        chainId: GAME.chainId,
        game_id: GAME.gameId,
        name: "frontier-1795248000",
        season_number: 1,
        mode: "frontier",
        status: "Live",
        clock_scale: 1,
        quest_bonus_percent: 50,
        clock: { start_main_at: 100, end_at: 9_999_999_999 },
        player_state: { ancient_seal, welcome_pack, structures: [] as never[], fragments: null },
      },
    ];
    const page = await mount("/shop");
    const seal = page.querySelector('[data-shop-offer="seal"]')?.textContent;
    expect(seal).toContain(SHOP_WORDS.benefit("+50%", SHOP_WORDS.questBonus(null)));
    expect(seal).toContain(SHOP_WORDS.skinsIncluded(aspects.length));
  }
});

it("marks the Welcome Pack and the Ancient Seal owned from the player's directory state, and offers each as a gift", async () => {
  setViewportWidth(1440);
  directoryGames.games = [
    {
      chainId: GAME.chainId,
      game_id: GAME.gameId,
      name: "frontier-1795248000",
      season_number: 1,
      mode: "frontier",
      status: "Live",
      clock_scale: 1,
      quest_bonus_percent: 50,
      clock: { start_main_at: 100, end_at: 9_999_999_999 },
      player_state: { ancient_seal: true, welcome_pack: true, structures: [], fragments: null },
    },
  ];
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: true });
  paymentMethods.read = { starknet: true, evm: null, solana: null, stripe: { publishableKey: "pk_test_1" } };
  const giftCode = (eventId: string, kind: "seal" | "welcome-pack", code: string) => ({
    eventId,
    chainId: GAME.chainId,
    gameId: GAME.gameId,
    purchaseId: eventId,
    kind,
    redeemed: false,
    redeemedAt: null,
    code,
  });
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({
    gifts: [
      giftCode("bought:old", "seal", "OLDA2345"),
      giftCode("bought:pack", "welcome-pack", "PACK2345"),
      giftCode("bought:new", "seal", "NEWB2345"),
    ],
  });
  const wallet = installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 0,
    cents: SEAL_PRICE_CENTS,
    target: { kind: "seal", gift: true },
    quote: QUOTE,
  });
  vi.spyOn(identityClient, "payFragments").mockResolvedValue({
    state: "delivered",
    target: { kind: "seal", gift: true },
    giftEventId: "bought:new",
  });
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({
    state: "delivered",
    target: { kind: "seal", gift: true },
    giftEventId: "bought:new",
  });
  const page = await mount("/shop");
  await vi.waitFor(() => expect(page.querySelector('[data-gifted-code="PACK2345"]')).not.toBeNull());
  expect(page.querySelector('[data-gifted-code="PACK2345"]')?.textContent).toContain(SHOP_WORDS.packs.Welcome);
  expect(page.querySelector('[data-gifted-code="OLDA2345"]')?.textContent).toContain(
    FRAGMENTS_PAGE_WORDS.sealCardTitle,
  );
  for (const offer of ["seal", "Welcome"]) {
    const card = page.querySelector(`[data-shop-offer="${offer}"]`);
    expect(card?.hasAttribute("data-owned")).toBe(true);
    expect(card?.textContent).toContain(SHOP_WORDS.owned);
    expect(card?.textContent).not.toContain(SHOP_WORDS.oncePerSeason);
    expect(card?.textContent).toContain(SHOP_WORDS.giftNote);
    expect(card?.getAttribute("data-offer-buy")).toBe(offer === "seal" ? "gift:seal" : "gift:pack:Welcome");
  }
  const giftPrice = page.querySelector('[data-offer-buy="gift:seal"] [data-offer-price]');
  expect([...(giftPrice?.children ?? [])].map((part) => part.textContent)).toEqual([
    SHOP_WORDS.giftShort,
    FRAGMENTS_PAGE_WORDS.price(SEAL_PRICE_CENTS),
  ]);
  for (const packId of REPEATABLE_SHOP_PACKS) {
    expect(page.querySelector(`[data-offer-buy="pack:${packId}"]`)).not.toBeNull();
  }

  await openSealCheckout(page);
  const drawer = page.querySelector("[data-shop-checkout-drawer]");
  expect(drawer?.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();
  expect(drawer?.textContent).toContain(SHOP_WORDS.giftOf(FRAGMENTS_PAGE_WORDS.sealCardTitle));
  expect(drawer?.textContent).toContain(SHOP_WORDS.giftNote);
  expect(drawer?.querySelector('[data-rail="stripe"]')).toBeNull();

  await press(page, FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS));
  await payInChosenToken(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  await settled(() => expect(document.querySelector('[data-gift-code="NEWB2345"]')).not.toBeNull());
  expect(document.body.textContent).toContain(SHOP_WORDS.giftReady);
});

it("shows the Ancient Seal and hides all web checkout rails inside Google Play and App Store shells", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 1, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
    solana: { cluster: "mainnet-beta", tokens: SOL_TOKENS, privyAppId: "privy-test-app" },
    stripe: { publishableKey: "pk_test_1" },
  };
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });

  appChannel.current = "web";
  const webPage = await mountOpenDrawer();
  await vi.waitFor(() => expect(webPage.querySelector("[data-payment-rails]")).not.toBeNull());
  expect(webPage.querySelector('[data-shop-offer="seal"]')).not.toBeNull();
  expect([...webPage.querySelectorAll("[data-rail]")].map((node) => node.getAttribute("data-rail"))).toEqual([
    "stripe",
    "evm",
    "solana",
    "starknet",
  ]);
  expect(webPage.querySelector("[data-store-shell]")).toBeNull();

  for (const channel of ["play", "app-store"] as const) {
    appChannel.current = channel;
    const shellPage = await mount();
    expect(shellPage.querySelector("[data-store-shell]")).not.toBeNull();
    expect(shellPage.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(SHOP_WORDS.pass);
    expect(shellPage.textContent).toContain(FRAGMENTS_PAGE_WORDS.webCheckoutOnly);
    expect(shellPage.querySelector("[data-fragment-packs]")).toBeNull();
    expect(shellPage.querySelector("[data-payment-rails]")).toBeNull();
    expect(shellPage.querySelector("[data-stripe-checkout]")).toBeNull();
    expect(shellPage.querySelector("[data-evm-checkout]")).toBeNull();
    expect(shellPage.querySelector("[data-solana-checkout]")).toBeNull();
    expect(shellPage.querySelector("[data-offer-buy]")).toBeNull();
  }
});

it("reads the quest bonus of the shop's own game on the card, at checkout and on delivery, even when another season leads", async () => {
  setViewportWidth(1440);
  installWallet("argentX", { account: WALLET });
  directoryGames.games = [LIVE_GAME, { ...LIVE_GAME, game_id: 99, quest_bonus_percent: 25 }];
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 0,
    cents: SHOP_PACK_PRICE_CENTS.Welcome,
    target: { kind: "pack", packId: "Welcome" },
    quote: QUOTE,
  });
  vi.spyOn(identityClient, "payFragments").mockResolvedValue({
    state: "delivered",
    target: { kind: "pack", packId: "Welcome" },
  });
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({
    state: "delivered",
    target: { kind: "pack", packId: "Welcome" },
  });
  const page = await mount(`/shop?chain=${GAME.chainId}&game=99`);
  const welcome = { kind: "pack", packId: "Welcome" } as const;
  const card = page.querySelector('[data-shop-offer="Welcome"]');
  for (const { line } of purchaseItems(welcome, 25)) expect(card?.textContent).toContain(line);
  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="pack:Welcome"]')!.click());
  expect(rewardsShown(page.querySelector('[data-direct-checkout="pack:Welcome"]'))).toEqual(itemsOf(welcome, 25));
  await press(page, FRAGMENTS_PAGE_WORDS.pay(SHOP_PACK_PRICE_CENTS.Welcome));
  await payInChosenToken(page);
  await settled(() => expect(document.querySelector('[data-fragments-delivered="pack"]')).not.toBeNull());
  expect(rewardsShown(document.querySelector('[data-fragments-delivered="pack"]'))).toEqual(itemsOf(welcome, 25));
});

it("runs direct checkout for Packs and Seal and handles 409 conflicts", async () => {
  setViewportWidth(1440);
  const wallet = installWallet("argentX", { account: WALLET });
  const price = vi
    .spyOn(identityClient, "priceFragments")
    .mockRejectedValueOnce(new IdentityRequestError(409, "seal_already_held"))
    .mockResolvedValueOnce({
      fragments: 0,
      cents: SHOP_PACK_PRICE_CENTS.FillRelics10,
      target: { kind: "pack", packId: "FillRelics10" },
      quote: QUOTE,
    });
  vi.spyOn(identityClient, "payFragments").mockResolvedValue({
    state: "delivered",
    target: { kind: "pack", packId: "FillRelics10" },
  });
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({
    state: "delivered",
    target: { kind: "pack", packId: "FillRelics10" },
  });

  const page = await mountOpenDrawer('[data-offer-buy="seal"]');
  expect(rewardsShown(page.querySelector('[data-direct-checkout="seal"]'))).toEqual(
    expect.arrayContaining(itemsOf({ kind: "seal" }, null)),
  );
  await press(page, FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS));
  expect(price).toHaveBeenCalledWith(GAME, { kind: "seal" });
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.refused.seal_already_held));

  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="pack:FillRelics10"]')!.click());
  expect(rewardsShown(page.querySelector('[data-direct-checkout="pack:FillRelics10"]'))).toEqual(
    itemsOf({ kind: "pack", packId: "FillRelics10" }, null),
  );
  await press(page, FRAGMENTS_PAGE_WORDS.pay(SHOP_PACK_PRICE_CENTS.FillRelics10));
  expect(price).toHaveBeenCalledWith(GAME, { kind: "pack", packId: "FillRelics10" });
  await payInChosenToken(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  await settled(() => expect(document.querySelector('[data-fragments-delivered="pack"]')).not.toBeNull());
  expect(document.body.textContent).toContain(SHOP_WORDS.opened(SHOP_WORDS.packs.FillRelics10));
  expect(rewardsShown(document.querySelector('[data-fragments-delivered="pack"]'))).toEqual(
    itemsOf({ kind: "pack", packId: "FillRelics10" }, null),
  );
});

it("emits both 95% treasury and 5% veLords transfers when a Starknet quote carries a veLords split", async () => {
  const splitQuote = {
    ...QUOTE,
    lordsWei: String(2_000n * WEI),
    treasuryWei: String(1_900n * WEI),
    veLords: "0x5e10",
    veLordsWei: String(100n * WEI),
  };
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 500,
    cents: 500,
    quote: splitQuote,
  });
  vi.spyOn(identityClient, "payFragments").mockResolvedValue({ state: "delivered", fragments: 500 });
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "delivered", fragments: 500 });

  const wallet = installWallet("argentX", { account: WALLET });
  const page = await mountOpenDrawer();
  await press(page, FRAGMENTS_PAGE_WORDS.pay(500));
  await payInChosenToken(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  expect(wallet.transactions()[0]).toEqual([
    {
      contract_address: splitQuote.token,
      entry_point: "transfer",
      calldata: [splitQuote.treasury, String(1_900n * WEI), "0"],
    },
    {
      contract_address: splitQuote.token,
      entry_point: "transfer",
      calldata: [splitQuote.veLords, String(100n * WEI), "0"],
    },
  ]);
});

it("shows how many blocks an Ethereum payment has waited while it confirms", async () => {
  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: `0x${"ab".repeat(32)}`, fragments: 500, rail: "evm" }),
  );
  vi.spyOn(identityClient, "externalQuoteStatus").mockResolvedValue({
    state: "delivering",
    progress: { confirmations: 2, needed: 3 },
  });
  const page = await mount();
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.confirmingBlocks(2, 3)));
});

it("keeps a sent payment in localStorage on 410 quote_expired until retry delivers or the player clears it", async () => {
  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: "sol-sig-1", fragments: 500, rail: "solana" }),
  );
  const status = vi
    .spyOn(identityClient, "externalQuoteStatus")
    .mockRejectedValueOnce(new IdentityRequestError(410, "quote_expired"))
    .mockResolvedValueOnce({ state: "delivered", fragments: 500 });

  const page = await mountOpenDrawer();
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.refused.quote_expired));
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).not.toBeNull();

  await press(page, TRY_AGAIN);
  await settled(() => expect(document.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(status).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).toBeNull();
});

it("lets a player leave DirectCheckout back to buying Fragments and resets directTarget after a completed direct purchase", async () => {
  setViewportWidth(1440);
  const wallet = installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 0,
    cents: SHOP_PACK_PRICE_CENTS.Welcome,
    target: { kind: "pack", packId: "Welcome" },
    quote: QUOTE,
  });
  vi.spyOn(identityClient, "payFragments").mockResolvedValue({
    state: "delivered",
    target: { kind: "pack", packId: "Welcome" },
  });
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({
    state: "delivered",
    target: { kind: "pack", packId: "Welcome" },
  });

  const page = await mountOpenDrawer('[data-offer-buy="pack:Welcome"]');
  expect(page.querySelector('[data-direct-checkout="pack:Welcome"]')).not.toBeNull();
  expect(page.querySelector("[data-drawer-fragment-packs]")).toBeNull();

  await press(page, FRAGMENTS_PAGE_WORDS.buyFragmentsInstead);
  expect(page.querySelector('[data-direct-checkout="pack:Welcome"]')).toBeNull();
  expect(page.querySelector("[data-drawer-fragment-packs]")).not.toBeNull();

  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="pack:Welcome"]')!.click());
  expect(page.querySelector('[data-direct-checkout="pack:Welcome"]')).not.toBeNull();
  await press(page, FRAGMENTS_PAGE_WORDS.pay(SHOP_PACK_PRICE_CENTS.Welcome));
  await payInChosenToken(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  await settled(() => expect(document.querySelector('[data-fragments-delivered="pack"]')).not.toBeNull());

  await press(document.body, SHOP_WORDS.collect);
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
});

it("renders Desktop Option B Editorial Gallery and opens/closes the Checkout Drawer on Buy, Escape, and close button", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 11155111, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
    solana: { cluster: "devnet", tokens: SOL_TOKENS, privyAppId: "privy-test-app" },
    stripe: { publishableKey: "pk_test_1" },
  };
  directoryGames.games = [
    {
      chainId: GAME.chainId,
      game_id: GAME.gameId,
      name: "frontier-1795248000",
      season_number: 1,
      mode: "frontier",
      status: "Live",
      clock_scale: 1,
      quest_bonus_percent: 50,
      clock: { start_main_at: 100, end_at: 9_999_999_999 },
    },
  ];
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const page = await mount("/shop");

  expect(page.querySelector('[data-shop-layout="option-b"]')).not.toBeNull();
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
  await vi.waitFor(() => expect(page.querySelector('[data-seal-code="open"]')).not.toBeNull());

  const sealButton = page.querySelector<HTMLButtonElement>('[data-offer-buy="seal"]')!;
  expect(sealButton.disabled).toBe(false);
  expect(sealButton.querySelector("[data-offer-price]")?.textContent).toBe(
    FRAGMENTS_PAGE_WORDS.price(SEAL_PRICE_CENTS),
  );

  await openSealCheckout(page);
  const drawer = page.querySelector("[data-shop-checkout-drawer]")!;
  expect(drawer).not.toBeNull();
  expect(drawer.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();
  await vi.waitFor(() => expect(drawer.querySelectorAll("[data-rail]")).toHaveLength(4));
  expect(drawer.textContent).toContain(FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS));

  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="pack:Expedition"]')!.click());
  expect(page.querySelector('[data-direct-checkout="pack:Expedition"]')).not.toBeNull();
  await act(async () =>
    page.querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${CLOSE}"]`)!.click(),
  );
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
});

it("keeps every Buy button rendered (disabled) with inline off-season notice and never routes payments into testnet rehearsals", async () => {
  setViewportWidth(1440);
  sessionWallet.address = null;
  sessionWallet.starknet = null;
  defaultWallet.read = { wallet: null, failed: false, retry: () => {} };
  directoryGames.games = [
    {
      chainId: GAME.chainId,
      game_id: GAME.gameId,
      name: "testnet-1795248000",
      mode: "frontier",
      status: "Live",
      clock_scale: 1,
      quest_bonus_percent: 50,
      clock: { start_main_at: 100, end_at: 9_999_999_999 },
    },
  ];
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const page = await mount("/shop");

  expect(page.querySelector("[data-shop-offseason]")?.textContent).toContain(FRAGMENTS_PAGE_WORDS.noLiveSeason);
  await vi.waitFor(() => expect(page.querySelector('[data-seal-code="open"]')).not.toBeNull());
  expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(
    FRAGMENTS_PAGE_WORDS.price(SEAL_PRICE_CENTS),
  );
  const directButtons = [...page.querySelectorAll<HTMLButtonElement>(DIRECT_CARDS)];
  const bundleButtons = [...page.querySelectorAll<HTMLButtonElement>('[data-offer-buy^="fragments:"]')];
  expect(directButtons).toHaveLength(2 + REPEATABLE_SHOP_PACKS.length);
  expect(bundleButtons).toHaveLength(3);
  expect([...directButtons, ...bundleButtons].every((button) => button.disabled)).toBe(true);

  setViewportWidth(390);
  const phonePage = await mount("/shop");
  expect(phonePage.querySelector("[data-shop-offseason]")?.textContent).toContain(FRAGMENTS_PAGE_WORDS.noLiveSeason);
  expect(phonePage.querySelectorAll(DIRECT_CARDS)).toHaveLength(2 + REPEATABLE_SHOP_PACKS.length);
});

it("closes the drawer from its header on every step, and once the wallet is asked shows the payment pending, never a second Pay", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 11155111, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
    solana: null,
    stripe: null,
  };
  directoryGames.games = [
    {
      chainId: GAME.chainId,
      game_id: GAME.gameId,
      name: "frontier-1795248000",
      season_number: 1,
      mode: "frontier",
      status: "Live",
      clock_scale: 1,
      quest_bonus_percent: 50,
      clock: { start_main_at: 100, end_at: 9_999_999_999 },
    },
  ];
  const page = await mount("/shop");
  await openSealCheckout(page);
  await vi.waitFor(() => expect(page.querySelector('[data-rail="evm"]')).not.toBeNull());
  await act(async () => page.querySelector<HTMLButtonElement>('[data-rail="evm"]')!.click());
  await press(page, FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS));
  await act(async () =>
    page.querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${CLOSE}"]`)!.click(),
  );
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
  await unmounts.pop()!();

  paymentMethods.read = { starknet: true, evm: null, solana: null, stripe: null };
  installWallet("argentX", { account: WALLET, signs: false });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 0,
    cents: SEAL_PRICE_CENTS,
    target: { kind: "seal" },
    quote: QUOTE,
  });
  const signing = await mount("/shop");
  await openSealCheckout(signing);
  await press(signing, FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS));
  await settled(() => expect(signing.querySelector(`[data-fragment-quote="${QUOTE.id}"]`)).not.toBeNull());
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "awaiting" });
  await payInChosenToken(signing);
  await settled(() => expect(signing.textContent).toContain(VALUE_WORDS.onItsWay));
  expect(signing.querySelector("[data-wallet-action]")).toBeNull();
  expect(signing.querySelector(`[data-shop-checkout-drawer] button[aria-label="${CLOSE}"]`)).not.toBeNull();
  await act(async () => signing.querySelector<HTMLElement>("[data-shop-drawer-scrim]")!.click());
  expect(signing.querySelector("[data-shop-checkout-drawer]")).toBeNull();
});

it("reports and keeps a payment the wallet sends after the in-game checkout closed, and shows its delivery when the checkout opens again", async () => {
  setViewportWidth(1440);
  paymentMethods.read = { starknet: true, evm: null, solana: null, stripe: null };
  let sign = () => {};
  installWallet("argentX", { account: WALLET, signs: new Promise<void>((resolve) => (sign = resolve)) });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 0,
    cents: SEAL_PRICE_CENTS,
    target: { kind: "seal" },
    quote: QUOTE,
  });
  const report = vi.spyOn(identityClient, "payFragments").mockResolvedValue({ state: "delivering" });
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "delivering" });
  const container = await mountInGameCheckout();
  await act(async () =>
    useInGameShopCheckoutStore.getState().open(GAME, { kind: "direct", target: { kind: "seal" } }, null),
  );
  await press(container, FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS));
  await settled(() => expect(container.querySelector(`[data-fragment-quote="${QUOTE.id}"]`)).not.toBeNull());
  await payInChosenToken(container);
  await act(async () =>
    container.querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${CLOSE}"]`)!.click(),
  );
  expect(container.querySelector("[data-shop-checkout-drawer]")).toBeNull();
  expect(JSON.parse(localStorage.getItem("realms.payment-in-flight:realms-1") ?? "null")).toMatchObject({
    quoteId: QUOTE.id,
    hash: null,
    rail: "starknet",
  });

  await act(async () => sign());
  await vi.waitFor(() =>
    expect(JSON.parse(localStorage.getItem("realms.payment-in-flight:realms-1") ?? "null")).toMatchObject({
      quoteId: QUOTE.id,
      hash: "0xtx",
      fragments: 0,
      target: { kind: "seal" },
      rail: "starknet",
    }),
  );
  await vi.waitFor(() => expect(report.mock.calls).toEqual([[QUOTE.id, "0xtx"]]));
  await act(async () => useInGameShopCheckoutStore.getState().open(GAME, null, null));
  await settled(() => expect(container.textContent).toContain(FRAGMENTS_PAGE_WORDS.deliveringItem));
});

it("lets Starknet checkout cancel back to the offer and lets a failing Delivery drawer dismiss without losing the pending payment", async () => {
  setViewportWidth(1440);
  directoryGames.games = [
    {
      chainId: GAME.chainId,
      game_id: GAME.gameId,
      name: "frontier-1795248000",
      season_number: 1,
      mode: "frontier",
      status: "Live",
      clock_scale: 1,
      quest_bonus_percent: 50,
      clock: { start_main_at: 100, end_at: 9_999_999_999 },
    },
  ];
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 500,
    cents: 500,
    quote: QUOTE,
  });
  installWallet("argentX", { account: WALLET, approves: false });
  const page = await mount("/shop");
  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="fragments:500"]')!.click());
  await press(page, FRAGMENTS_PAGE_WORDS.pay(500));
  await settled(() => expect(page.querySelector(`[data-fragment-quote="${QUOTE.id}"]`)).not.toBeNull());
  await press(page, FRAGMENTS_PAGE_WORDS.cancelCheckout);
  expect(page.querySelector("[data-drawer-fragment-packs]")).not.toBeNull();
  vi.mocked(identityClient.priceFragments).mockResolvedValueOnce({
    fragments: 0,
    cents: SEAL_PRICE_CENTS,
    target: { kind: "seal" },
    quote: QUOTE,
  });
  await openSealCheckout(page);
  await press(page, FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS));
  await settled(() => expect(page.querySelector(`[data-fragment-quote="${QUOTE.id}"]`)).not.toBeNull());
  expect(page.textContent).not.toContain(FRAGMENTS_PAGE_WORDS.cancelCheckout);
  await press(page, FRAGMENTS_PAGE_WORDS.goBack);
  expect(page.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();
  await unmounts.pop()!();

  const liveWallet = installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "payFragments").mockRejectedValue(new IdentityRequestError(503, "unavailable"));
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockRejectedValue(new IdentityRequestError(503, "unavailable"));
  const sameVisit = await mount("/shop");
  await act(async () => sameVisit.querySelector<HTMLButtonElement>('[data-offer-buy="fragments:500"]')!.click());
  await press(sameVisit, FRAGMENTS_PAGE_WORDS.pay(500));
  await payInChosenToken(sameVisit);
  await settled(() => expect(liveWallet.transactions()).toHaveLength(1));
  await settled(() => expect(sameVisit.textContent).toContain(TRY_AGAIN));
  await act(async () =>
    sameVisit.querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${CLOSE}"]`)!.click(),
  );
  expect(sameVisit.querySelector("[data-shop-checkout-drawer]")).toBeNull();
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).not.toBeNull();
  await openSealCheckout(sameVisit);
  expect(sameVisit.querySelector("[data-shop-checkout-drawer]")).not.toBeNull();
  expect(sameVisit.querySelector('[data-direct-checkout="seal"]')).toBeNull();
  await unmounts.pop()!();

  localStorage.clear();
  vi.spyOn(identityClient, "payFragments").mockResolvedValue({ state: "delivered", fragments: 500 });
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "delivered", fragments: 500 });
  const settledVisit = await mount("/shop");
  await act(async () => settledVisit.querySelector<HTMLButtonElement>('[data-offer-buy="fragments:500"]')!.click());
  await press(settledVisit, FRAGMENTS_PAGE_WORDS.pay(500));
  await payInChosenToken(settledVisit);
  await settled(() => expect(document.querySelector("[data-fragments-delivered]")).not.toBeNull());
  await act(async () =>
    settledVisit.querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${CLOSE}"]`)!.click(),
  );
  expect(settledVisit.querySelector("[data-shop-checkout-drawer]")).toBeNull();
  await openSealCheckout(settledVisit);
  expect(settledVisit.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();
});

it("surfaces 409 relay refusals cleanly on fragment bundle checkout, delivery polling, and gift seal codes without Try again", async () => {
  setViewportWidth(1440);
  installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  vi.spyOn(identityClient, "priceFragments")
    .mockRejectedValueOnce(new IdentityRequestError(409, "game_ended"))
    .mockRejectedValueOnce(new IdentityRequestError(409, "game_not_found"))
    .mockRejectedValueOnce(new IdentityRequestError(409, "already_credited"));

  const page = await mountOpenDrawer();
  for (const code of ["game_ended", "game_not_found", "already_credited"] as const) {
    await press(page, FRAGMENTS_PAGE_WORDS.pay(500));
    await settled(() => expect(page.textContent).toContain(SHOP_WORDS.refused[code]));
    expect(page.textContent).not.toContain(code);
    expect(page.textContent).not.toContain(TRY_AGAIN);
  }

  vi.spyOn(identityClient, "redeemSealCode").mockRejectedValueOnce(new IdentityRequestError(409, "seal_already_held"));
  await vi.waitFor(() => expect(page.querySelector('[data-seal-code="open"]')).not.toBeNull());
  const codeInput = page.querySelector<HTMLInputElement>('[data-seal-code="open"] input')!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(codeInput, "ABCD1234");
    codeInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    page.querySelector<HTMLFormElement>('[data-seal-code="open"] form')!.requestSubmit();
  });
  await settled(() => expect(page.textContent).toContain(SHOP_WORDS.refused.seal_already_held));
  expect(page.textContent).not.toContain("seal_already_held");
  expect(page.textContent).not.toContain(TRY_AGAIN);
  await unmounts.pop()!();

  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: "0xdeadbeef", fragments: 500, rail: "starknet" }),
  );
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockRejectedValueOnce(new IdentityRequestError(409, "game_ended"));
  const deliveryPage = await mountOpenDrawer();
  await settled(() => expect(deliveryPage.textContent).toContain(SHOP_WORDS.refused.game_ended));
  expect(deliveryPage.textContent).not.toContain("game_ended");
  expect(deliveryPage.textContent).not.toContain(TRY_AGAIN);
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).toBeNull();
});

it.each([
  { rail: "starknet", hash: "0xdeadbeef", read: "fragmentQuoteStatus" },
  { rail: "evm", hash: `0x${"ab".repeat(32)}`, read: "externalQuoteStatus" },
] as const)("reads a $rail payment closed for a refund as a refund, though its amount is null", async (sent) => {
  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: sent.hash, fragments: 500, rail: sent.rail }),
  );
  const closed = createIdentityClient({
    apiUrl: "https://realms.test/api",
    fetch: async () =>
      Response.json({ error: "refund_due", refund: { token: QUOTE.token, wei: null } }, { status: 409 }),
  });
  const answered = vi.spyOn(identityClient, sent.read).mockImplementation(closed[sent.read]);
  const page = await mountOpenDrawer();
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.refused.refund_due));
  expect(answered).toHaveBeenCalledWith(QUOTE.id);
  expect([...page.querySelectorAll("div")].map(({ textContent }) => textContent)).toContain(
    `${FRAGMENTS_PAGE_WORDS.refused.refund_due}${FRAGMENTS_PAGE_WORDS.title}`,
  );
  expect(FRAGMENTS_PAGE_WORDS.refused.refund_due).toContain("refunded");
  expect(page.textContent).not.toContain("refund_due");
  expect(page.textContent).not.toContain(TRY_AGAIN);
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).toBeNull();
});

it("renders the shared CheckoutDrawer in-game via InGameShopCheckoutHost, shares the SignedInOnly payment key, closes on Escape/button, and obeys allowsWebCheckout", async () => {
  setViewportWidth(1440);
  const container = await mountInGameCheckout();
  expect(container.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  sessionSignedIn.current = false;
  await act(async () => {
    useInGameShopCheckoutStore
      .getState()
      .open(GAME, { kind: "direct", target: { kind: "pack", packId: "Welcome" } }, null);
  });
  expect(container.querySelector("[data-sign-in-card]")).not.toBeNull();
  expect(container.querySelector('[data-direct-checkout="pack:Welcome"]')).toBeNull();

  sessionSignedIn.current = true;
  await act(async () => {
    useInGameShopCheckoutStore
      .getState()
      .open(GAME, { kind: "direct", target: { kind: "pack", packId: "Welcome" } }, 30);
  });
  expect(container.querySelector('[data-shop-drawer-scrim][data-surface="shell"]')).not.toBeNull();
  expect(rewardsShown(container.querySelector('[data-direct-checkout="pack:Welcome"]'))).toEqual(
    itemsOf({ kind: "pack", packId: "Welcome" }, 30),
  );

  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
  expect(container.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  await act(async () => {
    useInGameShopCheckoutStore.getState().open(GAME, { kind: "fragments", fragments: DEFAULT_FRAGMENT_BUNDLE }, null);
  });
  expect(container.querySelector("[data-fragment-checkout]")).not.toBeNull();
  await act(async () => {
    container.querySelector<HTMLButtonElement>(`button[aria-label="${CLOSE}"]`)!.click();
  });
  expect(container.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: "0xshared", fragments: 500, rail: "starknet" }),
  );
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValueOnce({ state: "delivered", fragments: 500 });
  await act(async () => {
    useInGameShopCheckoutStore.getState().open(GAME, { kind: "fragments", fragments: DEFAULT_FRAGMENT_BUNDLE }, null);
  });
  await settled(() => expect(document.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).toBeNull();
  await press(document.body, SHOP_WORDS.collect);
  expect(container.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  appChannel.current = "app-store";
  await act(async () => {
    useInGameShopCheckoutStore.getState().open(GAME, { kind: "direct", target: { kind: "seal" } }, null);
  });
  expect(container.querySelector("[data-shop-checkout-drawer]")).toBeNull();
});

it.each([
  ["the app's Shop", async () => mountOpenDrawer()],
  ["the app's Shop, on the Ancient Seal", async () => mountOpenDrawer('[data-offer-buy="seal"]')],
  [
    "the in-game Shop",
    async () => {
      const container = await mountInGameCheckout();
      await act(async () =>
        useInGameShopCheckoutStore
          .getState()
          .open(GAME, { kind: "fragments", fragments: DEFAULT_FRAGMENT_BUNDLE }, null),
      );
      return container;
    },
  ],
  [
    "the in-game Shop, on the Ancient Seal",
    async () => {
      const container = await mountInGameCheckout();
      await act(async () =>
        useInGameShopCheckoutStore.getState().open(GAME, { kind: "direct", target: { kind: "seal" } }, null),
      );
      return container;
    },
  ],
])("names card payment at checkout only while the server offers it, opened from %s", async (_shop, openCheckout) => {
  setViewportWidth(1440);
  const cardWords = [
    FRAGMENTS_PAGE_WORDS.rails.stripe,
    ...Object.entries(FRAGMENTS_PAGE_WORDS).flatMap(([key, word]) =>
      key.startsWith("stripe") && typeof word === "string" ? [word] : [],
    ),
  ];
  const cardWordsShown = async (stripe: typeof paymentMethods.read.stripe) => {
    paymentMethods.read = {
      starknet: true,
      evm: { chainId: 11155111, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
      solana: null,
      stripe,
    };
    const container = await openCheckout();
    await vi.waitFor(() => expect(container.querySelector('[data-rail="evm"]')).not.toBeNull());
    expect(container.querySelector("[data-shop-checkout-drawer]")).not.toBeNull();
    const shown = document.body.textContent ?? "";
    await unmounts.pop()!();
    return cardWords.filter((word) => shown.includes(word));
  };

  expect(await cardWordsShown({ publishableKey: "pk_test_1" })).toEqual([FRAGMENTS_PAGE_WORDS.rails.stripe]);
  expect(await cardWordsShown(null)).toEqual([]);
});

it("honors explicit /shop?chain&game&next query parameters for pay-proof runs and returns to next after delivery", async () => {
  setViewportWidth(1440);
  const price = vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 100,
    cents: 100,
    quote: QUOTE,
  });
  const page = await mount("/shop?chain=0x52&game=99&next=%2Fg%2F0x52%2F99%2Fmap");
  await act(async () => {
    page.querySelector<HTMLButtonElement>('[data-offer-buy="fragments:100"]')!.click();
  });
  await press(page, FRAGMENTS_PAGE_WORDS.pay(100));
  expect(price).toHaveBeenCalledWith({ chainId: "0x52", gameId: 99 }, 100);
  await unmounts.pop()!();

  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: "0xnext", fragments: 100, rail: "starknet" }),
  );
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValueOnce({ state: "delivered", fragments: 100 });
  const deliveryPage = await mount("/shop?chain=0x52&game=99&next=%2Fg%2F0x52%2F99%2Fmap");
  await settled(() => expect(document.querySelector("[data-fragments-delivered]")).not.toBeNull());
  await press(document.body, SHOP_WORDS.collect);
  expect(deliveryPage.querySelector("[data-where]")?.textContent).toBe("/g/0x52/99/map");
});
