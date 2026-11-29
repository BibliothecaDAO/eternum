import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const appChannel = vi.hoisted(() => ({ current: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", () => ({
  distributionChannel: () => appChannel.current,
  allowsWebCheckout: () => appChannel.current === "web",
}));
const paymentMethods = vi.hoisted(() => ({
  read: {
    starknet: true,
    evm: null as { chainId: 1 | 11155111 } | null,
    solana: null as { cluster: "mainnet-beta" | "devnet" } | null,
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
  StarknetProvider: (await import("@/ui/modules/identity/test-wallet")).StandInStarknetProvider,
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
  read: { wallet: null as null | undefined, failed: false, retry: () => {} },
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
  }[],
  isError: false,
  error: null as unknown,
  refetch: () => {},
}));
vi.mock("@/hooks/context/default-wallet", () => ({ useDefaultWallet: () => defaultWallet.read }));
vi.mock("../herald", async (original) => ({
  ...(await original<typeof import("../herald")>()),
  useDirectory: () => ({
    data: directoryGames.isError ? undefined : { games: directoryGames.games },
    isPending: false,
    isError: directoryGames.isError,
    error: directoryGames.error,
    refetch: directoryGames.refetch,
  }),
}));
vi.mock("../profile/profile-pages", () => ({
  SignedInOnly: ({ children }: { children: (account: string) => ReactNode }) => children("realms-1"),
}));

import { MAINNET_TOKENS, splitLordsPayment } from "@realms-world/chain";
import { IdentityRequestError } from "@realms-world/identity";
import {
  nativeFragmentConstants,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_PRICE_CENTS,
} from "@bibliothecadao/eternum/game-client";
import { identityClient } from "@/hooks/context/identity-session";
import { WELCOME_PACK_HERO_URL } from "@/ui/design-system/domain-icon-meaning";
import { REPEATABLE_SHOP_PACKS, shopPackDetail, welcomePackSummary } from "@/ui/features/frontier/value/shop-items";
import { installWallet } from "@/ui/modules/identity/test-wallet";

import { setViewportWidth } from "../frame/test-viewport";
import { linkWalletHref } from "../profile/settings-route";
import { SEASON_SPENDS_FRAGMENTS } from "../season";
import { lordsOf } from "../value/ledger";
import { FragmentsPage } from "./fragments-page";
import { fragmentsHref } from "./fragments-route";
import { SEASON_ONE_REALM_SKINS } from "./season-one-skins";
import {
  FRAGMENTS_PAGE_WORDS,
  SEAL_CODE_WORDS,
  SEASON_ERROR,
  SHOP_WORDS,
  TRY_AGAIN,
  WALLET_WORDS,
} from "@/ui/design-system/kit/words";

const WALLET = "0x4a1";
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

const Where = () => {
  const { pathname, search, hash } = useLocation();
  return <output data-where>{`${pathname}${search}${hash}`}</output>;
};

const mount = async (entry: string = fragmentsHref(GAME, "/g/0x52/7/map#shop"), spends: boolean | "default" = true) => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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

const press = (container: HTMLElement, text: string) =>
  act(async () =>
    [...container.querySelectorAll("button")].find((button) => button.textContent?.includes(text))!.click(),
  );

const settled = async (check: () => void) => {
  await act(async () => {
    await import("../value/wallet-actions");
  });
  await vi.waitFor(async () => {
    await act(async () => {});
    check();
  });
};

const UNKNOWN = new IdentityRequestError(404, "unknown_payment");

beforeEach(() => {
  vi.spyOn(identityClient, "shopPaymentMethods").mockImplementation(async () => paymentMethods.read);
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
});

