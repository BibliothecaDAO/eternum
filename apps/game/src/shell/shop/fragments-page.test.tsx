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
const { EVM_TOKENS } = vi.hoisted(() => ({
  EVM_TOKENS: [{ key: "lords", symbol: "LORDS", decimals: 18 }] as const,
}));
const paymentMethods = vi.hoisted(() => ({
  read: {
    starknet: true,
    evm: null as { chainId: 1 | 11155111; tokens: typeof EVM_TOKENS; privyAppId: string } | null,
    stripe: null as { publishableKey: string } | null,
    layerswap: null as { families: readonly ("evm" | "solana")[]; privyAppId: string } | null,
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
const sessionWallet = vi.hoisted(() => ({ address: "0x4a1" as string | null }));
vi.mock("@/hooks/context/identity-session", async (original) => ({
  ...(await original<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({
    status: "signed-in",
    session: { user: { realmsId: "realms-1", address: sessionWallet.address } },
  }),
}));
const defaultWallet = vi.hoisted(() => ({
  read: { wallet: null as DefaultWallet | null | undefined, failed: false, retry: () => {} },
}));
const currentSeason = vi.hoisted(() => ({ game: 7 as number | null }));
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
  waitForSettledActionReceipt: gameCommands.askReceipt,
}));
vi.mock("../herald", async (original) => ({
  ...(await original<typeof import("../herald")>()),
  useAwaitDirectoryBlock: () => gameCommands.awaitBlock,
  useCurrentSeason: () => currentSeason.game,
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
import { createIdentityClient, IdentityRequestError, type DefaultWallet } from "@realms-world/identity";
import { sharedWords, aspects, formatCharge } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  REPEATABLE_SHOP_PACKS,
  shopItemKindsFor,
  shopPacksOffered,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_PRICE_CENTS,
  TransactionNoAnswerError,
} from "@bibliothecadao/eternum/game-client";
import { identityClient } from "@/hooks/context/identity-session";
import { holdOnce } from "@/hooks/store/use-actions-in-flight";
import { paySealOnce } from "@/hooks/store/use-seal-payment";
import { SEAL_ART_URL, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { packContents, purchaseItems } from "@/ui/features/frontier/value/shop-items";
import { installWallet } from "@/ui/modules/identity/test-wallet.test-support";

import { setViewportWidth } from "../frame/test-viewport";
import { linkWalletHref } from "../profile/settings-route";
import { SEASON_SPENDS_FRAGMENTS } from "../season";
import { FragmentsPage } from "./fragments-page";
import { FRAGMENTS_PATH } from "./fragments-route";
import { DEFAULT_FRAGMENT_BUNDLE, useInGameShopCheckoutStore } from "./in-game-checkout-store";
import { InGameShopCheckoutHost } from "./shop-checkout-drawer";
import { words } from "@/ui/design-system/kit/words";

const WALLET = "0x4a1";
const REALMS_WALLET: DefaultWallet = {
  address: "0xd3f",
  credentialId: "credential-1",
  publicKeyX: "0x7",
  origin: "https://realms.test",
  rpId: "realms.test",
};
const DIRECT_CARDS = '[data-offer-buy]:not([data-offer-buy^="fragments:"])';
const WEI = 10n ** 18n;
const GAME = { chainId: "0x52", gameId: 7 };
const QUOTE_SPLIT = splitLordsPayment({ treasury: "0x7a", veLords: "0x91b" }, 2_750n * WEI);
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
    stripe: null,
    layerswap: null,
  };
  l2.lords = QUOTE.token;
  sessionSignedIn.current = true;
  sessionWallet.address = WALLET;
  defaultWallet.read = { wallet: null, failed: false, retry: () => {} };
  currentSeason.game = 7;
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
  expect(page.querySelector('[data-fragment-bundle="1000"]')?.textContent).not.toContain(words.shop.pass);
  expect(page.textContent).not.toContain("ETH");
  await press(page, "Pay $5.00");
  expect(price).toHaveBeenCalledWith(GAME, 500);
  await settled(() =>
    expect(page.querySelector("[data-fragment-quote] .app-figure")?.textContent).toBe(words.fragmentsPage.price(500)),
  );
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
  expect(reveal?.textContent).toContain(words.shop.fragmentsAdded);
  expect(reveal?.textContent).toContain("+500");
  await press(document.body, words.shop.collect);
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
});

it("pays from the Realms wallet first, offers the linked wallet beside it, and never lists one wallet twice", async () => {
  installWallet("argentX", { account: WALLET, approves: false });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  defaultWallet.read = { wallet: REALMS_WALLET, failed: false, retry: () => {} };
  const page = await mountOpenDrawer();
  const payers = (root: Element) =>
    [...root.querySelectorAll("[data-payer]")].map((row) => [
      row.getAttribute("data-payer"),
      row.getAttribute("aria-pressed"),
    ]);
  expect(payers(page)).toEqual([
    ["realms", "true"],
    ["payout", "false"],
  ]);

  await act(async () => page.querySelector<HTMLButtonElement>('[data-payer="payout"]')!.click());
  expect(payers(page)).toEqual([
    ["realms", "false"],
    ["payout", "true"],
  ]);
  await press(page, "Pay $5.00");
  await settled(() => expect(page.querySelector("[data-pay-tokens]")).not.toBeNull());
  expect(page.textContent).toContain(words.fragmentsPage.payFrom(WALLET));
  await unmounts.pop()!();

  sessionWallet.address = REALMS_WALLET.address;
  expect(payers(await mountOpenDrawer())).toEqual([["realms", "true"]]);
});

it("names the wallet whose balances it lists", async () => {
  installWallet("argentX", { account: WALLET, approves: false });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  const page = await mountOpenDrawer();
  await press(page, "Pay $5.00");
  await settled(() =>
    expect(page.querySelector("[data-pay-tokens] button")?.textContent).toContain(words.fragmentsPage.holds(1_000_000)),
  );
  expect(page.textContent).toContain(words.fragmentsPage.payFrom("0x4a1"));
  expect(page.textContent).not.toContain("You hold");
});

it("shows what the wallet holds from the press, before the price answers, and opens the token once it does", async () => {
  installWallet("argentX", { account: WALLET, approves: false });
  let answer = (_price: Awaited<ReturnType<typeof identityClient.priceFragments>>) => {};
  vi.spyOn(identityClient, "priceFragments").mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const page = await mountOpenDrawer();
  await press(page, words.fragmentsPage.pay(500));
  const token = () => page.querySelector<HTMLButtonElement>("[data-pay-tokens] button")!;
  await settled(() => expect(token().textContent).toContain(words.fragmentsPage.holds(1_000_000)));
  expect(token().disabled).toBe(true);
  expect(page.textContent).toContain(words.fragmentsPage.pricing);
  await act(async () => answer({ fragments: 500, cents: 500, quote: QUOTE }));
  await settled(() => expect(token().disabled).toBe(false));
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
  await settled(() => expect(page.textContent).toContain(words.fragmentsPage.refused.quote_expired));
  await press(page, "Get Fragments");
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
});

it("says when a day's Fragments are bought already, and pays nothing", async () => {
  const wallet = installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "priceFragments").mockRejectedValue(new IdentityRequestError(429, "daily_cap"));
  const page = await mountOpenDrawer();
  await press(page, "Pay $5.00");
  await settled(() => expect(page.textContent).toContain(words.fragmentsPage.dailyCap));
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
    expect(page.querySelector("[data-wallet-action]")?.textContent).toContain(words.fragmentsPage.payIn(500, "LORDS")),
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
  await settled(() => expect(page.textContent).toContain(words.value.onItsWay));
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
  expect(page.textContent).toContain(words.wallet.walletUnread);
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
  expect(page.querySelector('[data-gifted-code="GIFT9999"]')?.textContent).toContain(words.shop.giftCodeReady);
  const seal = page.querySelector('[data-shop-offer="seal"]');
  const welcome = page.querySelector('[data-shop-offer="Welcome"]');
  expect(seal?.textContent).toContain(words.shop.pass);
  for (const perk of purchaseItems({ kind: "seal" }, 50)) expect(seal?.textContent).toContain(perk.line);
  for (const perk of purchaseItems({ kind: "pack", packId: "Welcome" }, 50))
    expect(welcome?.textContent).toContain(perk.line);
  expect(seal?.textContent).toContain(words.shop.oncePerSeason);
  expect(welcome?.textContent).toContain(words.shop.oncePerSeason);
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
    expect(catalog?.querySelector(`[data-shop-pack="${packId}"]`)?.textContent).toContain(words.shop.packs[packId]);
  }
  expect(catalog?.textContent).not.toContain(words.shop.packs.Welcome);
  for (const { kind, count } of packContents("Expedition")) {
    expect(catalog?.querySelector('[data-shop-pack="Expedition"]')?.innerHTML).toContain(
      words.shop.itemCount(kind, count),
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

it("offers no pack of season items on /shop while no Blitz season is open", async () => {
  currentSeason.game = null;
  directoryGames.games = [LIVE_GAME];
  const page = await mount(FRAGMENTS_PATH);
  const offered = [...page.querySelectorAll("[data-app-shop-packs] [data-shop-pack]")].map((node) =>
    node.getAttribute("data-shop-pack"),
  );
  expect(offered).toEqual([...shopPacksOffered(null)]);
  expect(offered).not.toContain("SwordsShields5");
  expect(page.querySelector('[data-offer-buy="pack:SwordsShields5"]')).toBeNull();
  const supplies = [...page.querySelectorAll("[data-shop-supply]")].map((node) =>
    node.getAttribute("data-shop-supply"),
  );
  expect(supplies).toEqual([...shopItemKindsFor(null, GAME.gameId)]);
  expect(supplies).not.toContain("Sword");
  expect(supplies).not.toContain("Shield");
});

it("shows a retryable failure on /shop when the season directory fails instead of claiming no season is live", async () => {
  setViewportWidth(1440);
  const refetch = vi.fn();
  directoryGames.isError = true;
  directoryGames.error = new Error("502");
  directoryGames.refetch = refetch;
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const page = await mount("/shop");
  expect(page.textContent).toContain(words.seasonError);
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
    expect(page.textContent).toContain(words.fragmentsPage.closedLine);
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
    expect(document.querySelector(`[aria-label="${words.shop.sealYours}"]`)).toBeNull();
    expect(sounds.play).not.toHaveBeenCalledWith("shop.reward");
    expect(page.textContent).toContain("Your Ancient Seal is held");
  },
);

it("defaults FragmentsPage open on dev even before Stripe keys are configured and offers the wallet rail through Layerswap", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 1, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
    stripe: null,
    layerswap: { families: ["evm", "solana"], privyAppId: "privy-test-app" },
  };
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const page = await mountOpenDrawer('[data-offer-buy="fragments:500"]', "default");
  expect(SEASON_SPENDS_FRAGMENTS).toBe(true);
  expect(page.querySelector("[data-shop-closed]")).toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
  await vi.waitFor(() => expect(page.querySelector("[data-payment-rails]")).not.toBeNull());
  expect([...page.querySelectorAll("[data-rail]")].map((node) => node.getAttribute("data-rail"))).toEqual([
    "starknet",
    "wallet",
  ]);
  const walletRow = page.querySelector('[data-rail="wallet"]')!;
  expect([...walletRow.querySelectorAll("[data-icon]")].map((mark) => mark.getAttribute("data-icon"))).toEqual([
    "brand-eth",
    "brand-sol",
  ]);
});

it("lets a player without a linked wallet browse packs and apply a Seal code, prompting wallet link only at Pay", async () => {
  setViewportWidth(1440);
  sessionWallet.address = null;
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
  expect(page.querySelector("[data-shop-link-wallet]")).not.toBeNull();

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
  expect(page.textContent).toContain(words.sealCode.held);
  expect(sounds.play).toHaveBeenCalledWith("shop.reward");
  const reveal = document.querySelector(`[role="dialog"][aria-label="${words.shop.sealYours}"]`);
  expect(reveal?.textContent).toContain(words.shop.aspectSkins);
  await press(document.body, words.shop.collect);
  expect(document.querySelector(`[aria-label="${words.shop.sealYours}"]`)).toBeNull();
  expect(price).not.toHaveBeenCalled();

  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="fragments:1000"]')!.click());
  expect(page.querySelector("[data-wallet-deferred]")?.textContent).toBe(words.fragmentsPage.noWalletNote);
  await press(page, words.fragmentsPage.pay(1_000));
  expect(price).not.toHaveBeenCalled();
  expect(page.querySelector("[data-where]")?.textContent).toBe(linkWalletHref("/shop"));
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
    page.querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${words.close}"]`)!.click(),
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
    expect(welcome!.textContent!.includes(words.shop.bonusHeld(sharedWords.ancientSeal))).toBe(held);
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
      [words.shop.forMe, "BuySeal"],
      [words.shop.asGift, "BuyGiftSeal"],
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
  for (const sealFor of [words.shop.forMe, words.shop.asGift]) {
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
  expect(supplies?.querySelector("[data-shop-supplies-heading]")?.textContent).toBe(words.shop.gameSupplies);
  expect(
    [...(supplies?.querySelectorAll("[data-shop-supply]") ?? [])].map((supply) =>
      supply.getAttribute("data-shop-supply"),
    ),
  ).toEqual([...SHOP_ITEM_KINDS]);
  for (const kind of SHOP_ITEM_KINDS) {
    const supply = supplies?.querySelector(`[data-shop-supply="${kind}"]`);
    expect(supply?.textContent).toContain(words.shop.items[kind].name);
    expect(supply?.querySelector(`[aria-label="${words.shop.fragments(SHOP_ITEM_PRICE[kind])}"]`)?.textContent).toBe(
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
    words.fragmentsPage.price(SEAL_PRICE_CENTS),
  ]);
  await openSealConfirm(page);
  expect(gameCommands.submitted).toEqual([]);
  expect(payInConfirm("fragments")?.textContent).toBe(words.shop.payFragments(SEAL_FRAGMENTS));
  expect(payInConfirm("fragments")?.disabled).toBe(false);
  expect(payInConfirm("dollars")?.textContent).toBe(words.fragmentsPage.pay(SEAL_PRICE_CENTS));
  await act(async () => payInConfirm("fragments")!.click());
  await settled(() => expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41));
  expect(gameCommands.submitted).toEqual([{ gameId: GAME.gameId, call: "buy_seal", signer: gameCommands.signer }]);
  await settled(() => expect(payInConfirm("fragments")).toBeNull());
  expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).not.toContain(words.shop.passFailed);
});

