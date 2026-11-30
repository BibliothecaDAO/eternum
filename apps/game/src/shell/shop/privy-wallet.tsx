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
});

const PRIVY_CONFIGS: Record<WalletChain, PrivyClientConfig> = {
  ethereum: connectOnlyConfig("ethereum"),
  solana: { ...connectOnlyConfig("solana"), externalWallets: { solana: { connectors: toSolanaWalletConnectors() } } },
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

export function usePrivyWallet<C extends WalletChain>(chain: C, payWith: (wallet: ConnectedWallets[C]) => void) {
  const [wallet, setWallet] = useState<ConnectedWallets[C] | null>(null);
  const paysOnConnect = useRef(false);
  const pay = useRef(payWith);
  pay.current = payWith;
  const { connectWallet } = useConnectWallet({
    onSuccess: ({ wallet: connected }) => {
      if (!isWalletOf(chain, connected)) return;
      setWallet(connected);
      if (paysOnConnect.current) pay.current(connected);
      paysOnConnect.current = false;
    },
    onError: () => {
      paysOnConnect.current = false;
    },
  });
  const connect = (thenPay: boolean) => {
    paysOnConnect.current = thenPay;
    connectWallet({ walletChainType: WALLET_CHAIN_TYPES[chain] });
  };
  return { wallet, connect };
}
