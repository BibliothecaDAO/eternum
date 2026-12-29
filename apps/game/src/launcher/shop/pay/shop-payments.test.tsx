import { act, type ReactElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WalletPayNetwork, WalletPayToken } from "@realms-world/chain";
import {
  IdentityRequestError,
  SHOP_RELAY_REFUSALS,
  type LayerswapQuote,
  type ShopPaymentMethods,
  type WalletSource,
} from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";
import { SHOP_PACKS } from "@bibliothecadao/eternum/game-client";
import { buttonSaying, leaveLauncherPages, openLauncherPage, settled, waitingOn } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import {
  encodeErc20Transfer,
  ensureEvmChain,
  EvmChainRefusedError,
  evmHexChainId,
  type Eip1193Provider,
} from "@/shell/shop/evm-wallet";
import recordedSwaps from "../../../../../realms/server/fixtures/layerswap-swaps.json";
import { otherWalletChainsOf, shopRefusalOf } from "@/shell/shop/fragment-payment";
import { paidOrderOf, type DirectPurchaseTarget, type ShopOrder } from "@/shell/shop/fragments-route";
import { OtherWalletWindow } from "./other-wallet-window";
import { paymentStatusOf, reportPayment } from "@/shell/shop/payment-in-flight";
import { nonEmpty } from "@/testing/non-empty";
import StripeCheckout from "@/shell/shop/stripe-checkout";

const { privy, usePrivyWallets } = await vi.hoisted(async () => {
  const { create } = await import("zustand");
  return {
    privy: { connecting: null as unknown, opened: 0 },
    usePrivyWallets: create(() => ({ isOpen: false, approvedAreBack: true, connected: undefined as unknown })),
  };
});
vi.mock("@privy-io/react-auth", () => ({
  PrivyProvider: ({ children }: { children: ReactNode }) => children,
  useModalStatus: () => ({ isOpen: usePrivyWallets().isOpen }),
  usePrivy: () => ({ ready: true }),
  useWallets: () => ({ ready: usePrivyWallets().approvedAreBack }),
  useActiveWallet: () => ({ wallet: usePrivyWallets().connected }),
  useConnectWallet: () => ({
    connectWallet: () => {
      privy.opened += 1;
      if (privy.connecting) usePrivyWallets.setState({ connected: privy.connecting });
    },
  }),
}));
vi.mock("@privy-io/react-auth/solana", () => ({ toSolanaWalletConnectors: () => ({}) }));

const GAME = { chainId: "0x52", gameId: 7 };
const EVM_LORDS = "0x686f2404e77Ab0d9070a46cdfb0B7feCDD2318b0";
const EVM_TREASURY = "0x1111111111111111111111111111111111111111";
const EVM_PAYER = "0x2222222222222222222222222222222222222222";
const EVM_TX_HASH = `0x${"ab".repeat(32)}`;
const EVM_QUOTE_ID = "123e4567-e89b-12d3-a456-426614174000";
const EVM_QUOTE_MEMO = "123e4567e89b12d3a456426614174000";
const SOL_PAYER = "4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi";
const SOL_SIGNATURE = new Uint8Array(64).fill(9);

const EVM_FUNDED_READS: Readonly<Record<string, unknown>> = {
  eth_getBalance: `0x${(10n ** 18n).toString(16)}`,
  eth_call: `0x${(10n ** 20n).toString(16).padStart(64, "0")}`,
  eth_estimateGas: `0x${(21_000).toString(16)}`,
  eth_getBlockByNumber: { baseFeePerGas: `0x${(49n * 10n ** 9n).toString(16)}` },
  eth_gasPrice: `0x${(51n * 10n ** 9n).toString(16)}`,
};

const privyEthereumWallet = (provider: Eip1193Provider) => ({
  type: "ethereum",
  address: EVM_PAYER,
  meta: { name: "MetaMask" },
  getEthereumProvider: async () => provider,
});

const privySolanaWallet = (
  signAndSendTransaction: (input: { transaction: Uint8Array; chain: string }) => Promise<unknown>,
) => ({
  type: "solana",
  address: SOL_PAYER,
  meta: { name: "Phantom" },
  provider: { address: SOL_PAYER, signAndSendTransaction },
});

const render = async (node: ReactElement) => {
  const { page } = await openLauncherPage({ "/shop": node }, { at: "/shop" });
  return page;
};

const EveryOtherWallet = ({
  methods,
  order,
  onPaid,
}: Pick<Parameters<typeof OtherWalletWindow>[0], "methods" | "order" | "onPaid">) => {
  const solanaFirst = (privy.connecting as { type?: string } | null)?.type === "solana";
  return (
    <OtherWalletWindow
      chain={solanaFirst && otherWalletChainsOf(methods).solana ? "solana" : "ethereum"}
      game={GAME}
      methods={methods}
      order={order}
      onPaid={onPaid}
      onSwitch={() => {}}
      onClose={() => {}}
    />
  );
};

const LAYERSWAP_METHODS: ShopPaymentMethods = {
  starknet: true,
  evm: null,
  stripe: null,
  layerswap: { families: ["evm", "solana"], privyAppId: "privy-test-app" },
};

const LORDS_METHODS: ShopPaymentMethods = {
  ...LAYERSWAP_METHODS,
  evm: { chainId: 1, tokens: [{ key: "lords", symbol: "LORDS", decimals: 18 }], privyAppId: "privy-test-app" },
};

const EVM_ONLY_METHODS: ShopPaymentMethods = {
  ...LAYERSWAP_METHODS,
  layerswap: { families: ["evm"], privyAppId: "privy-test-app" },
};