afterEach(async () => {
  for (const unmount of unmounts.splice(0)) await unmount();
  appChannel.current = "web";
  paymentMethods.read = {
    starknet: true,
    evm: null,
    solana: null,
    stripe: null,
  };
  l2.lords = QUOTE.token;
  sessionWallet.address = WALLET;
  defaultWallet.read = { wallet: null, failed: false, retry: () => {} };
  directoryGames.games = [];
  directoryGames.isError = false;
  directoryGames.error = null;
  directoryGames.refetch = () => {};
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("offers the store's packs in dollars, the Ancient Seal's chosen, and pays its quote as one LORDS transfer", async () => {
  const wallet = installWallet("argentX", { account: WALLET });
  const price = vi
    .spyOn(identityClient, "priceFragments")
    .mockResolvedValue({ fragments: 1_000, cents: 1_000, quote: QUOTE });
  const pay = vi.spyOn(identityClient, "payFragments").mockResolvedValue({ state: "delivered", fragments: 1_000 });
  vi.spyOn(identityClient, "fragmentPayment").mockRejectedValue(UNKNOWN);
  const page = await mount();
  const packs = [...page.querySelectorAll("[data-fragment-packs] button")];
  expect(packs.map((pack) => pack.textContent)).toEqual([
    "100 Fragments$1.00",
    "500 Fragments$5.00",
    "1,000 FragmentsThe Ancient Seal$10.00",
  ]);
  expect(packs.map((pack) => pack.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
  expect(page.textContent).toContain("Pay with LORDS");
  expect(page.textContent).not.toContain("ETH");
  await press(page, "Pay $10.00");
  expect(price).toHaveBeenCalledWith(GAME, 1_000);
  expect(page.textContent).toContain(
    FRAGMENTS_PAGE_WORDS.veLordsSplit(lordsOf(QUOTE_SPLIT.treasuryWei), lordsOf(QUOTE_SPLIT.veLordsWei)),
  );
  expect(page.textContent).not.toContain("Paid as");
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
  await settled(() => expect(page.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(pay).toHaveBeenCalledWith(QUOTE.id, "0xtx");
  expect(page.textContent).toContain("+1,000 Fragments");
  await press(page, FRAGMENTS_PAGE_WORDS.backToShop);
  expect(page.querySelector("[data-where]")?.textContent).toBe("/g/0x52/7/map#shop");
});

it("names the wallet whose balances it lists", async () => {
  installWallet("argentX", { account: WALLET, approves: false });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 1_000, cents: 1_000, quote: QUOTE });
  const page = await mount();
  await press(page, "Pay $10.00");
  await settled(() => expect(page.querySelector("[data-pay-tokens]")).not.toBeNull());
  expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.payFrom("0x4a1"));
  expect(page.querySelector("[data-pay-tokens] button")?.textContent).toContain("Holds 1,000,000");
  expect(page.textContent).not.toContain("You hold");
});

it("says a price that expired before the payment was read, and offers the packs again", async () => {
  installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });
  vi.spyOn(identityClient, "fragmentPayment").mockRejectedValue(UNKNOWN);
  vi.spyOn(identityClient, "payFragments").mockRejectedValue(new IdentityRequestError(410, "quote_expired"));
  const page = await mount();
  await press(page, "500 Fragments");
  await press(page, "Pay $5.00");
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.refused.quote_expired));
  await press(page, "Get Fragments");
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
});

it("says when a day's Fragments are bought already, and pays nothing", async () => {
  const wallet = installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "priceFragments").mockRejectedValue(new IdentityRequestError(429, "daily_cap"));
  const page = await mount();
  await press(page, "Pay $10.00");
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.dailyCap));
  expect(wallet.transactions()).toEqual([]);
});

