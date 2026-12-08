import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EVM_NATIVE_TOKEN,
  isTestnetEvmPaymentChain,
  isTestnetSolanaPaymentCluster,
  SOLANA_NATIVE_TOKEN,
} from "@realms-world/chain";
import {
  IdentityRequestError,
  SHOP_RELAY_REFUSALS,
  type LayerswapQuote,
  type ShopPaymentMethods,
} from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";
import { SEAL_PRICE_CENTS, SHOP_PACK_PRICE_CENTS } from "@bibliothecadao/eternum/game-client";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { FRAGMENTS_PAGE_WORDS, SHOP_WORDS, TRY_AGAIN } from "@/ui/design-system/kit/words";

import {
  encodeErc20Transfer,
  ensureEvmChain,
  EvmChainRefusedError,
  evmHexChainId,
  type Eip1193Provider,
} from "./evm-wallet";
import recordedSwaps from "../../../../realms/server/fixtures/layerswap-swaps.json";
import { availableMethods, otherWalletChainsOf, shopRefusalOf } from "./fragment-payment";
import OtherWalletCheckout from "./other-wallet-checkout";
import { paymentStatusOf, reportPayment } from "./payment-in-flight";
import {
  buildSolanaPaymentTransaction,
  decodeBase58,
  deriveAssociatedTokenAddress,
  encodeBase58,
  encodeSplTransferCheckedData,
  SOLANA_WALLET_CHAINS,
  SPL_MEMO_PROGRAM_ID,
  SPL_TOKEN_PROGRAM_ID,
} from "./solana-wallet";
import StripeCheckout from "./stripe-checkout";

const privy = vi.hoisted(() => ({
  connecting: null as unknown,
}));
vi.mock("@privy-io/react-auth", () => ({
  PrivyProvider: ({ children }: { children: ReactNode }) => children,
  useConnectWallet: (callbacks?: { onSuccess?: (params: { wallet: unknown }) => void }) => ({
    connectWallet: () => {
      if (privy.connecting) callbacks?.onSuccess?.({ wallet: privy.connecting });
    },
  }),
}));
vi.mock("@privy-io/react-auth/solana", () => ({ toSolanaWalletConnectors: () => ({}) }));

const GAME = { chainId: "0x52", gameId: 7 };
const EVM_TOKENS = [
  { key: "usdc", symbol: "USDC", decimals: 6 },
  { key: "eth", symbol: "ETH", decimals: 18 },
] as const;
const SOL_TOKENS = [
  { key: "usdc", symbol: "USDC", decimals: 6 },
  { key: "sol", symbol: "SOL", decimals: 9 },
] as const;
const EVM_USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const EVM_TREASURY = "0x1111111111111111111111111111111111111111";
const EVM_PAYER = "0x2222222222222222222222222222222222222222";
const EVM_TX_HASH = `0x${"ab".repeat(32)}`;
const EVM_QUOTE_ID = "123e4567-e89b-12d3-a456-426614174000";
const EVM_QUOTE_MEMO = "123e4567e89b12d3a456426614174000";
const SOL_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOL_TREASURY = "9JKLWyKA3FrTae4wRcaSK6TDu8n1GNdhJSjpBAPrcpNQ";
const SOL_TREASURY_ATA = "DdNBfMPBox3D6WCwjzahYDKBoD8ZYvHPgBLBkJSC5VW2";
const SOL_PAYER = encodeBase58(new Uint8Array(32).fill(1));
const SOL_BLOCKHASH = encodeBase58(new Uint8Array(32).fill(5));
const SOL_SIGNATURE = new Uint8Array(64).fill(9);

const evmQuote = (id: string, expiresAt = 9999999999) => ({
  fragments: 1_000,
  cents: 1_000,
  quote: {
    id,
    rail: "evm" as const,
    chainId: 1,
    token: EVM_USDC,
    treasury: EVM_TREASURY,
    symbol: "USDC",
    decimals: 6,
    units: "10000000",
    memo: EVM_QUOTE_MEMO,
    recentBlockhash: null,
    expiresAt,
  },
});