it("offers the Seal for Fragments only to a player holding its price, and says when the game refused it", async () => {
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS - 1)];
  const short = await mount("/shop");
  await openSealConfirm(short);
  expect(payInConfirm("fragments")?.disabled).toBe(true);
  expect(payInConfirm("dollars")?.disabled).toBe(false);
  await chooseSealFor(words.shop.asGift);
  expect(payInConfirm("fragments")?.disabled).toBe(true);
  await unmounts.pop()!();

  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
  gameCommands.answer = { status: "REJECTED", block: 41 };
  const page = await mount("/shop");
  await openSealConfirm(page);
  await act(async () => payInConfirm("fragments")!.click());
  await settled(() =>
    expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(words.shop.passFailed),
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
  await chooseSealFor(words.shop.asGift);
  await act(async () => payInConfirm("fragments")!.click());
  await settled(() => expect(gameCommands.askReceipt.mock.calls.map((call) => call[2])).toEqual(["0x5ea1"]));
  return (status: "SUCCEEDED" | "REJECTED") => act(async () => give(status));
};

const expectSealPaymentsHeld = async () => {
  for (const sealFor of [words.shop.forMe, words.shop.asGift]) {
    await chooseSealFor(sealFor);
    for (const kind of ["fragments", "dollars"] as const) {
      expect(payInConfirm(kind)?.disabled).toBe(true);
      await act(async () => payInConfirm(kind)!.click());
    }
    expect(payInConfirm("fragments")?.textContent).toBe(words.shop.gifting);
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
  await press(document.body, words.cancel);
  await openSealConfirm(page);
  await expectSealPaymentsHeld();
  expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).not.toContain(words.shop.giftFailed);
  await give("SUCCEEDED");
  await settled(() => expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41));
  await settled(() => expect(codes.mock.calls.length).toBeGreaterThan(listed));
  expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).not.toContain(words.shop.giftFailed);
  await openSealConfirm(page);
  expect(payInConfirm("fragments")?.disabled).toBe(false);
});