const LORDS_UNITS = 5n * 10n ** 18n;

const lordsQuote = (order: ShopOrder = 1_000) => ({
  ...paidOrderOf(order),
  cents: 1_000,
  quote: {
    id: EVM_QUOTE_ID,
    rail: "evm" as const,
    chainId: 1,
    token: EVM_LORDS,
    treasury: EVM_TREASURY,
    symbol: "LORDS",
    decimals: 18,
    units: LORDS_UNITS.toString(),
    memo: EVM_QUOTE_MEMO,
    expiresAt: 9999999999,
  },
});

afterEach(async () => {
  usePrivyWallets.setState({ isOpen: false, approvedAreBack: true, connected: undefined });
  privy.opened = 0;
  localStorage.clear();
  await leaveLauncherPages();
  delete (window as { Stripe?: unknown }).Stripe;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("offers the other wallets' chains only through Layerswap, for the families it bridges", () => {
  expect(otherWalletChainsOf(undefined)).toEqual({ ethereum: false, solana: false });
  expect(otherWalletChainsOf({ ...LORDS_METHODS, layerswap: null })).toEqual({ ethereum: false, solana: false });
  expect(otherWalletChainsOf(LORDS_METHODS)).toEqual({ ethereum: true, solana: true });
  const solanaOnly = { ...LORDS_METHODS, layerswap: { families: ["solana" as const], privyAppId: "privy-test-app" } };
  expect(otherWalletChainsOf(solanaOnly)).toEqual({ ethereum: false, solana: true });
});

describe("Ethereum wallet calls", () => {
  it("encodes ERC-20 transfer(address,uint256) calldata with the trailing 16-byte quote UUID suffix", () => {
    const data = encodeErc20Transfer(EVM_TREASURY, 10_000_000n, EVM_QUOTE_MEMO);
    expect(data).toBe(`0xa9059cbb${"0".repeat(24)}${"1".repeat(40)}${"0".repeat(58)}989680${EVM_QUOTE_MEMO}`);
    expect(() => encodeErc20Transfer(EVM_TREASURY, 10_000_000n, "bad-memo")).toThrow(
      "Invalid EVM quote memo: bad-memo",
    );
  });

  it("requests wallet_switchEthereumChain to the configured chain (0x1 or 0xaa36a7) and refuses stuck chains", async () => {
    let chainId = "0x89";
    const request = vi.fn(async ({ method, params }: { method: string; params?: unknown[] }) => {
      if (method === "eth_chainId") return chainId;
      if (method === "wallet_switchEthereumChain") {
        chainId = (params?.[0] as { chainId: string }).chainId;
        return null;
      }
      return null;
    });
    await expect(ensureEvmChain({ request }, 1)).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: evmHexChainId(1) }],
    });

    await expect(ensureEvmChain({ request }, 11155111)).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: evmHexChainId(11155111) }],
    });

    const stuckProvider: Eip1193Provider = {
      request: vi.fn(async ({ method }) => {
        if (method === "eth_chainId") return "0x89";
        return null;
      }),
    };
    await expect(ensureEvmChain(stuckProvider, 1)).rejects.toBeInstanceOf(EvmChainRefusedError);
    await expect(ensureEvmChain(stuckProvider, 11155111)).rejects.toBeInstanceOf(EvmChainRefusedError);
  });

  it.each([360, 1440])("gives the wallet picker the desktop panel until dismissal at %i px", async (width) => {
    privy.connecting = null;
    usePrivyWallets.setState({ isOpen: true });
    const { page } = await openLauncherPage(
      { "/shop": <EveryOtherWallet methods={LORDS_METHODS} order={1_000} onPaid={() => {}} /> },
      { at: "/shop", width },
    );
    expect(Boolean(buttonSaying(page, words.fragmentsPage.chooseWallet))).toBe(width === 360);
    await act(async () => usePrivyWallets.setState({ isOpen: false }));
    expect(buttonSaying(page, words.fragmentsPage.chooseWallet)).toBeDefined();
    expect(privy.opened).toBe(1);
  });

  it("opens the wallet picker at once, with no Choose wallet press, and stays on Choose wallet sending nothing while the player closes it without connecting a wallet", async () => {
    privy.connecting = null;
    usePrivyWallets.setState({ approvedAreBack: false });
    const quoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockResolvedValue(lordsQuote());
    const listed = vi.spyOn(identityClient, "walletSources");
    const host = await render(<EveryOtherWallet methods={LORDS_METHODS} order={1_000} onPaid={() => {}} />);
    expect(privy.opened).toBe(1);
    expect(buttonSaying(host, words.fragmentsPage.chooseWallet)).toBeDefined();
    expect([listed.mock.calls, quoteSpy.mock.calls]).toEqual([[], []]);
  });
});

