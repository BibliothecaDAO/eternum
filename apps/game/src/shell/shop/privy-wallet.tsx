import { useRef, useState, type ReactNode } from "react";
import {
  PrivyProvider,
  useConnectWallet,
  type BaseConnectedEthereumWallet,
  type BaseConnectedSolanaWallet,
  type PrivyClientConfig,
} from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";

type WalletChain = "ethereum" | "solana";

interface ConnectedWallets {
  readonly ethereum: BaseConnectedEthereumWallet;
  readonly solana: BaseConnectedSolanaWallet;
}

const WALLET_CHAIN_TYPES = {
  ethereum: "ethereum-only",
  solana: "solana-only",
} as const satisfies Record<WalletChain, NonNullable<PrivyClientConfig["appearance"]>["walletChainType"]>;

const connectOnlyConfig = (chain: WalletChain): PrivyClientConfig => ({
  loginMethods: ["wallet"],
  appearance: { theme: "dark", walletChainType: WALLET_CHAIN_TYPES[chain] },
  embeddedWallets: { ethereum: { createOnLogin: "off" }, solana: { createOnLogin: "off" } },
  externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
});

const PRIVY_CONFIGS: Record<WalletChain, PrivyClientConfig> = {
  ethereum: connectOnlyConfig("ethereum"),
  solana: connectOnlyConfig("solana"),
};

export const PrivyWallets = ({
  appId,
  chain,
  children,
}: {
  readonly appId: string;
  readonly chain: WalletChain;
  readonly children: ReactNode;
}) => (
  <PrivyProvider appId={appId} config={PRIVY_CONFIGS[chain]}>
    {children}
  </PrivyProvider>
);

const isWalletOf = <C extends WalletChain>(
  chain: C,
  wallet: BaseConnectedEthereumWallet | BaseConnectedSolanaWallet,
): wallet is ConnectedWallets[C] => wallet.type === chain;

interface EarlyQuote<Q> {
  readonly askedAt: number;
  readonly quote: Promise<Q>;
}

type ExpiringQuote = { readonly quote: { readonly expiresAt: number } };

const lastsAsLongAgain = (expiresAt: number, askedAt: number) => {
  const now = Date.now();
  return expiresAt * 1_000 - now >= now - askedAt;
};

export function usePrivyWallet<C extends WalletChain>(
  chain: C,
  payWith: (wallet: ConnectedWallets[C]) => void,
  onConnectFailed?: () => void,
) {
  const [wallet, setWallet] = useState<ConnectedWallets[C] | null>(null);
  const paysOnConnect = useRef(false);
  const latest = useRef({ payWith, onConnectFailed });
  latest.current = { payWith, onConnectFailed };
  const { connectWallet } = useConnectWallet({
    onSuccess: ({ wallet: connected }) => {
      if (!isWalletOf(chain, connected)) return;
      setWallet(connected);
      if (paysOnConnect.current) latest.current.payWith(connected);
      paysOnConnect.current = false;
    },
    onError: () => {
      paysOnConnect.current = false;
      latest.current.onConnectFailed?.();
    },
  });
  const connect = (thenPay: boolean) => {
    paysOnConnect.current = thenPay;
    connectWallet({ walletChainType: WALLET_CHAIN_TYPES[chain] });
  };
  const press = () => (wallet ? latest.current.payWith(wallet) : connect(true));
  return { wallet, press, changeWallet: () => connect(false) };
}

export function usePrivyCheckout<C extends WalletChain, Q extends ExpiringQuote>(
  chain: C,
  askQuote: () => Promise<Q>,
  payWith: (wallet: ConnectedWallets[C], quote: Promise<Q>) => void,
) {
  const early = useRef<EarlyQuote<Q> | null>(null);
  const latest = useRef({ askQuote, payWith });
  latest.current = { askQuote, payWith };
  const quoteToPay = async () => {
    const held = early.current;
    early.current = null;
    if (!held) return latest.current.askQuote();
    const answer = await held.quote;
    return lastsAsLongAgain(answer.quote.expiresAt, held.askedAt) ? answer : latest.current.askQuote();
  };
  const privy = usePrivyWallet(
    chain,
    (connected) => latest.current.payWith(connected, quoteToPay()),
    () => {
      early.current = null;
    },
  );
  const press = () => {
    if (!privy.wallet) {
      const quote = latest.current.askQuote();
      quote.catch(() => {});
      early.current = { askedAt: Date.now(), quote };
    }
    privy.press();
  };
  return { wallet: privy.wallet, press, changeWallet: privy.changeWallet };
}