const EVM_FUNDED_READS: Readonly<Record<string, unknown>> = {
  eth_getBalance: `0x${(10n ** 18n).toString(16)}`,
  eth_call: `0x${(10n ** 12n).toString(16).padStart(64, "0")}`,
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

const readShortVec = (bytes: Uint8Array, start: number): { value: number; next: number } => {
  let value = 0;
  let shift = 0;
  let offset = start;
  for (;;) {
    const byte = bytes[offset]!;
    offset += 1;
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, next: offset };
    shift += 7;
  }
};

const parseLegacySolanaTx = (bytes: Uint8Array) => {
  const sigCount = readShortVec(bytes, 0);
  let offset = sigCount.next + sigCount.value * 64;
  const header = {
    numRequiredSignatures: bytes[offset]!,
    numReadonlySigned: bytes[offset + 1]!,
    numReadonlyUnsigned: bytes[offset + 2]!,
  };
  offset += 3;
  const keyCount = readShortVec(bytes, offset);
  offset = keyCount.next;
  const accountKeys: string[] = [];
  for (let i = 0; i < keyCount.value; i += 1) {
    accountKeys.push(encodeBase58(bytes.slice(offset, offset + 32)));
    offset += 32;
  }
  const recentBlockhash = encodeBase58(bytes.slice(offset, offset + 32));
  offset += 32;
  const ixCount = readShortVec(bytes, offset);
  offset = ixCount.next;
  const instructions: { programId: string; accounts: string[]; data: Uint8Array }[] = [];
  for (let i = 0; i < ixCount.value; i += 1) {
    const programId = accountKeys[bytes[offset]!]!;
    offset += 1;
    const acctLen = readShortVec(bytes, offset);
    offset = acctLen.next;
    const accounts: string[] = [];
    for (let j = 0; j < acctLen.value; j += 1) {
      accounts.push(accountKeys[bytes[offset + j]!]!);
    }
    offset += acctLen.value;
    const dataLen = readShortVec(bytes, offset);
    offset = dataLen.next;
    const data = bytes.slice(offset, offset + dataLen.value);
    offset += dataLen.value;
    instructions.push({ programId, accounts, data });
  }
  return { signatureSlots: sigCount.value, header, accountKeys, recentBlockhash, instructions, byteLength: offset };
};

const unmounts: (() => Promise<void>)[] = [];

const render = async (node: ReactNode) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(node));
  unmounts.push(async () => {
    await act(async () => root.unmount());
    host.remove();
  });
  return host;
};

const connected = async (node: ReactNode) => {
  const host = await render(node);
  const choose = [...host.querySelectorAll("button")].find(
    (button) => button.textContent === FRAGMENTS_PAGE_WORDS.chooseWallet,
  );
  await act(async () => choose?.click());
  return host;
};

const LAYERSWAP_METHODS: ShopPaymentMethods = {
  starknet: true,
  evm: null,
  solana: null,
  stripe: null,
  layerswap: { families: ["evm", "solana"], privyAppId: "privy-test-app" },
};