describe("Stripe Payment Element checkout", () => {
  it("creates a Stripe intent via identityClient, mounts Payment Element with server publishableKey, and hands off to server polling", async () => {
    const mount = vi.fn();
    const unmount = vi.fn();
    const confirmPayment = vi.fn(async () => ({ paymentIntent: { id: "pi_123", status: "succeeded" } }));
    const stripeCtor = vi.fn(() => ({
      elements: vi.fn(() => ({ create: vi.fn(() => ({ mount, unmount })) })),
      confirmPayment,
    }));
    (window as { Stripe?: unknown }).Stripe = stripeCtor;

    const intentSpy = vi.spyOn(identityClient, "createStripeIntent").mockResolvedValue({
      intentId: "pi_123",
      clientSecret: "pi_123_secret_abc",
      fragments: 1_000,
      cents: 1_000,
    });

    const onPaid = vi.fn();
    const host = await render(
      <StripeCheckout
        onClose={() => {}}
        game={GAME}
        order={1_000}
        publishableKey="pk_live_from_server"
        onPaid={onPaid}
        onCancel={() => {}}
      />,
    );

    await settled(() => expect(mount).toHaveBeenCalledOnce());
    expect(intentSpy).toHaveBeenCalledWith({ chainId: GAME.chainId, gameId: GAME.gameId, fragments: 1_000 });
    expect(stripeCtor).toHaveBeenCalledWith("pk_live_from_server");
    expect(host.querySelector("[data-stripe-element]")).not.toBeNull();

    await act(async () => {
      host.querySelector<HTMLFormElement>("[data-stripe-checkout]")!.requestSubmit();
    });
    await settled(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(confirmPayment).toHaveBeenCalledOnce();
    expect(onPaid).toHaveBeenCalledWith({
      quoteId: "pi_123",
      hash: "pi_123",
      fragments: 1_000,
      rail: "stripe",
      owner: null,
      nonce: null,
      expiresAt: null,
      at: expect.any(Number),
    });
  });

  it("passes DirectShopTarget for a Pack to Stripe and surfaces its 409 conflict notice", async () => {
    const intentSpy = vi
      .spyOn(identityClient, "createStripeIntent")
      .mockRejectedValueOnce(new IdentityRequestError(409, "pack_already_claimed"));

    const stripeHost = await render(
      <StripeCheckout
        onClose={() => {}}
        game={GAME}
        order={{ kind: "pack", packId: "Welcome" }}
        publishableKey="pk_live_from_server"
        onPaid={() => {}}
        onCancel={() => {}}
      />,
    );
    await settled(() => expect(stripeHost.textContent).toContain(words.fragmentsPage.refused.pack_already_claimed));
    expect(intentSpy).toHaveBeenCalledWith({
      chainId: GAME.chainId,
      gameId: GAME.gameId,
      target: { kind: "pack", packId: "Welcome" },
    });
    expect(stripeHost.textContent).toContain(words.shop.packs.Welcome);
    expect(stripeHost.textContent).toContain(words.fragmentsPage.price(SHOP_PACKS.Welcome.cents));
  });
});

describe("rail-aware payment delivery polling", () => {
  it("sends a sent payment's hash again with every read that finds its quote still awaiting one, each on its own rail", async () => {
    const starknetStatus = vi.spyOn(identityClient, "fragmentQuoteStatus");
    const starknetPay = vi.spyOn(identityClient, "payFragments");
    const externalStatus = vi
      .spyOn(identityClient, "externalQuoteStatus")
      .mockResolvedValueOnce({ state: "awaiting" })
      .mockResolvedValueOnce({ state: "delivered", fragments: 1_000 });
    const externalPay = vi
      .spyOn(identityClient, "payExternalPayment")
      .mockResolvedValueOnce({ state: "delivering" })
      .mockResolvedValueOnce({ state: "delivering" });
    const stripeStatus = vi
      .spyOn(identityClient, "stripePayment")
      .mockResolvedValueOnce({ state: "delivered", fragments: 1_000 });
    const evm = {
      quoteId: EVM_QUOTE_ID,
      rail: "evm" as const,
      fragments: 1_000,
      owner: null,
      nonce: null,
      hash: EVM_TX_HASH,
      expiresAt: 1,
      at: 1,
    };
    reportPayment(evm);
    await expect(paymentStatusOf(evm)).resolves.toEqual({ state: "delivering" });
    await expect(paymentStatusOf(evm)).resolves.toEqual({ state: "delivered", fragments: 1_000 });
    expect(externalPay.mock.calls).toEqual([
      [EVM_QUOTE_ID, EVM_TX_HASH],
      [EVM_QUOTE_ID, EVM_TX_HASH],
    ]);
    expect(externalStatus.mock.calls).toEqual([[EVM_QUOTE_ID], [EVM_QUOTE_ID]]);
    const stripe = { ...evm, quoteId: "pi_123", rail: "stripe" as const, hash: "pi_123", expiresAt: null };
    reportPayment(stripe);
    await expect(paymentStatusOf(stripe)).resolves.toEqual({ state: "delivered", fragments: 1_000 });
    expect(stripeStatus).toHaveBeenCalledWith("pi_123");
    expect(externalPay).toHaveBeenCalledTimes(2);
    expect(starknetStatus).not.toHaveBeenCalled();
    expect(starknetPay).not.toHaveBeenCalled();
  });

  it("maps every 409 shop relay refusal code in SHOP_RELAY_REFUSALS to SHOP_WORDS copy without raw codes or retry prompts", async () => {
    for (const code of nonEmpty(SHOP_RELAY_REFUSALS)) {
      const error = new IdentityRequestError(409, code);
      expect(shopRefusalOf(error), `missing refusal mapping for ${code}`).toBe(code);
      const copy = words.shop.refused[code];
      expect(words.fragmentsPage.refused[code]).toBe(copy);
      expect(copy).not.toContain(code);
      expect(copy.toLowerCase()).not.toContain("try again");
    }

    for (const code of ["already_credited", "game_ended", "game_not_found", "item_count_overflow"] as const) {
      vi.spyOn(identityClient, "createStripeIntent").mockRejectedValueOnce(new IdentityRequestError(409, code));
      const stripeHost = await render(
        <StripeCheckout
          onClose={() => {}}
          game={GAME}
          order={500}
          publishableKey="pk_live_from_server"
          onPaid={() => {}}
          onCancel={() => {}}
        />,
      );
      await settled(() => expect(stripeHost.textContent).toContain(words.shop.refused[code]));
      expect(stripeHost.textContent).not.toContain(code);
      expect(stripeHost.textContent).not.toContain(words.tryAgain);
    }
  });
});

const LAYERSWAP_QUOTE_ID = "323e4567-e89b-12d3-a456-426614174000";
const DEPOSIT_SIGNATURE = `0x${"5c".repeat(65)}`;

const BSC_USDT = "0x55d398326f99059ff775485246999027b3197955";
const LAYERSWAP_DEPOSIT_ADDRESS = "2c1d2a9e8f4b6b3e1c2d3f4a5b6c7d8e9f0a1b2c";
const BSC_USDT_SWAP = {
  data: {
    swap: { id: "swap-bsc-usdt" },
    deposit_actions: [
      {
        type: "transfer",
        network: { name: "BSC_MAINNET", chain_id: "56" },
        to_address: BSC_USDT,
        amount_in_base_units: "0",
        call_data: `0xa9059cbb${LAYERSWAP_DEPOSIT_ADDRESS.padStart(64, "0")}${(10n ** 18n).toString(16).padStart(64, "0")}`,
        token: { symbol: "USDT", contract: BSC_USDT, decimals: 18 },
        fee_token: { symbol: "BNB", contract: null, decimals: 18 },
      },
    ],
  },
};

const layerswapQuote = (recorded: { data: { swap: { id: string }; deposit_actions: unknown[] } }): LayerswapQuote => ({
  fragments: 1_000,
  cents: 1_000,
  quote: {
    id: LAYERSWAP_QUOTE_ID,
    rail: "layerswap",
    swapId: recorded.data.swap.id,
    source: { network: "BASE_MAINNET", token: "USDC" },
    receiveUnits: "9468510",
    depositActions: recorded.data.deposit_actions as LayerswapQuote["quote"]["depositActions"],
    expiresAt: 9999999999,
  },
});

const switchingProvider = (answers: Record<string, unknown>) => {
  const asked: { method: string; params?: unknown[] }[] = [];
  let chain = "0x1";
  const provider: Eip1193Provider = {
    request: async ({ method, params }) => {
      asked.push({ method, params });
      if (method === "eth_requestAccounts") return [EVM_PAYER];
      if (method === "eth_chainId") return chain;
      if (method === "wallet_switchEthereumChain") {
        chain = (params![0] as { chainId: string }).chainId;
        return null;
      }
      if (method in answers) return answers[method];
      throw new Error(`unexpected ${method}`);
    },
  };
  return { provider, asked };
};

const walletSource = (
  network: WalletPayNetwork,
  token: WalletPayToken,
  held = "100000000",
  decimals = 6,
): WalletSource => ({ rail: "layerswap", network, token, held, decimals, gasless: token === "USDC" });

const BASE_USDC = walletSource("BASE_MAINNET", "USDC", "12400000");
const ETHEREUM_LORDS = {
  rail: "evm",
  key: "lords",
  network: "ETHEREUM_MAINNET",
  token: "LORDS",
  held: (40n * 10n ** 18n).toString(),
  decimals: 18,
  gasless: false,
} as const satisfies WalletSource;

const said = words.fragmentsPage.walletPay;

const walletPay = (host: HTMLElement, cents = 1_000) => buttonSaying(host, words.fragmentsPage.pay(cents)) ?? null;

const walletRow = (host: HTMLElement, key: string) =>
  host.querySelector<HTMLButtonElement>(`[data-pay-token="${key}"]`);

const chosenTokens = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLElement>('[data-pay-token][aria-pressed="true"]')].map((row) => row.dataset.payToken);