it("says an unanswered Seal payment failed only once the game refuses it, and then takes another", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  const page = await mount("/shop");
  const give = await payForAGiftWithoutAnAnswer(page);
  const card = page.querySelector('[data-shop-offer="seal"]');
  expect(card?.textContent).not.toContain(words.shop.giftFailed);
  await give("REJECTED");
  await settled(() => expect(card?.textContent).toContain(words.shop.giftFailed));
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
    expect(back.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(words.shop.giftFailed),
  );
  await unmounts.pop()!();
  const later = await mount("/shop");
  expect(later.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(words.shop.giftFailed);
});

it("holds the app's Seal payments, dollars too, while a Seal payment sent in the game waits for its answer", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  let answer = () => {};
  const inGame = holdOnce("seal", GAME.gameId, "buy_seal", () => new Promise<void>((resolve) => (answer = resolve)));
  const page = await mount("/shop");
  await openSealConfirm(page);
  for (const kind of ["fragments", "dollars"] as const) expect(payInConfirm(kind)?.disabled).toBe(true);
  expect(payInConfirm("fragments")?.textContent).toBe(words.shop.getting);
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
  expect(card()).toContain(words.shop.passFailed);
  await act(() => paySealOnce(GAME.gameId, "buy_seal", async () => "0x3"));
  expect(card()).not.toContain(words.shop.passFailed);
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
  expect(payInConfirm("fragments")?.textContent).toBe(words.shop.getting);
  await chooseSealFor(words.shop.asGift);
  expect(payInConfirm("fragments")?.disabled).toBe(true);
  await act(async () => payInConfirm("fragments")!.click());
  await act(async () => settle());
  await settled(() => expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41));
  expect(gameCommands.submitted.map(({ call }) => call)).toEqual(["buy_seal"]);
  expect(document.querySelector(`[role="dialog"][aria-label="${words.shop.giftPass}"]`)).not.toBeNull();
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
  else await chooseSealFor(words.shop.asGift);
  expect(document.querySelector(`[role="dialog"][aria-label="${words.shop.giftPass}"]`)?.textContent).toContain(
    words.shop.giftNote,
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
    expect(seal).toContain(words.shop.benefit("+50%", words.shop.questBonus(null)));
    expect(seal).toContain(words.shop.skinsIncluded(aspects.length));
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
  paymentMethods.read = {
    starknet: true,
    evm: null,
    stripe: { publishableKey: "pk_test_1" },
    layerswap: null,
  };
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
  expect(page.querySelector('[data-gifted-code="PACK2345"]')?.textContent).toContain(words.shop.packs.Welcome);
  expect(page.querySelector('[data-gifted-code="OLDA2345"]')?.textContent).toContain(words.fragmentsPage.sealCardTitle);
  for (const offer of ["seal", "Welcome"]) {
    const card = page.querySelector(`[data-shop-offer="${offer}"]`);
    expect(card?.hasAttribute("data-owned")).toBe(true);
    expect(card?.textContent).toContain(words.shop.owned);
    expect(card?.textContent).not.toContain(words.shop.oncePerSeason);
    expect(card?.textContent).toContain(words.shop.giftNote);
    expect(card?.getAttribute("data-offer-buy")).toBe(offer === "seal" ? "gift:seal" : "gift:pack:Welcome");
  }
  const giftPrice = page.querySelector('[data-offer-buy="gift:seal"] [data-offer-price]');
  expect([...(giftPrice?.children ?? [])].map((part) => part.textContent)).toEqual([
    words.shop.giftShort,
    words.fragmentsPage.price(SEAL_PRICE_CENTS),
  ]);
  for (const packId of REPEATABLE_SHOP_PACKS) {
    expect(page.querySelector(`[data-offer-buy="pack:${packId}"]`)).not.toBeNull();
  }

  await openSealCheckout(page);
  const drawer = page.querySelector("[data-shop-checkout-drawer]");
  expect(drawer?.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();
  expect(drawer?.textContent).toContain(words.shop.giftOf(words.fragmentsPage.sealCardTitle));
  expect(drawer?.textContent).toContain(words.shop.giftNote);
  expect(drawer?.querySelector('[data-rail="stripe"]')).not.toBeNull();

  await act(async () => drawer!.querySelector<HTMLButtonElement>('[data-rail="starknet"]')!.click());
  await press(page, words.fragmentsPage.pay(SEAL_PRICE_CENTS));
  await payInChosenToken(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  await settled(() => expect(document.querySelector('[data-gift-code="NEWB2345"]')).not.toBeNull());
  expect(document.body.textContent).toContain(words.shop.giftReady);
});

it("shows the Ancient Seal and hides all web checkout rails inside Google Play and App Store shells", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 1, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
    stripe: { publishableKey: "pk_test_1" },
    layerswap: { families: ["evm", "solana"], privyAppId: "privy-test-app" },
  };
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });

  appChannel.current = "web";
  const webPage = await mountOpenDrawer();
  await vi.waitFor(() => expect(webPage.querySelector("[data-payment-rails]")).not.toBeNull());
  expect(webPage.querySelector('[data-shop-offer="seal"]')).not.toBeNull();
  expect([...webPage.querySelectorAll("[data-rail]")].map((node) => node.getAttribute("data-rail"))).toEqual([
    "stripe",
    "starknet",
    "wallet",
  ]);
  expect(webPage.querySelector("[data-store-shell]")).toBeNull();

  for (const channel of ["play", "app-store"] as const) {
    appChannel.current = channel;
    const shellPage = await mount();
    expect(shellPage.querySelector("[data-store-shell]")).not.toBeNull();
    expect(shellPage.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(words.shop.pass);
    expect(shellPage.textContent).toContain(words.fragmentsPage.webCheckoutOnly);
    expect(shellPage.querySelector("[data-fragment-packs]")).toBeNull();
    expect(shellPage.querySelector("[data-payment-rails]")).toBeNull();
    expect(shellPage.querySelector("[data-stripe-checkout]")).toBeNull();
    expect(shellPage.querySelector("[data-other-wallet-connect]")).toBeNull();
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
  await press(page, words.fragmentsPage.pay(SHOP_PACK_PRICE_CENTS.Welcome));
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
  await press(page, words.fragmentsPage.pay(SEAL_PRICE_CENTS));
  expect(price).toHaveBeenCalledWith(GAME, { kind: "seal" });
  await settled(() => expect(page.textContent).toContain(words.fragmentsPage.refused.seal_already_held));

  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="pack:FillRelics10"]')!.click());
  expect(rewardsShown(page.querySelector('[data-direct-checkout="pack:FillRelics10"]'))).toEqual(
    itemsOf({ kind: "pack", packId: "FillRelics10" }, null),
  );
  await press(page, words.fragmentsPage.pay(SHOP_PACK_PRICE_CENTS.FillRelics10));
  expect(price).toHaveBeenCalledWith(GAME, { kind: "pack", packId: "FillRelics10" });
  await payInChosenToken(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  await settled(() => expect(document.querySelector('[data-fragments-delivered="pack"]')).not.toBeNull());
  expect(document.body.textContent).toContain(words.shop.opened(words.shop.packs.FillRelics10));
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
  await press(page, words.fragmentsPage.pay(500));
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
  await settled(() => expect(page.textContent).toContain(words.fragmentsPage.confirmingBlocks(2, 3)));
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
  await settled(() => expect(page.textContent).toContain(words.fragmentsPage.refused.quote_expired));
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).not.toBeNull();

  await press(page, words.tryAgain);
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

  await press(page, words.fragmentsPage.buyFragmentsInstead);
  expect(page.querySelector('[data-direct-checkout="pack:Welcome"]')).toBeNull();
  expect(page.querySelector("[data-drawer-fragment-packs]")).not.toBeNull();

  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="pack:Welcome"]')!.click());
  expect(page.querySelector('[data-direct-checkout="pack:Welcome"]')).not.toBeNull();
  await press(page, words.fragmentsPage.pay(SHOP_PACK_PRICE_CENTS.Welcome));
  await payInChosenToken(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  await settled(() => expect(document.querySelector('[data-fragments-delivered="pack"]')).not.toBeNull());

  await press(document.body, words.shop.collect);
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
});