it("puts a sent payment on its quote again after the answer was lost, and after the page was closed", async () => {
  installWallet("argentX", { account: WALLET });
  localStorage.setItem(
    "realms.fragment-payment:realms-1",
    JSON.stringify({ quoteId: QUOTE.id, hash: "0xsent", fragments: 500 }),
  );
  vi.spyOn(identityClient, "fragmentPayment").mockRejectedValue(UNKNOWN);
  const pay = vi
    .spyOn(identityClient, "payFragments")
    .mockRejectedValueOnce(new IdentityRequestError(503, "unavailable"))
    .mockResolvedValue({ state: "delivered", fragments: 500 });
  const page = await mount();
  await settled(() => expect(page.textContent).toContain("Try again"));
  expect(page.querySelector("[data-fragment-packs]")).toBeNull();
  await press(page, "Try again");
  await settled(() => expect(page.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(pay.mock.calls).toEqual([
    [QUOTE.id, "0xsent"],
    [QUOTE.id, "0xsent"],
  ]);
  expect(localStorage.getItem("realms.fragment-payment:realms-1")).toBeNull();
});

it("lists every mainnet payment token when the environment uses mainnet LORDS", async () => {
  l2.lords = MAINNET_TOKENS.lords.address;
  const page = await mount();
  expect(page.textContent).toContain("Pay with LORDS · ETH · STRK · USDC");
});

it("offers to read the account's wallet again when its read failed, rather than waiting on it", async () => {
  const retry = vi.fn();
  defaultWallet.read = { wallet: undefined, failed: true, retry };
  const page = await mount();
  expect(page.textContent).toContain(WALLET_WORDS.walletUnread);
  await press(page, "Try again");
  expect(retry).toHaveBeenCalledOnce();
});

it("resolves the active Frontier season on /shop, supports custom amounts >= 100, and displays real Spend uses", async () => {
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
    .mockResolvedValue({ fragments: 250, cents: 250, quote: QUOTE });
  const page = await mount("/shop");
  await vi.waitFor(() => expect(page.querySelector('[data-gifted-code="GIFT9999"]')).not.toBeNull());
  expect(page.querySelector('[data-gifted-code="GIFT9999"]')?.textContent).toContain(SHOP_WORDS.giftCodeReady);
  expect(page.querySelector("[data-shop-spend]")?.textContent).toContain("The Ancient Seal");
  expect(page.querySelector("[data-shop-spend]")?.textContent).toContain(SHOP_WORDS.questBonus(50));
  expect(page.querySelector("[data-shop-spend]")?.textContent).toContain(
    SHOP_WORDS.sealDailyDrip(nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS),
  );
  expect(page.querySelector("[data-shop-spend]")?.textContent).toContain(SHOP_WORDS.sealPaysNext);
  expect(page.querySelector("[data-shop-spend]")?.textContent).toContain(SHOP_WORDS.directCheckoutNote);
  expect(page.querySelector("[data-app-welcome-pack]")?.textContent).toContain(welcomePackSummary(50));
  expect(page.querySelector("[data-shop-spend]")?.textContent).toContain(
    SHOP_WORDS.skinsIncluded(SEASON_ONE_REALM_SKINS.length),
  );
  expect(page.querySelector<HTMLImageElement>("[data-app-welcome-pack] img")?.getAttribute("src")).toBe(
    WELCOME_PACK_HERO_URL,
  );
  expect(
    page.querySelector<HTMLImageElement>('[data-app-shop-pack="FillRelics10"] img')?.getAttribute("src"),
  ).toContain("pack-fill-relics-10");
  expect(page.querySelectorAll("[data-app-shop-singles] [data-direct-buy]")).toHaveLength(0);
  expect(page.querySelector('[data-direct-buy="seal"]')).not.toBeNull();
  expect(page.querySelector('[data-direct-buy="pack:Welcome"]')).not.toBeNull();
  for (const packId of REPEATABLE_SHOP_PACKS) {
    expect(page.querySelector(`[data-direct-buy="pack:${packId}"]`)).not.toBeNull();
  }
  const catalogText = page.querySelector("[data-app-shop-catalog]")?.textContent ?? "";
  for (const kind of SHOP_ITEM_KINDS) {
    expect(catalogText).toContain(FRAGMENTS_PAGE_WORDS.inGameItem(kind, SHOP_ITEM_PRICE[kind]));
  }
  for (const packId of REPEATABLE_SHOP_PACKS) {
    expect(catalogText).toContain(SHOP_WORDS.packs[packId]);
    expect(catalogText).toContain(shopPackDetail(packId));
  }
  expect(catalogText).not.toContain(SHOP_WORDS.packs.Welcome);
  const customInput = page.querySelector<HTMLInputElement>("[data-fragment-custom] input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(customInput, "250");
    customInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await press(page, "Pay $2.50");
  expect(price).toHaveBeenCalledWith(GAME, 250);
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
    expect(page.textContent).toContain("Your Ancient Seal is held");
  },
);

it("defaults FragmentsPage open on dev even before Stripe keys are configured and exposes testnet rails", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 11155111 },
    solana: { cluster: "devnet" },
    stripe: null,
  };
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const page = await mount(fragmentsHref(GAME, "/"), "default");
  expect(SEASON_SPENDS_FRAGMENTS).toBe(true);
  expect(page.querySelector("[data-shop-closed]")).toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
  await vi.waitFor(() => expect(page.querySelector("[data-payment-rails]")).not.toBeNull());
  expect([...page.querySelectorAll("[data-rail]")].map((node) => node.getAttribute("data-rail"))).toEqual([
    "starknet",
    "evm",
    "solana",
  ]);
});