const openWalletPay = async (
  wallet: unknown,
  sources: readonly WalletSource[],
  methods: ShopPaymentMethods = LAYERSWAP_METHODS,
  order: ShopOrder = 1_000,
) => {
  privy.connecting = wallet;
  const listed = vi.spyOn(identityClient, "walletSources").mockResolvedValue(sources);
  const onPaid = vi.fn();
  const host = await render(<EveryOtherWallet methods={methods} order={order} onPaid={onPaid} />);
  await settled(() => expect(waitingOn(host)).not.toContain(words.fragmentsPage.walletPending));
  return { host, onPaid, listed };
};

const payThroughLayerswap = async (wallet: unknown, source: WalletSource) => {
  const opened = await openWalletPay(wallet, [source]);
  await act(async () => walletPay(opened.host)!.click());
  return opened;
};

const layerswapPayment = (rail: "evm" | "solana") => ({
  quoteId: LAYERSWAP_QUOTE_ID,
  rail,
  fragments: 1_000,
  owner: null,
  nonce: null,
  hash: null,
  expiresAt: 9999999999,
  at: expect.any(Number),
});

const quotedFrom = (family: "evm" | "solana", sourceAddress: string, source: WalletSource) => ({
  chainId: GAME.chainId,
  gameId: GAME.gameId,
  fragments: 1_000,
  family,
  sourceAddress,
  source: { network: source.network, token: source.token },
});