it("renders Desktop Option B Editorial Gallery and opens/closes the Checkout Drawer on Buy, Escape, and close button", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 1, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
    stripe: { publishableKey: "pk_test_1" },
    layerswap: { families: ["evm", "solana"], privyAppId: "privy-test-app" },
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
  expect(sealButton.querySelector("[data-offer-price]")?.textContent).toBe(words.fragmentsPage.price(SEAL_PRICE_CENTS));

  await openSealCheckout(page);
  const drawer = page.querySelector("[data-shop-checkout-drawer]")!;
  expect(drawer).not.toBeNull();
  expect(drawer.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();
  await vi.waitFor(() => expect(drawer.querySelectorAll("[data-rail]")).toHaveLength(3));
  expect(drawer.textContent).toContain(words.fragmentsPage.pay(SEAL_PRICE_CENTS));

  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  await act(async () => page.querySelector<HTMLButtonElement>('[data-offer-buy="pack:Expedition"]')!.click());
  expect(page.querySelector('[data-direct-checkout="pack:Expedition"]')).not.toBeNull();
  await act(async () =>
    page.querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${words.close}"]`)!.click(),
  );
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
});

it("keeps every Buy button rendered (disabled) with inline off-season notice and never routes payments into testnet rehearsals", async () => {
  setViewportWidth(1440);
  sessionWallet.address = null;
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

  expect(page.querySelector("[data-shop-offseason]")?.textContent).toContain(words.fragmentsPage.noLiveSeason);
  expect(page.querySelector("[data-shop-link-wallet]")).not.toBeNull();
  await vi.waitFor(() => expect(page.querySelector('[data-seal-code="open"]')).not.toBeNull());
  expect(page.querySelector('[data-shop-offer="seal"]')?.textContent).toContain(
    words.fragmentsPage.price(SEAL_PRICE_CENTS),
  );
  const directButtons = [...page.querySelectorAll<HTMLButtonElement>(DIRECT_CARDS)];
  const bundleButtons = [...page.querySelectorAll<HTMLButtonElement>('[data-offer-buy^="fragments:"]')];
  expect(directButtons).toHaveLength(2 + REPEATABLE_SHOP_PACKS.length);
  expect(bundleButtons).toHaveLength(3);
  expect([...directButtons, ...bundleButtons].every((button) => button.disabled)).toBe(true);

  setViewportWidth(390);
  const phonePage = await mount("/shop");
  expect(phonePage.querySelector("[data-shop-offseason]")?.textContent).toContain(words.fragmentsPage.noLiveSeason);
  expect(phonePage.querySelectorAll(DIRECT_CARDS)).toHaveLength(2 + REPEATABLE_SHOP_PACKS.length);
});