it("lets a player without a linked wallet browse packs, view all 4 Season 1 skins, and apply a Seal code, prompting wallet link only at Pay", async () => {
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
  const redeem = vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({ held: true });
  const price = vi.spyOn(identityClient, "priceFragments");
  const page = await mount("/shop");

  const skins = [...page.querySelectorAll("[data-season-one-skin]")].map((node) =>
    node.getAttribute("data-season-one-skin"),
  );
  expect(skins).toEqual(SEASON_ONE_REALM_SKINS.map((skin) => skin.id));
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
  expect(page.querySelector("[data-wallet-deferred]")?.textContent).toBe(FRAGMENTS_PAGE_WORDS.noWalletNote);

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
  expect(price).not.toHaveBeenCalled();

  await press(page, FRAGMENTS_PAGE_WORDS.pay(1_000));
  expect(price).not.toHaveBeenCalled();
  expect(page.querySelector("[data-where]")?.textContent).toBe(linkWalletHref("/shop"));
});

it("shows a 2-tab phone layout switching between Season 1 Ancient Seal and Buy Fragments", async () => {
  setViewportWidth(360);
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

  const tabs = [...page.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent);
  expect(tabs).toEqual([FRAGMENTS_PAGE_WORDS.passTab, FRAGMENTS_PAGE_WORDS.buyTab]);
  expect(page.querySelector("[data-shop-spend]")).not.toBeNull();
  expect(page.querySelectorAll("[data-season-one-skin]")).toHaveLength(SEASON_ONE_REALM_SKINS.length);
  expect(page.querySelector("[data-fragment-packs]")).toBeNull();

  await press(page, FRAGMENTS_PAGE_WORDS.buyTab);
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
  expect(page.querySelector("[data-shop-spend]")).toBeNull();
});

it("displays the S1 Founder badge and hides all web checkout rails inside Google Play and App Store shells", async () => {
  setViewportWidth(1440);
  paymentMethods.read = {
    starknet: true,
    evm: { chainId: 1 },
    solana: { cluster: "mainnet-beta" },
    stripe: { publishableKey: "pk_test_1" },
  };
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });

  appChannel.current = "web";
  const webPage = await mount();
  await vi.waitFor(() => expect(webPage.querySelector("[data-payment-rails]")).not.toBeNull());
  expect(webPage.querySelector("[data-shop-spend]")?.textContent).toContain(SHOP_WORDS.founderBadge);
  expect([...webPage.querySelectorAll("[data-rail]")].map((node) => node.getAttribute("data-rail"))).toEqual([
    "stripe",
    "starknet",
    "evm",
    "solana",
  ]);
  expect(webPage.querySelector("[data-store-shell]")).toBeNull();

  for (const channel of ["play", "app-store"] as const) {
    appChannel.current = channel;
    const shellPage = await mount();
    expect(shellPage.querySelector("[data-store-shell]")).not.toBeNull();
    expect(shellPage.querySelector("[data-shop-spend]")?.textContent).toContain(SHOP_WORDS.founderBadge);
    expect(shellPage.textContent).toContain(FRAGMENTS_PAGE_WORDS.webCheckoutOnly);
    expect(shellPage.querySelector("[data-fragment-packs]")).toBeNull();
    expect(shellPage.querySelector("[data-payment-rails]")).toBeNull();
    expect(shellPage.querySelector("[data-stripe-checkout]")).toBeNull();
    expect(shellPage.querySelector("[data-evm-checkout]")).toBeNull();
    expect(shellPage.querySelector("[data-solana-checkout]")).toBeNull();
    expect(shellPage.querySelector("[data-direct-buy]")).toBeNull();
    expect(shellPage.textContent).not.toContain(SHOP_WORDS.directCheckoutNote);
  }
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
  vi.spyOn(identityClient, "fragmentPayment").mockRejectedValue(UNKNOWN);
  vi.spyOn(identityClient, "payFragments").mockResolvedValue({
    state: "delivered",
    target: { kind: "pack", packId: "FillRelics10" },
  });

  const page = await mount(fragmentsHref(GAME, "/g/0x52/7/map#shop", { kind: "seal" }));
  expect(page.querySelector('[data-direct-checkout="seal"]')).not.toBeNull();
  await press(page, FRAGMENTS_PAGE_WORDS.pay(nativeFragmentConstants.SEAL_FRAGMENTS));
  expect(price).toHaveBeenCalledWith(GAME, { kind: "seal" });
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.refused.seal_already_held));

  await act(async () => page.querySelector<HTMLButtonElement>('[data-direct-buy="pack:FillRelics10"]')!.click());
  expect(page.querySelector('[data-direct-checkout="pack:FillRelics10"]')).not.toBeNull();
  await press(page, FRAGMENTS_PAGE_WORDS.pay(SHOP_PACK_PRICE_CENTS.FillRelics10));
  expect(price).toHaveBeenCalledWith(GAME, { kind: "pack", packId: "FillRelics10" });
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  await settled(() => expect(page.querySelector('[data-fragments-delivered="pack"]')).not.toBeNull());
  expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.deliveredPack("FillRelics10"));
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
    fragments: 1_000,
    cents: 1_000,
    quote: splitQuote,
  });
  vi.spyOn(identityClient, "payFragments").mockResolvedValue({ state: "delivered", fragments: 1_000 });
  vi.spyOn(identityClient, "fragmentPayment").mockRejectedValue(UNKNOWN);

  installWallet("argentX", { account: WALLET, approves: false });
  const preview = await mount();
  await press(preview, FRAGMENTS_PAGE_WORDS.pay(1_000));
  expect(preview.textContent).toContain(FRAGMENTS_PAGE_WORDS.veLordsSplit(1_900, 100));
  await unmounts.pop()!();

  const wallet = installWallet("argentX", { account: WALLET });
  const page = await mount();
  await press(page, FRAGMENTS_PAGE_WORDS.pay(1_000));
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

