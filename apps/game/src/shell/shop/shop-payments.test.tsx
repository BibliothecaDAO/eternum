import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EVM_NATIVE_TOKEN,
  isTestnetEvmPaymentChain,
  isTestnetSolanaPaymentCluster,
  SOLANA_NATIVE_TOKEN,
  type WalletPayNetwork,
  type WalletPayToken,
} from "@realms-world/chain";
import {
  IdentityRequestError,
  SHOP_RELAY_REFUSALS,
  type LayerswapQuote,
  type ShopPaymentMethods,
  type WalletSource,
} from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";
import { SEAL_PRICE_CENTS, SHOP_PACK_PRICE_CENTS } from "@bibliothecadao/eternum/game-client";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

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
  opened: 0,
}));
vi.mock("@privy-io/react-auth", () => ({
  PrivyProvider: ({ children }: { children: ReactNode }) => children,
  usePrivy: () => ({ ready: true }),
  useConnectWallet: (callbacks?: { onSuccess?: (params: { wallet: unknown }) => void }) => ({
    connectWallet: () => {
      privy.opened += 1;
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
    (button) => button.textContent === words.fragmentsPage.chooseWallet,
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
  stripe: null,
  layerswap: null,
});

const solanaMethods = (cluster: "mainnet-beta" | "devnet"): ShopPaymentMethods => ({
  starknet: true,
  evm: null,
  solana: { cluster, tokens: SOL_TOKENS, privyAppId: "privy-test-app" },
  stripe: null,
  layerswap: null,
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
      expect(host.textContent).toContain(words.fragmentsPage.evmHeading(isTestnetEvmPaymentChain(targetChainId)));
      const payButton = [...host.querySelectorAll("button")].find((button) =>
        button.textContent?.includes(words.fragmentsPage.payIn(1_000, "USDC")),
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

  it("opens the wallet picker at once, with no Choose wallet press, and stays on Choose wallet sending nothing while the player closes it without connecting a wallet", async () => {
    privy.connecting = null;
    privy.opened = 0;
    const quoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockResolvedValue(evmQuote(EVM_QUOTE_ID));
    const host = await render(
      <OtherWalletCheckout
        game={GAME}
        methods={evmMethods(1)}
        fragments={1_000}
        onPaid={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(privy.opened).toBe(1);
    expect(host.querySelector("[data-other-wallet-connect]")).not.toBeNull();
    expect(host.querySelector("[data-external-pay]")).toBeNull();
    expect(quoteSpy).not.toHaveBeenCalled();
  });
});

describe("Solana USDC checkout", () => {
  it("derives the canonical Solana USDC ATA and serializes header, account keys, blockhash, transferChecked, and Memo accurately", () => {
    const sample = new Uint8Array([0, 0, 1, 2, 3, 255]);
    expect(decodeBase58(encodeBase58(sample))).toEqual(sample);
    expect(deriveAssociatedTokenAddress(SOL_TREASURY, SOL_USDC_MINT)).toBe(SOL_TREASURY_ATA);
    const expectedTransferData = encodeSplTransferCheckedData(10_000_000n);
    expect([...expectedTransferData]).toEqual([12, 0x80, 0x96, 0x98, 0x00, 0, 0, 0, 0, 6]);

    const tx = buildSolanaPaymentTransaction({
      payer: SOL_PAYER,
      token: SOL_USDC_MINT,
      treasury: SOL_TREASURY,
      amount: 10_000_000n,
      quoteId: "sol-quote-42",
      recentBlockhash: SOL_BLOCKHASH,
    });
    const parsed = parseLegacySolanaTx(tx);
    expect(parsed.byteLength).toBe(tx.length);
    expect(parsed.signatureSlots).toBe(1);
    expect(parsed.header).toEqual({ numRequiredSignatures: 1, numReadonlySigned: 0, numReadonlyUnsigned: 3 });
    expect(parsed.accountKeys[0]).toBe(SOL_PAYER);
    expect(parsed.recentBlockhash).toBe(SOL_BLOCKHASH);
    expect(parsed.instructions).toHaveLength(2);
    expect(parsed.instructions[0]).toEqual({
      programId: SPL_TOKEN_PROGRAM_ID,
      accounts: [deriveAssociatedTokenAddress(SOL_PAYER, SOL_USDC_MINT), SOL_USDC_MINT, SOL_TREASURY_ATA, SOL_PAYER],
      data: expectedTransferData,
    });
    expect(parsed.instructions[1]).toEqual({
      programId: SPL_MEMO_PROGRAM_ID,
      accounts: [SOL_PAYER],
      data: new TextEncoder().encode("sol-quote-42"),
    });
  });

  it.each([
    { cluster: "mainnet-beta" as const, mint: SOL_USDC_MINT },
    { cluster: "devnet" as const, mint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU" },
  ])(
    "connects a Solana wallet through Privy, uses server quote blockhash, signs exact transferChecked + Memo on $cluster, and leaves the claim to the shop's follow-up",
    async ({ cluster, mint }) => {
      let signedTx: Uint8Array | null = null;
      const signAndSend = vi.fn(async (input: { transaction: Uint8Array; chain: string }) => {
        signedTx = input.transaction;
        return { signature: SOL_SIGNATURE };
      });
      privy.connecting = privySolanaWallet(signAndSend);
      const quoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockResolvedValue({
        fragments: 1_000,
        cents: 1_000,
        quote: {
          id: "sol-q-9",
          rail: "solana",
          chainId: null,
          token: mint,
          treasury: SOL_TREASURY,
          symbol: "USDC",
          decimals: 6,
          units: "10000000",
          memo: "sol-q-9",
          recentBlockhash: SOL_BLOCKHASH,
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
          methods={solanaMethods(cluster)}
          fragments={1_000}
          onPaid={onPaid}
          onCancel={() => {}}
        />,
      );
      expect(host.textContent).toContain(words.fragmentsPage.solanaHeading(isTestnetSolanaPaymentCluster(cluster)));
      const payButton = [...host.querySelectorAll("button")].find((button) =>
        button.textContent?.includes(words.fragmentsPage.payIn(1_000, "USDC")),
      )!;
      await act(async () => payButton.click());
      await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());

      expect(quoteSpy).toHaveBeenCalledWith({
        chainId: GAME.chainId,
        gameId: GAME.gameId,
        fragments: 1_000,
        rail: "solana",
        token: "usdc",
      });
      expect(signAndSend).toHaveBeenCalledWith(expect.objectContaining({ chain: SOLANA_WALLET_CHAINS[cluster] }));
      expect(signedTx).not.toBeNull();
      const parsed = parseLegacySolanaTx(signedTx!);
      const expectedSourceAta = deriveAssociatedTokenAddress(SOL_PAYER, mint);
      const expectedDestAta = deriveAssociatedTokenAddress(SOL_TREASURY, mint);
      expect(parsed.recentBlockhash).toBe(SOL_BLOCKHASH);
      expect(parsed.instructions[0]).toEqual({
        programId: SPL_TOKEN_PROGRAM_ID,
        accounts: [expectedSourceAta, mint, expectedDestAta, SOL_PAYER],
        data: encodeSplTransferCheckedData(10_000_000n),
      });
      expect(parsed.instructions[1]).toEqual({
        programId: SPL_MEMO_PROGRAM_ID,
        accounts: [SOL_PAYER],
        data: new TextEncoder().encode("sol-q-9"),
      });
      expect(paySpy).not.toHaveBeenCalled();
      expect(onPaid).toHaveBeenCalledWith({
        quoteId: "sol-q-9",
        hash: encodeBase58(SOL_SIGNATURE),
        fragments: 1_000,
        rail: "solana",
        owner: null,
        nonce: null,
        expiresAt: 9999999999,
        at: expect.any(Number),
      });
    },
  );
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
        game={GAME}
        fragments={1_000}
        publishableKey="pk_live_from_server"
        onPaid={onPaid}
        onCancel={() => {}}
      />,
    );

    await vi.waitFor(() => expect(mount).toHaveBeenCalledOnce());
    expect(intentSpy).toHaveBeenCalledWith({ chainId: GAME.chainId, gameId: GAME.gameId, fragments: 1_000 });
    expect(stripeCtor).toHaveBeenCalledWith("pk_live_from_server");
    expect(host.querySelector("[data-stripe-element]")).not.toBeNull();

    await act(async () => {
      host.querySelector<HTMLFormElement>("[data-stripe-checkout]")!.requestSubmit();
    });
    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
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

  it("passes DirectShopTarget for a Pack to Stripe, EVM, and Solana checkouts and surfaces 409 conflict notices", async () => {
    const intentSpy = vi
      .spyOn(identityClient, "createStripeIntent")
      .mockRejectedValueOnce(new IdentityRequestError(409, "pack_already_claimed"));

    const stripeHost = await render(
      <StripeCheckout
        game={GAME}
        fragments={0}
        target={{ kind: "pack", packId: "Welcome" }}
        publishableKey="pk_live_from_server"
        onPaid={() => {}}
        onCancel={() => {}}
      />,
    );
    await vi.waitFor(() => expect(stripeHost.textContent).toContain(words.fragmentsPage.refused.pack_already_claimed));
    expect(intentSpy).toHaveBeenCalledWith({
      chainId: GAME.chainId,
      gameId: GAME.gameId,
      target: { kind: "pack", packId: "Welcome" },
    });
    expect(stripeHost.textContent).toContain(words.shop.packs.Welcome);
    expect(stripeHost.textContent).toContain(words.fragmentsPage.price(SHOP_PACK_PRICE_CENTS.Welcome));

    const quoteSpy = vi
      .spyOn(identityClient, "quoteExternalPayment")
      .mockRejectedValueOnce(new IdentityRequestError(409, "seal_already_held"));
    privy.connecting = privySolanaWallet(vi.fn());
    const solHost = await connected(
      <OtherWalletCheckout
        game={GAME}
        methods={solanaMethods("mainnet-beta")}
        fragments={0}
        target={{ kind: "seal" }}
        onPaid={() => {}}
        onCancel={() => {}}
      />,
    );
    const solPayButton = [...solHost.querySelectorAll("button")].find((button) =>
      button.textContent?.includes(words.fragmentsPage.payIn(SEAL_PRICE_CENTS, "USDC")),
    )!;
    await act(async () => solPayButton.click());
    await vi.waitFor(() => expect(solHost.textContent).toContain(words.fragmentsPage.refused.seal_already_held));
    expect(quoteSpy).toHaveBeenCalledWith({
      chainId: GAME.chainId,
      gameId: GAME.gameId,
      target: { kind: "seal" },
      rail: "solana",
      token: "usdc",
    });

    const evmQuoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockResolvedValueOnce({
      fragments: 0,
      cents: SHOP_PACK_PRICE_CENTS.FillRelics10,
      target: { kind: "pack", packId: "FillRelics10" },
      quote: {
        id: EVM_QUOTE_ID,
        rail: "evm",
        chainId: 1,
        token: EVM_USDC,
        treasury: EVM_TREASURY,
        symbol: "USDC",
        decimals: 6,
        units: String(SHOP_PACK_PRICE_CENTS.FillRelics10 * 10_000),
        memo: EVM_QUOTE_MEMO,
        recentBlockhash: null,
        expiresAt: 9999999999,
      },
    });
    const evmProvider: Eip1193Provider = {
      request: vi.fn(async ({ method }) => {
        if (method === "eth_requestAccounts") return [EVM_PAYER];
        if (method === "eth_chainId") return evmHexChainId(1);
        if (method in EVM_FUNDED_READS) return EVM_FUNDED_READS[method];
        if (method === "eth_sendTransaction") return EVM_TX_HASH;
        return null;
      }),
    };
    privy.connecting = privyEthereumWallet(evmProvider);
    const onPaid = vi.fn();
    const evmHost = await connected(
      <OtherWalletCheckout
        game={GAME}
        methods={evmMethods(1)}
        fragments={0}
        target={{ kind: "pack", packId: "FillRelics10" }}
        onPaid={onPaid}
        onCancel={() => {}}
      />,
    );
    const evmPayButton = [...evmHost.querySelectorAll("button")].find((button) =>
      button.textContent?.includes(words.fragmentsPage.payIn(SHOP_PACK_PRICE_CENTS.FillRelics10, "USDC")),
    )!;
    await act(async () => evmPayButton.click());
    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(evmQuoteSpy).toHaveBeenCalledWith({
      chainId: GAME.chainId,
      gameId: GAME.gameId,
      target: { kind: "pack", packId: "FillRelics10" },
      rail: "evm",
      token: "usdc",
      networkChainId: 1,
    });
    expect(onPaid).toHaveBeenCalledWith({
      quoteId: EVM_QUOTE_ID,
      hash: EVM_TX_HASH,
      fragments: 0,
      target: { kind: "pack", packId: "FillRelics10" },
      rail: "evm",
      owner: null,
      nonce: null,
      expiresAt: 9999999999,
      at: expect.any(Number),
    });
  });
});

describe("native coin checkouts", () => {
  it("pays native ETH as a plain value transfer to the treasury, the quote's exact amount and no calldata", async () => {
    const requests: { method: string; params?: unknown[] }[] = [];
    const provider: Eip1193Provider = {
      request: async (args) => {
        requests.push(args);
        if (args.method === "eth_requestAccounts") return [EVM_PAYER];
        if (args.method === "eth_chainId") return "0x1";
        if (args.method in EVM_FUNDED_READS) return EVM_FUNDED_READS[args.method];
        if (args.method === "eth_sendTransaction") return EVM_TX_HASH;
        return null;
      },
    };
    privy.connecting = privyEthereumWallet(provider);
    const quoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockResolvedValue({
      fragments: 1_000,
      cents: 1_000,
      quote: {
        id: EVM_QUOTE_ID,
        rail: "evm",
        chainId: 1,
        token: EVM_NATIVE_TOKEN,
        symbol: "ETH",
        decimals: 18,
        treasury: EVM_TREASURY,
        units: "5000001123456789",
        memo: null,
        recentBlockhash: null,
        expiresAt: 9999999999,
      },
    });
    const onPaid = vi.fn();
    const host = await connected(
      <OtherWalletCheckout game={GAME} methods={evmMethods(1)} fragments={1_000} onPaid={onPaid} onCancel={() => {}} />,
    );
    const ethChoice = [...host.querySelectorAll("[data-pay-tokens] button")].find(
      (button) => button.textContent === "ETH",
    )!;
    await act(async () => (ethChoice as HTMLButtonElement).click());
    const payButton = [...host.querySelectorAll("button")].find((button) =>
      button.textContent?.includes(words.fragmentsPage.payIn(1_000, "ETH")),
    )!;
    await act(async () => payButton.click());
    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(quoteSpy).toHaveBeenCalledWith(expect.objectContaining({ rail: "evm", token: "eth", networkChainId: 1 }));
    expect(requests.find((call) => call.method === "eth_sendTransaction")?.params).toEqual([
      { from: EVM_PAYER, to: EVM_TREASURY, value: `0x${5_000_001_123_456_789n.toString(16)}` },
    ]);
  });

  const ETH_QUOTE_UNITS = 5_000_001_123_456_789n;

  const refusedMethod = () => Promise.reject(Object.assign(new Error("Method not supported"), { code: -32601 }));

  const payInEvm = async (
    token: "usdc" | "eth",
    reads: Readonly<Record<string, unknown>>,
    quoteError: unknown = null,
  ) => {
    const requests: { method: string; params?: unknown[] }[] = [];
    const provider: Eip1193Provider = {
      request: async (args) => {
        requests.push(args);
        if (args.method === "eth_requestAccounts") return [EVM_PAYER];
        if (args.method === "eth_chainId") return "0x1";
        const answer = reads[args.method];
        if (typeof answer === "function") return answer();
        if (args.method in reads) return answer;
        if (args.method === "eth_sendTransaction") return EVM_TX_HASH;
        return refusedMethod();
      },
    };
    privy.connecting = privyEthereumWallet(provider);
    const quoting = vi.spyOn(identityClient, "quoteExternalPayment");
    if (quoteError) quoting.mockRejectedValue(quoteError);
    else
      quoting.mockResolvedValue(
        token === "usdc"
          ? evmQuote(EVM_QUOTE_ID)
          : {
              fragments: 1_000,
              cents: 1_000,
              quote: {
                ...evmQuote(EVM_QUOTE_ID).quote,
                token: EVM_NATIVE_TOKEN,
                symbol: "ETH",
                decimals: 18,
                units: ETH_QUOTE_UNITS.toString(),
                memo: null,
              },
            },
      );
    const onPaid = vi.fn();
    const host = await connected(
      <OtherWalletCheckout game={GAME} methods={evmMethods(1)} fragments={1_000} onPaid={onPaid} onCancel={() => {}} />,
    );
    const choice = [...host.querySelectorAll("[data-pay-tokens] button")].find(
      (button) => button.textContent === token.toUpperCase(),
    ) as HTMLButtonElement;
    await act(async () => choice.click());
    await act(async () => (host.querySelector(`[data-external-pay="${token}"]`) as HTMLButtonElement).click());
    return { host, onPaid, requests };
  };

  it.each([
    { account: "an account upgraded to a smart account by EIP-7702", code: `0xef0100${"63".repeat(20)}` },
    { account: "a contract wallet", code: "0x6080604052" },
  ])("sends native ETH from $account without reading its code: the server's verification decides", async ({ code }) => {
    const { onPaid, requests } = await payInEvm("eth", { ...EVM_FUNDED_READS, eth_getCode: code });
    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(requests.map(({ method }) => method)).not.toContain("eth_getCode");
    expect(requests.find((call) => call.method === "eth_sendTransaction")?.params).toEqual([
      { from: EVM_PAYER, to: EVM_TREASURY, value: `0x${ETH_QUOTE_UNITS.toString(16)}` },
    ]);
  });

  it.each([
    {
      shortOf: "USDC for the payment",
      token: "usdc" as const,
      reads: { ...EVM_FUNDED_READS, eth_call: `0x${4_000_000n.toString(16).padStart(64, "0")}` },
      line: words.fragmentsPage.evmPaymentShort("USDC", "10", "4"),
    },
    {
      shortOf: "ETH for the payment",
      token: "eth" as const,
      reads: { ...EVM_FUNDED_READS, eth_getBalance: `0x${(5n * 10n ** 15n).toString(16)}` },
      line: words.fragmentsPage.evmPaymentShort("ETH", "0.0051", "0.005"),
    },
    {
      shortOf: "ETH for the network fee of a USDC payment",
      token: "usdc" as const,
      reads: { ...EVM_FUNDED_READS, eth_getBalance: `0x${(10n ** 15n).toString(16)}` },
      line: words.fragmentsPage.evmFeeShort("ETH", "0.0021", "0.001"),
    },
    {
      shortOf: "ETH for the network fee beside an ETH payment",
      token: "eth" as const,
      reads: { ...EVM_FUNDED_READS, eth_getBalance: `0x${(ETH_QUOTE_UNITS + 10n ** 15n).toString(16)}` },
      line: words.fragmentsPage.evmFeeShort("ETH", "0.0021", "0.001"),
    },
  ])(
    "names what the wallet lacks and opens no wallet prompt when it is short of $shortOf, asking only methods MetaMask serves",
    async ({ token, reads, line }) => {
      const { host, onPaid, requests } = await payInEvm(token, reads);
      await vi.waitFor(() => expect(host.textContent).toContain(line));
      expect(requests.map(({ method }) => method)).not.toContain("eth_sendTransaction");
      expect(onPaid).not.toHaveBeenCalled();
    },
  );

  it.each([
    { read: "the gas estimate", reads: { ...EVM_FUNDED_READS, eth_estimateGas: refusedMethod } },
    { read: "the gas price", reads: { ...EVM_FUNDED_READS, eth_gasPrice: refusedMethod } },
    { read: "the token balance", reads: { ...EVM_FUNDED_READS, eth_call: refusedMethod } },
    { read: "the ETH balance as a number", reads: { ...EVM_FUNDED_READS, eth_getBalance: 10 ** 18 } },
  ])("opens the wallet when the wallet's provider cannot answer $read", async ({ reads }) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { onPaid, requests } = await payInEvm("usdc", reads);
    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(requests.map(({ method }) => method)).toContain("eth_sendTransaction");
  });

  it("opens the wallet when the wallet's provider never answers a balance read", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { onPaid, requests } = await payInEvm("usdc", {
        ...EVM_FUNDED_READS,
        eth_getBalance: () => new Promise(() => {}),
      });
      await act(async () => vi.advanceTimersByTimeAsync(5_000));
      await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
      expect(requests.map(({ method }) => method)).toContain("eth_sendTransaction");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    {
      failed: "the price",
      quoteError: new IdentityRequestError(503, "price_unavailable"),
      reads: EVM_FUNDED_READS,
      line: words.fragmentsPage.checkoutFailed.price,
    },
    {
      failed: "the wallet",
      quoteError: null,
      reads: {
        ...EVM_FUNDED_READS,
        eth_sendTransaction: () => Promise.reject(Object.assign(new Error("User rejected"), { code: 4001 })),
      },
      line: words.fragmentsPage.checkoutFailed.wallet,
    },
  ])("names $failed when it fails, never the season", async ({ quoteError, reads, line }) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { host, onPaid } = await payInEvm("usdc", reads, quoteError);
    await vi.waitFor(() => expect(host.textContent).toContain(line));
    expect(host.textContent).not.toContain(failureLine("season"));
    expect(console.error).toHaveBeenCalledWith(
      "checkout_failed",
      expect.objectContaining({ error: expect.anything() }),
    );
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("pays native SOL as a System Program transfer of the quote's lamports to the treasury, beside the quote's memo", () => {
    const tx = buildSolanaPaymentTransaction({
      payer: SOL_PAYER,
      token: SOLANA_NATIVE_TOKEN,
      treasury: SOL_TREASURY,
      amount: 50_000_000n,
      quoteId: "sol-quote-43",
      recentBlockhash: SOL_BLOCKHASH,
    });
    const parsed = parseLegacySolanaTx(tx);
    expect(parsed.byteLength).toBe(tx.length);
    expect(parsed.header).toEqual({ numRequiredSignatures: 1, numReadonlySigned: 0, numReadonlyUnsigned: 2 });
    expect(parsed.instructions[0]).toEqual({
      programId: "11111111111111111111111111111111",
      accounts: [SOL_PAYER, SOL_TREASURY],
      data: Uint8Array.from([2, 0, 0, 0, 0x80, 0xf0, 0xfa, 0x02, 0, 0, 0, 0]),
    });
    expect(parsed.instructions[1]).toEqual({
      programId: SPL_MEMO_PROGRAM_ID,
      accounts: [SOL_PAYER],
      data: new TextEncoder().encode("sol-quote-43"),
    });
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
    for (const code of SHOP_RELAY_REFUSALS) {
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
          game={GAME}
          fragments={500}
          publishableKey="pk_live_from_server"
          onPaid={() => {}}
          onCancel={() => {}}
        />,
      );
      await vi.waitFor(() => expect(stripeHost.textContent).toContain(words.shop.refused[code]));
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

const walletPay = (host: HTMLElement) => host.querySelector<HTMLButtonElement>("[data-wallet-pay-key]");

const walletRow = (host: HTMLElement, key: string) =>
  host.querySelector<HTMLButtonElement>(`[data-wallet-pay-option="${key}"] button`);

const openWalletPay = async (
  wallet: unknown,
  sources: readonly WalletSource[],
  methods: ShopPaymentMethods = LAYERSWAP_METHODS,
) => {
  privy.connecting = wallet;
  const listed = vi.spyOn(identityClient, "walletSources").mockResolvedValue(sources);
  const onPaid = vi.fn();
  const host = await render(
    <OtherWalletCheckout game={GAME} methods={methods} fragments={1_000} onPaid={onPaid} onCancel={() => {}} />,
  );
  await vi.waitFor(() => expect(host.querySelector('[data-wallet-pay="reading"]')).toBeNull());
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
    const quoteSpy = vi.spyOn(identityClient, "quoteExternalPayment").mockReturnValue(new Promise(() => {}));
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
    const rows = [...host.querySelectorAll("[data-wallet-pay-option]")].map((row) => row.textContent);
    expect(rows).toEqual([
      `${said.token("USDC", said.chains.BASE_MAINNET)}${said.balance("12.4", "USDC")}${said.noFee}`,
      `${said.token("LORDS", said.chains.ETHEREUM_MAINNET)}${said.balance("40", "LORDS")}`,
    ]);
    expect(walletPay(host)!.textContent).toBe(said.pay(1_000, "USDC", said.chains.BASE_MAINNET));

    await act(async () => walletRow(host, "evm:ETHEREUM_MAINNET:LORDS")!.click());
    expect(walletPay(host)!.textContent).toBe(said.pay(1_000, "LORDS", said.chains.ETHEREUM_MAINNET));
    await act(async () => walletPay(host)!.click());
    expect(quoteSpy).toHaveBeenCalledWith(
      expect.objectContaining({ rail: "evm", token: "lords", networkChainId: 1, fragments: 1_000 }),
    );
    expect(layerswapSpy).not.toHaveBeenCalled();
  });

  it("holds every token and Pay while a payment is in flight, so one purchase never pays twice", async () => {
    const quoteSpy = vi.spyOn(identityClient, "quoteLayerswapPayment").mockReturnValue(new Promise(() => {}));
    const usdt = walletSource("BSC_MAINNET", "USDT");
    const { host } = await openWalletPay(privyEthereumWallet(switchingProvider({}).provider), [BASE_USDC, usdt]);

    await act(async () => walletPay(host)!.click());
    await vi.waitFor(() => expect(walletPay(host)!.disabled).toBe(true));
    expect(walletRow(host, "layerswap:BSC_MAINNET:USDT")).toBeNull();
    await act(async () => walletPay(host)!.click());
    expect(walletPay(host)!.dataset.walletPayKey).toBe("layerswap:BASE_MAINNET:USDC");
    expect(quoteSpy).toHaveBeenCalledOnce();
  });

  it("says when the wallet holds no token that covers the price, and offers no Pay", async () => {
    const { host } = await openWalletPay(privyEthereumWallet(switchingProvider({}).provider), []);
    expect(host.textContent).toContain(said.nothingPayable(1_000));
    expect(walletPay(host)).toBeNull();
  });

  it("says the balance could not be read, and reads it again on Try again", async () => {
    privy.connecting = privyEthereumWallet(switchingProvider({}).provider);
    const listed = vi
      .spyOn(identityClient, "walletSources")
      .mockRejectedValueOnce(new IdentityRequestError(503, "wallet_unread"))
      .mockResolvedValueOnce([BASE_USDC]);
    const host = await render(
      <OtherWalletCheckout
        game={GAME}
        methods={LAYERSWAP_METHODS}
        fragments={1_000}
        onPaid={() => {}}
        onCancel={() => {}}
      />,
    );
    await vi.waitFor(() => expect(host.textContent).toContain(said.readFailed));
    const retry = [...host.querySelectorAll("button")].find((button) => button.textContent === words.tryAgain)!;
    await act(async () => retry.click());
    await vi.waitFor(() => expect(walletPay(host)).not.toBeNull());
    expect(listed).toHaveBeenCalledTimes(2);
  });

  it("signs Layerswap's gasless USDC deposit on the swap's own chain and hands the signature to the shop, then waits for the swap", async () => {
    const quoteSpy = vi
      .spyOn(identityClient, "quoteLayerswapPayment")
      .mockResolvedValue(layerswapQuote(recordedSwaps.baseUsdcGasless));
    const authorizeSpy = vi.spyOn(identityClient, "authorizeLayerswapDeposit").mockResolvedValue({ state: "awaiting" });
    const wallet = switchingProvider({ eth_signTypedData_v4: DEPOSIT_SIGNATURE });
    const { onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider), BASE_USDC);

    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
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
    const { host, onPaid } = await payThroughLayerswap(
      privyEthereumWallet(wallet.provider),
      walletSource("ARBITRUM_MAINNET", "ETH", (10n ** 18n).toString(), 18),
    );

    await vi.waitFor(() =>
      expect(host.textContent).toContain(words.fragmentsPage.evmFeeShort("ETH", "0.0021", "0.001")),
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
    const { onPaid } = await payThroughLayerswap(
      privyEthereumWallet(wallet.provider),
      walletSource("BSC_MAINNET", "USDT"),
    );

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
    const { host, onPaid } = await payThroughLayerswap(
      privyEthereumWallet(wallet.provider),
      walletSource("BSC_MAINNET", "USDT"),
    );

    await vi.waitFor(() =>
      expect(host.textContent).toContain(words.fragmentsPage.evmFeeShort("BNB", "0.0021", "0.001")),
    );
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

    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledOnce());
    expect(quoteSpy).toHaveBeenCalledWith(quotedFrom("solana", SOL_PAYER, sol));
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

  it("reads the wallet again when the chosen token no longer covers the price, and opens no wallet prompt", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockRejectedValue(new IdentityRequestError(409, "wallet_short"));
    const wallet = switchingProvider({});
    const { host, onPaid, listed } = await openWalletPay(privyEthereumWallet(wallet.provider), [BASE_USDC]);
    listed.mockResolvedValueOnce([]);
    await act(async () => walletPay(host)!.click());

    await vi.waitFor(() => expect(host.textContent).toContain(said.nothingPayable(1_000)));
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

    await vi.waitFor(() => expect(host.textContent).toContain(said.declined));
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

    await vi.waitFor(() => expect(host.textContent).toContain(words.fragmentsPage.checkoutFailed.wallet));
    expect(host.textContent).not.toContain(said.priceFailed);
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("says the shop sells nothing in this game, not that the price failed, when the shop refuses the game", async () => {
    vi.spyOn(identityClient, "quoteLayerswapPayment").mockRejectedValue(
      new IdentityRequestError(404, "no_shop_outside_a_frontier_game"),
    );
    const wallet = switchingProvider({});
    const { host, onPaid } = await payThroughLayerswap(privyEthereumWallet(wallet.provider), BASE_USDC);

    await vi.waitFor(() =>
      expect(host.textContent).toContain(words.fragmentsPage.refused.no_shop_outside_a_frontier_game),
    );
    expect(host.textContent).not.toContain(said.priceFailed);
    expect(wallet.asked).toEqual([]);
    expect(onPaid).not.toHaveBeenCalled();
  });
});