it("sells nothing into a practice game its link names: every Buy disabled, the shop's reason shown, no price asked", async () => {
  setViewportWidth(1440);
  installWallet("argentX", { account: WALLET });
  directoryGames.games = [LIVE_GAME, { ...LIVE_GAME, game_id: 5, name: "testnet-1795248000" }];
  const price = vi.spyOn(identityClient, "priceFragments");
  const page = await mount(`/shop?chain=${GAME.chainId}&game=5`);

  expect(page.querySelector("[data-shop-sells-nothing]")?.textContent).toBe(
    words.fragmentsPage.refused.no_shop_outside_a_frontier_game,
  );
  expect(page.querySelector("[data-shop-offseason]")).toBeNull();
  const buttons = [...page.querySelectorAll<HTMLButtonElement>('[data-offer-buy^="fragments:"]')];
  expect(buttons).toHaveLength(3);
  expect(buttons.every((button) => button.disabled)).toBe(true);
  expect(price).not.toHaveBeenCalled();

  const seasonPage = await mount(`/shop?chain=${GAME.chainId}&game=${GAME.gameId}`);
  expect(seasonPage.querySelector("[data-shop-sells-nothing]")).toBeNull();
  expect(seasonPage.querySelector<HTMLButtonElement>('[data-offer-buy="fragments:100"]')!.disabled).toBe(false);
});