it("keeps a sent payment in localStorage on 410 quote_expired until retry delivers or the player clears it", async () => {
  localStorage.setItem(
    "realms.fragment-payment:realms-1",
    JSON.stringify({ quoteId: QUOTE.id, hash: "sol-sig-1", fragments: 500, rail: "solana" }),
  );
  vi.spyOn(identityClient, "externalPayment").mockRejectedValue(UNKNOWN);
  const pay = vi
    .spyOn(identityClient, "payExternalPayment")
    .mockRejectedValueOnce(new IdentityRequestError(410, "quote_expired"))
    .mockResolvedValueOnce({ state: "delivered", fragments: 500 });

  const page = await mount();
  await settled(() => expect(page.textContent).toContain(FRAGMENTS_PAGE_WORDS.refused.quote_expired));
  expect(localStorage.getItem("realms.fragment-payment:realms-1")).not.toBeNull();

  await press(page, TRY_AGAIN);
  await settled(() => expect(page.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(pay).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem("realms.fragment-payment:realms-1")).toBeNull();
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
  vi.spyOn(identityClient, "fragmentPayment").mockRejectedValue(UNKNOWN);
  vi.spyOn(identityClient, "payFragments").mockResolvedValue({
    state: "delivered",
    target: { kind: "pack", packId: "Welcome" },
  });

  const page = await mount(`/shop?chain=${GAME.chainId}&game=${GAME.gameId}&target=pack&pack=Welcome`);
  expect(page.querySelector('[data-direct-checkout="pack:Welcome"]')).not.toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).toBeNull();

  await press(page, FRAGMENTS_PAGE_WORDS.buyFragmentsInstead);
  expect(page.querySelector('[data-direct-checkout="pack:Welcome"]')).toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();

  await act(async () => page.querySelector<HTMLButtonElement>('[data-direct-buy="pack:Welcome"]')!.click());
  expect(page.querySelector('[data-direct-checkout="pack:Welcome"]')).not.toBeNull();
  await press(page, FRAGMENTS_PAGE_WORDS.pay(SHOP_PACK_PRICE_CENTS.Welcome));
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
  await settled(() => expect(page.querySelector('[data-fragments-delivered="pack"]')).not.toBeNull());

  await press(page, FRAGMENTS_PAGE_WORDS.backToShop);
  expect(page.querySelector('[data-direct-checkout="pack:Welcome"]')).toBeNull();
  expect(page.querySelector("[data-fragment-packs]")).not.toBeNull();
});