const evmMethods = (chainId: 1 | 11155111): ShopPaymentMethods => ({
  starknet: true,
  evm: { chainId, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
  solana: null,
  stripe: null,  layerswap: null,
});

const solanaMethods = (cluster: "mainnet-beta" | "devnet"): ShopPaymentMethods => ({
  starknet: true,
  evm: null,
  solana: { cluster, tokens: SOL_TOKENS, privyAppId: "privy-test-app" },
  stripe: null,  layerswap: null,
});

afterEach(async () => {
  for (const unmount of unmounts.splice(0)) await unmount();
  delete (window as { Stripe?: unknown }).Stripe;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("available payment methods", () => {
  it("lists card, Starknet and one other wallet for configured mainnet or testnet chains, and refuses unsupported chains or clusters", () => {
    const prodEnabled: ShopPaymentMethods = {
      starknet: true,
      evm: { chainId: 1, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
      solana: { cluster: "mainnet-beta", tokens: SOL_TOKENS, privyAppId: "privy-test-app" },
      stripe: { publishableKey: "pk_test_123" },
      layerswap: null,
    };
    expect(availableMethods(prodEnabled)).toEqual(["stripe", "starknet", "wallet"]);
    expect(availableMethods(undefined)).toEqual(["starknet"]);

    const devEnabled: ShopPaymentMethods = {
      starknet: true,
      evm: { chainId: 11155111, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
      solana: { cluster: "devnet", tokens: SOL_TOKENS, privyAppId: "privy-test-app" },
      stripe: null,
      layerswap: null,
    };
    expect(availableMethods(devEnabled)).toEqual(["starknet", "wallet"]);

    const wrongChain: ShopPaymentMethods = {
      starknet: true,
      evm: { chainId: 8453 as 1, tokens: EVM_TOKENS, privyAppId: "privy-test-app" },
      solana: { cluster: "testnet" as "devnet", tokens: SOL_TOKENS, privyAppId: "privy-test-app" },
      stripe: null,
      layerswap: null,
    };
    expect(availableMethods(wrongChain)).toEqual(["starknet"]);
    expect(availableMethods(LAYERSWAP_METHODS)).toEqual(["starknet", "wallet"]);

    const layerswapUp: ShopPaymentMethods = {
      starknet: true,
      evm: { chainId: 1, tokens: [{ key: "lords", symbol: "LORDS", decimals: 18 }], privyAppId: "privy-test-app" },
      solana: null,
      stripe: null,
      layerswap: { families: ["evm", "solana"], privyAppId: "privy-test-app" },
    };
    expect(otherWalletChainsOf(layerswapUp)).toEqual({ ethereum: true, solana: true });
    const solanaOnly = { families: ["solana" as const], privyAppId: "privy-test-app" };
    const solanaThroughLayerswap = { ...layerswapUp, evm: null, layerswap: solanaOnly };
    expect(availableMethods(solanaThroughLayerswap)).toEqual(["starknet", "wallet"]);
    expect(otherWalletChainsOf(solanaThroughLayerswap)).toEqual({ ethereum: false, solana: true });
  });
});

describe("EVM USDC checkout", () => {
  it("encodes ERC-20 transfer(address,uint256) calldata with the trailing 16-byte quote UUID suffix", () => {
    const data = encodeErc20Transfer(EVM_TREASURY, 10_000_000n, EVM_QUOTE_MEMO);
    expect(data).toBe(`0xa9059cbb${"0".repeat(24)}${"1".repeat(40)}${"0".repeat(58)}989680${EVM_QUOTE_MEMO}`);
    expect(() => encodeErc20Transfer(EVM_TREASURY, 10_000_000n, "bad-memo")).toThrow();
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

  it.each([
    { chainId: 1 as const, token: EVM_USDC },
    { chainId: 11155111 as const, token: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" },
  ])(
    "connects a wallet through Privy, switches to chain $chainId, sends USDC transfer with quote memo, and leaves the claim to the shop's follow-up",
    async ({ chainId: targetChainId, token }) => {
      const requests: { method: string; params?: unknown[] }[] = [];
      let chainId = "0x89";
      const provider: Eip1193Provider = {
        request: vi.fn(async (args) => {
          requests.push(args);
          if (args.method === "eth_requestAccounts") return [EVM_PAYER];
          if (args.method === "eth_chainId") return chainId;
          if (args.method === "wallet_switchEthereumChain") {
            chainId = (args.params?.[0] as { chainId: string }).chainId;
            return null;
          }
          if (args.method in EVM_FUNDED_READS) return EVM_FUNDED_READS[args.method];
          if (args.method === "eth_sendTransaction") return EVM_TX_HASH;
          return null;
        }),
      };

      privy.connecting = privyEthereumWallet(provider);

      const quoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockResolvedValue({
        fragments: 1_000,
        cents: 1_000,
        quote: {
          id: EVM_QUOTE_ID,
          rail: "evm",
          chainId: targetChainId,
          token,
          treasury: EVM_TREASURY,
          symbol: "USDC",
          decimals: 6,
          units: "10000000",
          memo: EVM_QUOTE_MEMO,
          recentBlockhash: null,
          expiresAt: 9999999999,
        },
      });
      const paySpy = vi
        .spyOn(identityClient, "payExternalPayment")
        .mockResolvedValue({ state: "delivering", fragments: 1_000 });

      const onPaid = vi.fn();
      const host = await connected(
        <OtherWalletCheckout
          game={GAME}
          methods={evmMethods(targetChainId)}
          fragments={1_000}
          onPaid={onPaid}
          onCancel={() => {}}
        />,
      );
      expect(host.textContent).toContain(FRAGMENTS_PAGE_WORDS.evmHeading(isTestnetEvmPaymentChain(targetChainId)));
      const payButton = [...host.querySelectorAll("button")].find((button) =>
        button.textContent?.includes(FRAGMENTS_PAGE_WORDS.payIn(1_000, "USDC")),
      )!;
      await act(async () => payButton.click());
      await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());

      expect(quoteSpy).toHaveBeenCalledWith({
        chainId: GAME.chainId,
        gameId: GAME.gameId,
        fragments: 1_000,
        rail: "evm",
        token: "usdc",
        networkChainId: targetChainId,
      });
      expect(requests.find((call) => call.method === "wallet_switchEthereumChain")?.params).toEqual([
        { chainId: evmHexChainId(targetChainId) },
      ]);
      expect(requests.find((call) => call.method === "eth_sendTransaction")?.params).toEqual([
        {
          from: EVM_PAYER,
          to: token,
          data: encodeErc20Transfer(EVM_TREASURY, 10_000_000n, EVM_QUOTE_MEMO),
          value: "0x0",
        },
      ]);
      expect(paySpy).not.toHaveBeenCalled();
      expect(onPaid).toHaveBeenCalledWith({
        quoteId: EVM_QUOTE_ID,
        hash: EVM_TX_HASH,
        fragments: 1_000,
        rail: "evm",
        owner: null,
        nonce: null,
        expiresAt: 9999999999,
        at: expect.any(Number),
      });
    },
  );

  it("opens the wallet picker on Choose wallet, and stays there sending nothing while the player closes it without connecting a wallet", async () => {
    privy.connecting = privyEthereumWallet(switchingProvider({}).provider);
    const quoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockResolvedValue(evmQuote(EVM_QUOTE_ID));
    const lords = { key: "lords", symbol: "LORDS", decimals: 18 } as const;
    const checkout = (directEvm?: { chainId: 1; tokens: readonly (typeof lords)[] }) =>
      connected(
        <OtherWalletCheckout
          game={GAME}
          methods={{ ...LAYERSWAP_METHODS, evm: directEvm ? { ...directEvm, privyAppId: "privy-test-app" } : null }}
          fragments={1_000}
          onPaid={() => {}}
          onCancel={() => {}}
        />,
      );

    const layerswapAlone = await checkout();
    expect(layerswapAlone.querySelector("[data-external-pay]")).toBeNull();

    const host = await checkout({ chainId: 1, tokens: [lords] });
    expect(layerswapPay(host)).toBeDefined();
    expect(host.querySelector("[data-layerswap-checkout] [data-evm-checkout]")).not.toBeNull();
    expect(
      [...host.querySelectorAll("[data-external-pay]")].map((node) => node.getAttribute("data-external-pay")),
    ).toEqual(["lords"]);
    await act(async () => (host.querySelector('[data-external-pay="lords"]') as HTMLButtonElement).click());
    expect(quoteSpy).toHaveBeenCalledWith(
      expect.objectContaining({ rail: "evm", token: "lords", networkChainId: 1, fragments: 1_000 }),
    );
  });

  it("holds the direct Ethereum rail's Pay while Layerswap's payment is in flight, with one wallet line for both, so one purchase never pays twice", async () => {
    privy.connecting = privyEthereumWallet(switchingProvider({}).provider);
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockReturnValue(new Promise(() => {}));
    const directQuote = vi.spyOn(identityClient, "quoteExternalPayment").mockRejectedValue(new Error("quote down"));
    const host = await connected(
      <OtherWalletCheckout
        game={GAME}
        methods={{
          ...LAYERSWAP_METHODS,
          evm: { chainId: 1, tokens: [{ key: "lords", symbol: "LORDS", decimals: 18 }], privyAppId: "privy-test-app" },
        }}
        fragments={1_000}
        onPaid={() => {}}
        onCancel={() => {}}
      />,
    );
    const lords = host.querySelector<HTMLButtonElement>('[data-external-pay="lords"]')!;
    await act(async () => lords.click());
    await vi.waitFor(() => expect(directQuote).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(lords.disabled).toBe(false));

    await act(async () => layerswapPay(host)!.click());
    await vi.waitFor(() => expect(lords.disabled).toBe(true));
    expect(host.querySelectorAll("[data-paying-from]")).toHaveLength(1);
    await act(async () => lords.click());
    expect(directQuote).toHaveBeenCalledOnce();
  });

  it("signs Layerswap's gasless USDC deposit on the swap's own chain and hands the signature to the shop, then waits for the swap", async () => {
    const quoteSpy = vi
      .spyOn(identityClient, "quoteLayerswapPayment")
      .mockResolvedValue(layerswapQuote(recordedSwaps.baseUsdcGasless));
    const authorizeSpy = vi.spyOn(identityClient, "authorizeLayerswapDeposit").mockResolvedValue({ state: "awaiting" });
    const wallet = switchingProvider({ eth_signTypedData_v4: DEPOSIT_SIGNATURE });
    const { onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider));

    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(quoteSpy).toHaveBeenCalledWith({
      chainId: GAME.chainId,
      gameId: GAME.gameId,
      fragments: 1_000,
      family: "evm",
      sourceAddress: EVM_PAYER,
    });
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
    const { onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider));

    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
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
    const { host, onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider));

    await vi.waitFor(() =>
      expect(host.textContent).toContain(FRAGMENTS_PAGE_WORDS.evmFeeShort("ETH", "0.0021", "0.001")),
    );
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
    const { onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider), "evm");

    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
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
    const { host, onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider), "evm");

    await vi.waitFor(() =>
      expect(host.textContent).toContain(FRAGMENTS_PAGE_WORDS.evmFeeShort("BNB", "0.0021", "0.001")),
    );
    expect(wallet.asked.map(({ method }) => method)).not.toContain("eth_sendTransaction");
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("has the Solana wallet sign and send Layerswap's own transaction, its one signature slot set ahead of the message", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockResolvedValue(layerswapQuote(recordedSwaps.solanaSol));
    const signAndSend = vi.fn(async () => ({ signature: SOL_SIGNATURE }));
    const { onPaid } = await payThroughLayerswap(privySolanaWallet(signAndSend));

    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
    const recorded = Uint8Array.from(atob(recordedSwaps.solanaSol.data.deposit_actions[0]!.call_data), (char) =>
      char.charCodeAt(0),
    );
    const message = recorded.subarray(1);
    expect(recorded[0]).toBe(0);
    expect(signAndSend).toHaveBeenCalledWith({
      transaction: Uint8Array.from([1, ...new Uint8Array(64), ...message]),
      chain: SOLANA_WALLET_CHAINS["mainnet-beta"],
    });
    expect(onPaid).toHaveBeenCalledWith(layerswapPayment("solana"));
  });

  it("tells the player their wallet holds too little and opens no wallet prompt", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockRejectedValue(new IdentityRequestError(409, "wallet_short"));
    const wallet = switchingProvider({});
    const { host, onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider));

    await vi.waitFor(() =>
      expect(host.textContent).toContain(FRAGMENTS_PAGE_WORDS.tooLittle(1_000, ["USDC", "USDT", "ETH"])),
    );
    expect(wallet.asked).toEqual([]);
    expect(onPaid).not.toHaveBeenCalled();
  });
});