it("closes the drawer from its header on every step, and once the wallet is asked shows the payment pending, never a second Pay", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 1, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
    stripe: null,
    layerswap: { families: ["evm", "solana"], privyAppId: "privy-test-app" },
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
  await vi.waitFor(() => expect(page.querySelector('[data-rail="wallet"]')).not.toBeNull());
  await act(async () => page.querySelector<HTMLButtonElement>('[data-rail="wallet"]')!.click());
  await press(page, words.fragmentsPage.pay(SEAL_PRICE_CENTS));
  await act(async () =>
    page.querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${words.close}"]`)!.click(),
  );
  expect(page.querySelector("[data-shop-checkout-drawer]")).toBeNull();
  await unmounts.pop()!();

  paymentMethods.read = { starknet: true, evm: null, stripe: null, layerswap: null };
  installWallet("argentX", { account: WALLET, signs: false });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 0,
    cents: SEAL_PRICE_CENTS,
    target: { kind: "seal" },
    quote: QUOTE,
  });
  const signing = await mount("/shop");
  await openSealCheckout(signing);
  await press(signing, words.fragmentsPage.pay(SEAL_PRICE_CENTS));
  await settled(() => expect(signing.querySelector(`[data-fragment-quote="${QUOTE.id}"]`)).not.toBeNull());
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "awaiting" });
  await payInChosenToken(signing);
  await settled(() => expect(signing.textContent).toContain(words.value.onItsWay));
  expect(signing.querySelector("[data-wallet-action]")).toBeNull();
  expect(signing.querySelector(`[data-shop-checkout-drawer] button[aria-label="${words.close}"]`)).not.toBeNull();
  await act(async () => signing.querySelector<HTMLElement>("[data-shop-drawer-scrim]")!.click());
  expect(signing.querySelector("[data-shop-checkout-drawer]")).toBeNull();
});