describe("Pay from your wallet", () => {
  it("lists every token the shop says this wallet can pay with, with its balance, the first chosen, and pays LORDS on the direct rail when the player chooses it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const unanswered = Promise.withResolvers<never>();
    const quoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockReturnValue(unanswered.promise);
    const layerswapSpy = vi.spyOn(identityClient, "quoteLayerswapPayment");
    const { host, listed } = await openWalletPay(
      privyEthereumWallet(switchingProvider({}).provider),
      [BASE_USDC, ETHEREUM_LORDS],
      {
        ...LAYERSWAP_METHODS,
        evm: { chainId: 1, tokens: [{ key: "lords", symbol: "LORDS", decimals: 18 }], privyAppId: "privy-test-app" },
      },
    );

    expect(listed).toHaveBeenCalledWith({
      chainId: GAME.chainId,
      gameId: GAME.gameId,
      fragments: 1_000,
      family: "evm",
      sourceAddress: EVM_PAYER,
    });
    const rows = [...host.querySelectorAll("[data-pay-token]")].map((row) => row.textContent);
    expect(rows).toEqual([
      `${said.token("USDC", said.chains.BASE_MAINNET)}${said.balance("12.4")} · ${said.noFee}`,
      `${said.token("LORDS", said.chains.ETHEREUM_MAINNET)}${said.balance("40")}`,
    ]);
    expect(chosenTokens(host)).toEqual(["layerswap:BASE_MAINNET:USDC"]);

    await act(async () => walletRow(host, "evm:ETHEREUM_MAINNET:LORDS")!.click());
    expect(chosenTokens(host)).toEqual(["evm:ETHEREUM_MAINNET:LORDS"]);
    await act(async () => walletPay(host)!.click());
    expect(quoteSpy).toHaveBeenCalledWith(
      expect.objectContaining({ rail: "evm", token: "lords", networkChainId: 1, fragments: 1_000 }),
    );
    expect(layerswapSpy).not.toHaveBeenCalled();
    await act(async () => unanswered.reject(new Error("unanswered")));
  });

  it("holds every token and Pay while a payment is in flight, so one purchase never pays twice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const unanswered = Promise.withResolvers<never>();
    const quoteSpy = vi.spyOn(identityClient, "quoteLayerswapPayment").mockReturnValue(unanswered.promise);
    const usdt = walletSource("BSC_MAINNET", "USDT");
    const { host } = await openWalletPay(privyEthereumWallet(switchingProvider({}).provider), [BASE_USDC, usdt]);

    await act(async () => walletPay(host)!.click());
    const waiting = () => buttonSaying(host, words.wallet.checkWallet)!;
    await settled(() => expect(waiting().disabled).toBe(true));
    expect(walletRow(host, "layerswap:BSC_MAINNET:USDT")!.disabled).toBe(true);
    await act(async () => waiting().click());
    expect(quoteSpy).toHaveBeenCalledOnce();
    await act(async () => unanswered.reject(new Error("unanswered")));
    await settled(() => expect(walletPay(host)?.disabled).toBe(false));
  });

  it("asks nothing more of a wallet still asked when its window was closed and opened again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const unanswered = Promise.withResolvers<never>();
    const quoteSpy = vi.spyOn(identityClient, "quoteLayerswapPayment").mockReturnValue(unanswered.promise);
    const wallet = privyEthereumWallet(switchingProvider({}).provider);
    const first = await openWalletPay(wallet, [BASE_USDC]);
    await act(async () => walletPay(first.host)!.click());
    await settled(() => expect(quoteSpy).toHaveBeenCalledOnce());
    await leaveLauncherPages();

    const again = await openWalletPay(wallet, [BASE_USDC]);
    expect(walletPay(again.host)).toBeNull();
    expect(buttonSaying(again.host, words.wallet.checkWallet)?.disabled).toBe(true);
    expect(buttonSaying(again.host, said.switchWallet)?.disabled).toBe(true);
    await act(async () => unanswered.reject(new Error("declined")));
    await act(async () => walletPay(again.host)!.click());
    await settled(() => expect(quoteSpy).toHaveBeenCalledTimes(2));
  });

  it("says when the wallet holds no token that covers the price, and offers no Pay", async () => {
    const { host } = await openWalletPay(privyEthereumWallet(switchingProvider({}).provider), []);
    expect(host.textContent).toContain(said.nothingPayable(1_000));
    expect(walletPay(host)).toBeNull();
  });

  it("opens on the balances of a wallet that already approved the site, and opens the picker only on Switch wallet", async () => {
    localStorage.setItem("privy:privy-test-app:active-wallet-connection", JSON.stringify(`metamask:${EVM_PAYER}`));
    usePrivyWallets.setState({ approvedAreBack: false });
    const listed = vi.spyOn(identityClient, "walletSources").mockResolvedValue([BASE_USDC]);
    const host = await render(<EveryOtherWallet methods={LAYERSWAP_METHODS} order={1_000} onPaid={() => {}} />);
    expect(privy.opened).toBe(0);
    const approved = privyEthereumWallet(switchingProvider({}).provider);
    await act(async () => usePrivyWallets.setState({ isOpen: false, approvedAreBack: true, connected: approved }));
    await settled(() => expect(walletPay(host)).not.toBeNull());
    expect(privy.opened).toBe(0);

    privy.connecting = { ...approved, address: EVM_LORDS };
    const switchWallet = [...host.querySelectorAll("button")].find(
      (button) => button.textContent === said.switchWallet,
    )!;
    await act(async () => switchWallet.click());
    expect(privy.opened).toBe(1);
    expect(listed.mock.calls.map(([purchase]) => purchase.sourceAddress)).toEqual([EVM_PAYER, EVM_LORDS]);
  });

  it("opens the picker when the wallet that approved the site is of a family this shop does not take", async () => {
    usePrivyWallets.setState({ connected: { type: "solana", address: SOL_PAYER } });
    privy.connecting = null;
    const listed = vi.spyOn(identityClient, "walletSources");
    await render(<EveryOtherWallet methods={EVM_ONLY_METHODS} order={1_000} onPaid={() => {}} />);
    expect(privy.opened).toBe(1);
    expect(listed).not.toHaveBeenCalled();
  });

  it("says the balance could not be read, and reads it again on Try again", async () => {
    privy.connecting = privyEthereumWallet(switchingProvider({}).provider);
    const listed = vi
      .spyOn(identityClient, "walletSources")
      .mockRejectedValueOnce(new IdentityRequestError(503, "wallet_unread"))
      .mockResolvedValueOnce([BASE_USDC]);
    const host = await render(<EveryOtherWallet methods={LAYERSWAP_METHODS} order={1_000} onPaid={() => {}} />);
    await settled(() => expect(host.textContent).toContain(said.readFailed));
    const retry = [...host.querySelectorAll("button")].find((button) => button.textContent === words.tryAgain)!;
    await act(async () => retry.click());
    await settled(() => expect(walletPay(host)).not.toBeNull());
    expect(listed).toHaveBeenCalledTimes(2);
  });

  it("signs Layerswap's gasless USDC deposit on the swap's own chain and hands the signature to the shop, then waits for the swap", async () => {
    const quoteSpy = vi
      .spyOn(identityClient, "quoteLayerswapPayment")
      .mockResolvedValue(layerswapQuote(recordedSwaps.baseUsdcGasless));
    const authorizeSpy = vi.spyOn(identityClient, "authorizeLayerswapDeposit").mockResolvedValue({ state: "awaiting" });
    const wallet = switchingProvider({ eth_signTypedData_v4: DEPOSIT_SIGNATURE });
    const { onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider), BASE_USDC);

    await settled(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(quoteSpy).toHaveBeenCalledWith(quotedFrom("evm", EVM_PAYER, BASE_USDC));
    const action = recordedSwaps.baseUsdcGasless.data.deposit_actions[0]!;
    expect(wallet.asked).toContainEqual({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x2105" }] });
    expect(wallet.asked).toContainEqual({
      method: "eth_signTypedData_v4",
      params: [EVM_PAYER, JSON.stringify(action.typed_data)],
    });
    expect(wallet.asked.map(({ method }) => method)).not.toContain("eth_sendTransaction");
    expect(authorizeSpy).toHaveBeenCalledWith(LAYERSWAP_QUOTE_ID, DEPOSIT_SIGNATURE);
    expect(onPaid).toHaveBeenCalledWith(layerswapPayment("evm"));
  });

  it("sends Layerswap's ETH deposit as one transaction to its deposit address, carrying its call data", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockResolvedValue(layerswapQuote(recordedSwaps.arbitrumEth));
    const authorizeSpy = vi.spyOn(identityClient, "authorizeLayerswapDeposit");
    const wallet = switchingProvider({ ...EVM_FUNDED_READS, eth_sendTransaction: EVM_TX_HASH });
    const { onPaid } = await payThroughLayerswap(
      privyEthereumWallet(wallet.provider),
      walletSource("ARBITRUM_MAINNET", "ETH", (10n ** 18n).toString(), 18),
    );

    await settled(() => expect(onPaid).toHaveBeenCalledOnce());
    const action = recordedSwaps.arbitrumEth.data.deposit_actions[0]!;
    expect(wallet.asked).toContainEqual({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xa4b1" }] });
    expect(wallet.asked).toContainEqual({
      method: "eth_sendTransaction",
      params: [{ from: EVM_PAYER, to: action.to_address, value: "0x27ca57357c000", data: action.call_data }],
    });
    expect(authorizeSpy).not.toHaveBeenCalled();
    expect(onPaid).toHaveBeenCalledWith(layerswapPayment("evm"));
  });

  it("names the network fee an ETH deposit would leave unpaid and opens no wallet prompt", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockResolvedValue(layerswapQuote(recordedSwaps.arbitrumEth));
    const deposit = BigInt(recordedSwaps.arbitrumEth.data.deposit_actions[0]!.amount_in_base_units);
    const wallet = switchingProvider({
      ...EVM_FUNDED_READS,
      eth_getBalance: `0x${(deposit + 10n ** 15n).toString(16)}`,
      eth_sendTransaction: EVM_TX_HASH,
    });
    const { host, onPaid } = await payThroughLayerswap(
      privyEthereumWallet(wallet.provider),
      walletSource("ARBITRUM_MAINNET", "ETH", (10n ** 18n).toString(), 18),
    );

    await settled(() => expect(host.textContent).toContain(words.fragmentsPage.evmFeeShort("ETH", "0.0021", "0.001")));
    expect(wallet.asked.map(({ method }) => method)).not.toContain("eth_sendTransaction");
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("sends Layerswap's token deposit as the token transfer its call data carries, to the token's contract with no value, the chain's own coin paying the network fee", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockResolvedValue(layerswapQuote(BSC_USDT_SWAP));
    const wallet = switchingProvider({
      ...EVM_FUNDED_READS,
      eth_call: `0x${(2n * 10n ** 18n).toString(16).padStart(64, "0")}`,
      eth_sendTransaction: EVM_TX_HASH,
    });
    const { onPaid } = await payThroughLayerswap(
      privyEthereumWallet(wallet.provider),
      walletSource("BSC_MAINNET", "USDT"),
    );

    await settled(() => expect(onPaid).toHaveBeenCalledOnce());
    const action = BSC_USDT_SWAP.data.deposit_actions[0]!;
    expect(wallet.asked).toContainEqual({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x38" }] });
    expect(wallet.asked).toContainEqual({
      method: "eth_call",
      params: [{ to: BSC_USDT, data: `0x70a08231${EVM_PAYER.slice(2).toLowerCase().padStart(64, "0")}` }, "latest"],
    });
    expect(wallet.asked).toContainEqual({
      method: "eth_sendTransaction",
      params: [{ from: EVM_PAYER, to: BSC_USDT, value: "0x0", data: action.call_data }],
    });
    expect(onPaid).toHaveBeenCalledWith(layerswapPayment("evm"));
  });

  it("names a token deposit's network fee in the chain's own coin when the wallet holds too little of it, and opens no wallet prompt", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockResolvedValue(layerswapQuote(BSC_USDT_SWAP));
    const wallet = switchingProvider({
      ...EVM_FUNDED_READS,
      eth_call: `0x${(2n * 10n ** 18n).toString(16).padStart(64, "0")}`,
      eth_getBalance: `0x${(10n ** 15n).toString(16)}`,
      eth_sendTransaction: EVM_TX_HASH,
    });
    const { host, onPaid } = await payThroughLayerswap(
      privyEthereumWallet(wallet.provider),
      walletSource("BSC_MAINNET", "USDT"),
    );

    await settled(() => expect(host.textContent).toContain(words.fragmentsPage.evmFeeShort("BNB", "0.0021", "0.001")));
    expect(wallet.asked.map(({ method }) => method)).not.toContain("eth_sendTransaction");
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("has the Solana wallet sign and send Layerswap's own transaction, its one signature slot set ahead of the message", async () => {
    const quoteSpy = vi
      .spyOn(identityClient, "quoteLayerswapPayment")
      .mockResolvedValue(layerswapQuote(recordedSwaps.solanaSol));
    const signAndSend = vi.fn(async () => ({ signature: SOL_SIGNATURE }));
    const sol = walletSource("SOLANA_MAINNET", "SOL", "20000000", 9);
    const { onPaid } = await payThroughLayerswap(privySolanaWallet(signAndSend), sol);

    await settled(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(quoteSpy).toHaveBeenCalledWith(quotedFrom("solana", SOL_PAYER, sol));
    const recorded = Uint8Array.from(atob(recordedSwaps.solanaSol.data.deposit_actions[0]!.call_data), (char) =>
      char.charCodeAt(0),
    );
    const message = recorded.subarray(1);
    expect(recorded[0]).toBe(0);
    expect(signAndSend).toHaveBeenCalledWith({
      transaction: Uint8Array.from([1, ...new Uint8Array(64), ...message]),
      chain: "solana:mainnet",
    });
    expect(onPaid).toHaveBeenCalledWith(layerswapPayment("solana"));
  });

  it("reads the wallet again when the chosen token no longer covers the price, and opens no wallet prompt", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockRejectedValue(new IdentityRequestError(409, "wallet_short"));
    const wallet = switchingProvider({});
    const { host, onPaid, listed } = await openWalletPay(privyEthereumWallet(wallet.provider), [BASE_USDC]);
    listed.mockResolvedValueOnce([]);
    await act(async () => walletPay(host)!.click());

    await settled(() => expect(host.textContent).toContain(said.nothingPayable(1_000)));
    expect(listed).toHaveBeenCalledTimes(2);
    expect(wallet.asked).toEqual([]);
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("says the payment was canceled in the wallet when the player declines it, and nothing else", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockResolvedValue(layerswapQuote(recordedSwaps.baseUsdcGasless));
    const wallet = switchingProvider({});
    wallet.provider.request = async ({ method }) => {
      if (method === "eth_requestAccounts") return [EVM_PAYER];
      if (method === "eth_chainId") return "0x2105";
      throw Object.assign(new Error("User rejected the request."), { code: 4001 });
    };
    const { host, onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider), BASE_USDC);

    await settled(() => expect(host.textContent).toContain(said.declined));
    expect(host.textContent).not.toContain(said.priceFailed);
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("says the wallet did not send the payment, not that the price failed, when the wallet fails after the quote", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockResolvedValue(layerswapQuote(recordedSwaps.arbitrumEth));
    const wallet = switchingProvider({ ...EVM_FUNDED_READS });
    const { host, onPaid } = await payThroughLayerswap(
      privyEthereumWallet(wallet.provider),
      walletSource("ARBITRUM_MAINNET", "ETH", (10n ** 18n).toString(), 18),
    );

    await settled(() => expect(host.textContent).toContain(words.fragmentsPage.checkoutFailed.wallet));
    expect(host.textContent).not.toContain(said.priceFailed);
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("says the shop sells nothing in this game, not that the price failed, when the shop refuses the game", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockRejectedValue(
      new IdentityRequestError(404, "no_shop_outside_a_frontier_game"),
    );
    const wallet = switchingProvider({});
    const { host, onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider), BASE_USDC);

    await settled(() =>
      expect(host.textContent).toContain(words.fragmentsPage.refused.no_shop_outside_a_frontier_game),
    );
    expect(host.textContent).not.toContain(said.priceFailed);
    expect(wallet.asked).toEqual([]);
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("pays a Pack in LORDS on the direct rail: the quote's LORDS sent to the treasury with its memo, and the payment handed on with its Pack", async () => {
    const target: DirectPurchaseTarget = { kind: "pack", packId: "FillRelics10" };
    const quoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockResolvedValue(lordsQuote(target));
    const wallet = switchingProvider({ ...EVM_FUNDED_READS, eth_sendTransaction: EVM_TX_HASH });
    const { host, onPaid, listed } = await openWalletPay(
      privyEthereumWallet(wallet.provider),
      [ETHEREUM_LORDS],
      LORDS_METHODS,
      target,
    );
    await act(async () => walletPay(host, SHOP_PACKS.FillRelics10.cents)!.click());

    await settled(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(listed).toHaveBeenCalledWith(expect.objectContaining({ target, family: "evm", sourceAddress: EVM_PAYER }));
    expect(quoteSpy).toHaveBeenCalledWith({
      chainId: GAME.chainId,
      gameId: GAME.gameId,
      target,
      rail: "evm",
      token: "lords",
      networkChainId: 1,
    });
    expect(wallet.asked.find(({ method }) => method === "eth_sendTransaction")?.params).toEqual([
      {
        from: EVM_PAYER,
        to: EVM_LORDS,
        data: encodeErc20Transfer(EVM_TREASURY, LORDS_UNITS, EVM_QUOTE_MEMO),
        value: "0x0",
      },
    ]);
    expect(onPaid).toHaveBeenCalledWith({
      quoteId: EVM_QUOTE_ID,
      hash: EVM_TX_HASH,
      fragments: 0,
      target,
      rail: "evm",
      owner: null,
      nonce: null,
      expiresAt: 9999999999,
      at: expect.any(Number),
    });
  });

  const payLords = async (reads: Readonly<Record<string, unknown>>, quoteError: unknown = null) => {
    const asked: string[] = [];
    const provider: Eip1193Provider = {
      request: async ({ method }) => {
        asked.push(method);
        if (method === "eth_requestAccounts") return [EVM_PAYER];
        if (method === "eth_chainId") return "0x1";
        const answer = reads[method];
        if (typeof answer === "function") return answer();
        if (method in reads) return answer;
        if (method === "eth_sendTransaction") return EVM_TX_HASH;
        return Promise.reject(Object.assign(new Error("Method not supported"), { code: -32601 }));
      },
    };
    const quoting = vi.spyOn(identityClient, "quoteExternalPayment");
    if (quoteError) quoting.mockRejectedValue(quoteError);
    else quoting.mockResolvedValue(lordsQuote());
    const opened = await openWalletPay(privyEthereumWallet(provider), [ETHEREUM_LORDS], LORDS_METHODS);
    await act(async () => walletPay(opened.host)!.click());
    return { ...opened, asked };
  };

  it.each([
    { account: "an account upgraded to a smart account by EIP-7702", code: `0xef0100${"63".repeat(20)}` },
    { account: "a contract wallet", code: "0x6080604052" },
  ])("sends LORDS from $account without reading its code: the server's verification decides", async ({ code }) => {
    const { onPaid, asked } = await payLords({ ...EVM_FUNDED_READS, eth_getCode: code });
    await settled(() => expect(onPaid).toHaveBeenCalledOnce());
    expect([asked.includes("eth_getCode"), asked.includes("eth_sendTransaction")]).toEqual([false, true]);
  });

  it.each([
    {
      shortOf: "LORDS for the payment",
      reads: { ...EVM_FUNDED_READS, eth_call: `0x${(4n * 10n ** 18n).toString(16).padStart(64, "0")}` },
      line: words.fragmentsPage.evmPaymentShort("LORDS", "5", "4"),
    },
    {
      shortOf: "ETH for the network fee",
      reads: { ...EVM_FUNDED_READS, eth_getBalance: `0x${(10n ** 15n).toString(16)}` },
      line: words.fragmentsPage.evmFeeShort("ETH", "0.0021", "0.001"),
    },
  ])("names what the wallet lacks and opens no wallet prompt when it is short of $shortOf", async ({ reads, line }) => {
    const { host, onPaid, asked } = await payLords(reads);
    await settled(() => expect(host.textContent).toContain(line));
    expect([asked.includes("eth_sendTransaction"), onPaid.mock.calls]).toEqual([false, []]);
  });

  it.each([
    {
      read: "the gas estimate",
      reads: { ...EVM_FUNDED_READS, eth_estimateGas: () => Promise.reject(new Error("no")) },
    },
    { read: "the gas price", reads: { ...EVM_FUNDED_READS, eth_gasPrice: () => Promise.reject(new Error("no")) } },
    { read: "the token balance", reads: { ...EVM_FUNDED_READS, eth_call: () => Promise.reject(new Error("no")) } },
    { read: "the ETH balance as a number", reads: { ...EVM_FUNDED_READS, eth_getBalance: 10 ** 18 } },
  ])("opens the wallet when the wallet's provider cannot answer $read", async ({ reads }) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { onPaid, asked } = await payLords(reads);
    await settled(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(asked).toContain("eth_sendTransaction");
  });

  it("opens the wallet when the wallet's provider never answers a balance read", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { onPaid, asked } = await payLords({ ...EVM_FUNDED_READS, eth_getBalance: () => new Promise(() => {}) });
      await act(async () => vi.advanceTimersByTimeAsync(5_000));
      await settled(() => expect(onPaid).toHaveBeenCalledOnce());
      expect(asked).toContain("eth_sendTransaction");
    } finally {
      vi.useRealTimers();
    }
  });

  it("says the price could not be read, and opens no wallet prompt, when the direct rail's quote fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { host, onPaid, asked } = await payLords(
      EVM_FUNDED_READS,
      new IdentityRequestError(503, "price_unavailable"),
    );
    await settled(() => expect(host.textContent).toContain(said.priceFailed));
    expect([asked.includes("eth_sendTransaction"), onPaid.mock.calls]).toEqual([false, []]);
  });
});