it("reports and keeps a payment the wallet sends after the in-game checkout closed, and shows its delivery when the checkout opens again", async () => {
  setViewportWidth(1440);
  paymentMethods.read = { starknet: true, evm: null, stripe: null, layerswap: null };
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
  await act(async () => useInGameShopCheckoutStore.getState().open(GAME, { kind: "seal" }, null));
  await press(container, words.fragmentsPage.pay(SEAL_PRICE_CENTS));
  await settled(() => expect(container.querySelector(`[data-fragment-quote="${QUOTE.id}"]`)).not.toBeNull());
  await payInChosenToken(container);
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${words.close}"]`)!
      .click(),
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
  await settled(() => expect(container.textContent).toContain(words.fragmentsPage.deliveringItem));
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
  await press(page, words.fragmentsPage.pay(500));
  await settled(() => expect(page.querySelector(`[data-fragment-quote="${QUOTE.id}"]`)).not.toBeNull());
  await press(page, words.fragmentsPage.cancelCheckout);
  expect(page.querySelector("[data-drawer-fragment-packs]")).not.toBeNull();
  vi.mocked(identityClient.priceFragments).mockResolvedValueOnce({
    fragments: 0,
    cents: SEAL_PRICE_CENTS,
    target: { kind: "seal" },
    quote: QUOTE,
  });
  await openSealCheckout(page);
  await press(page, words.fragmentsPage.pay(SEAL_PRICE_CENTS));
  await settled(() => expect(page.querySelector(`[data-fragment-quote="${QUOTE.id}"]`)).not.toBeNull());
  expect(page.textContent).not.toContain(words.fragmentsPage.cancelCheckout);
  await press(page, words.fragmentsPage.goBack);
  expect(page.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();
  await unmounts.pop()!();

  const liveWallet = installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "payFragments").mockRejectedValue(new IdentityRequestError(503, "unavailable"));
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockRejectedValue(new IdentityRequestError(503, "unavailable"));
  const sameVisit = await mount("/shop");
  await act(async () => sameVisit.querySelector<HTMLButtonElement>('[data-offer-buy="fragments:500"]')!.click());
  await press(sameVisit, words.fragmentsPage.pay(500));
  await payInChosenToken(sameVisit);
  await settled(() => expect(liveWallet.transactions()).toHaveLength(1));
  await settled(() => expect(sameVisit.textContent).toContain(words.tryAgain));
  await act(async () =>
    sameVisit
      .querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${words.close}"]`)!
      .click(),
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
  await press(settledVisit, words.fragmentsPage.pay(500));
  await payInChosenToken(settledVisit);
  await settled(() => expect(document.querySelector("[data-fragments-delivered]")).not.toBeNull());
  await act(async () =>
    settledVisit
      .querySelector<HTMLButtonElement>(`[data-shop-checkout-drawer] button[aria-label="${words.close}"]`)!
      .click(),
  );
  expect(settledVisit.querySelector("[data-shop-checkout-drawer]")).toBeNull();
  await openSealCheckout(settledVisit);
  expect(settledVisit.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();
});

it("shows no Link wallet action in the Shop header for signed-out visitors", async () => {
  setViewportWidth(1440);
  sessionSignedIn.current = false;
  sessionWallet.address = null;
  defaultWallet.read = { wallet: null, failed: false, retry: () => {} };
  const page = await mount("/shop");
  expect(page.querySelector("[data-sign-in-card]")).not.toBeNull();
  expect(page.querySelector("[data-shop-link-wallet]")).toBeNull();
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
    await press(page, words.fragmentsPage.pay(500));
    await settled(() => expect(page.textContent).toContain(words.shop.refused[code]));
    expect(page.textContent).not.toContain(code);
    expect(page.textContent).not.toContain(words.tryAgain);
    await press(page, words.fragmentsPage.cancelCheckout);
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
  await settled(() => expect(page.textContent).toContain(words.shop.refused.seal_already_held));
  expect(page.textContent).not.toContain("seal_already_held");
  expect(page.textContent).not.toContain(words.tryAgain);
  await unmounts.pop()!();

  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: "0xdeadbeef", fragments: 500, rail: "starknet" }),
  );
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockRejectedValueOnce(new IdentityRequestError(409, "game_ended"));
  const deliveryPage = await mountOpenDrawer();
  await settled(() => expect(deliveryPage.textContent).toContain(words.shop.refused.game_ended));
  expect(deliveryPage.textContent).not.toContain("game_ended");
  expect(deliveryPage.textContent).not.toContain(words.tryAgain);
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
  await settled(() => expect(page.textContent).toContain(words.fragmentsPage.refused.refund_due));
  expect(answered).toHaveBeenCalledWith(QUOTE.id);
  expect([...page.querySelectorAll("div")].map(({ textContent }) => textContent)).toContain(
    `${words.fragmentsPage.refused.refund_due}${words.fragmentsPage.title}`,
  );
  expect(words.fragmentsPage.refused.refund_due).toContain("refunded");
  expect(page.textContent).not.toContain("refund_due");
  expect(page.textContent).not.toContain(words.tryAgain);
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).toBeNull();
});

it("renders the shared CheckoutDrawer in-game via InGameShopCheckoutHost, shares the SignedInOnly payment key, closes on Escape/button, and obeys allowsWebCheckout", async () => {
  setViewportWidth(1440);
  const container = await mountInGameCheckout();
  expect(container.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  sessionSignedIn.current = false;
  await act(async () => {
    useInGameShopCheckoutStore.getState().open(GAME, { kind: "pack", packId: "Welcome" }, null);
  });
  expect(container.querySelector("[data-sign-in-card]")).not.toBeNull();
  expect(container.querySelector('[data-direct-checkout="pack:Welcome"]')).toBeNull();

  sessionSignedIn.current = true;
  await act(async () => {
    useInGameShopCheckoutStore.getState().open(GAME, { kind: "pack", packId: "Welcome" }, 30);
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
    useInGameShopCheckoutStore.getState().open(GAME, DEFAULT_FRAGMENT_BUNDLE, null);
  });
  expect(container.querySelector("[data-fragment-checkout]")).not.toBeNull();
  await act(async () => {
    container.querySelector<HTMLButtonElement>(`button[aria-label="${words.close}"]`)!.click();
  });
  expect(container.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: "0xshared", fragments: 500, rail: "starknet" }),
  );
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValueOnce({ state: "delivered", fragments: 500 });
  await act(async () => {
    useInGameShopCheckoutStore.getState().open(GAME, DEFAULT_FRAGMENT_BUNDLE, null);
  });
  await settled(() => expect(document.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(localStorage.getItem("realms.payment-in-flight:realms-1")).toBeNull();
  await press(document.body, words.shop.collect);
  expect(container.querySelector("[data-shop-checkout-drawer]")).toBeNull();

  appChannel.current = "app-store";
  await act(async () => {
    useInGameShopCheckoutStore.getState().open(GAME, { kind: "seal" }, null);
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
      await act(async () => useInGameShopCheckoutStore.getState().open(GAME, DEFAULT_FRAGMENT_BUNDLE, null));
      return container;
    },
  ],
  [
    "the in-game Shop, on the Ancient Seal",
    async () => {
      const container = await mountInGameCheckout();
      await act(async () => useInGameShopCheckoutStore.getState().open(GAME, { kind: "seal" }, null));
      return container;
    },
  ],
])("names card payment at checkout only while the server offers it, opened from %s", async (_shop, openCheckout) => {
  setViewportWidth(1440);
  const cardWords = [
    words.fragmentsPage.methods.stripe,
    ...Object.entries(words.fragmentsPage).flatMap(([key, word]) =>
      key.startsWith("stripe") && typeof word === "string" ? [word] : [],
    ),
  ];
  const cardWordsShown = async (stripe: typeof paymentMethods.read.stripe) => {
    paymentMethods.read = {
      starknet: true,
      evm: { chainId: 1, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
      stripe,
      layerswap: { families: ["evm", "solana"], privyAppId: "privy-test-app" },
    };
    const container = await openCheckout();
    await vi.waitFor(() => expect(container.querySelector('[data-rail="wallet"]')).not.toBeNull());
    expect(container.querySelector("[data-shop-checkout-drawer]")).not.toBeNull();
    const shown = document.body.textContent ?? "";
    await unmounts.pop()!();
    return cardWords.filter((word) => shown.includes(word));
  };

  expect(await cardWordsShown({ publishableKey: "pk_test_1" })).toEqual([words.fragmentsPage.methods.stripe]);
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
  await press(page, words.fragmentsPage.pay(100));
  expect(price).toHaveBeenCalledWith({ chainId: "0x52", gameId: 99 }, 100);
  await unmounts.pop()!();

  localStorage.setItem(
    "realms.payment-in-flight:realms-1",
    inFlight({ quoteId: QUOTE.id, hash: "0xnext", fragments: 100, rail: "starknet" }),
  );
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValueOnce({ state: "delivered", fragments: 100 });
  const deliveryPage = await mount("/shop?chain=0x52&game=99&next=%2Fg%2F0x52%2F99%2Fmap");
  await settled(() => expect(document.querySelector("[data-fragments-delivered]")).not.toBeNull());
  await press(document.body, words.shop.collect);
  expect(deliveryPage.querySelector("[data-where]")?.textContent).toBe("/g/0x52/99/map");
});
