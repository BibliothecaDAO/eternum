import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  PrivyProvider,
  useConnectWallet,
  usePrivy,
  type BaseConnectedEthereumWallet,
  type BaseConnectedSolanaWallet,
  type PrivyClientConfig,
} from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";

type OtherWallet = BaseConnectedEthereumWallet | BaseConnectedSolanaWallet;

export interface OtherWalletChains {
  readonly ethereum: boolean;
  readonly solana: boolean;
}

type WalletChainType = NonNullable<PrivyClientConfig["appearance"]>["walletChainType"];

const walletChainTypeOf = ({ ethereum, solana }: OtherWalletChains): WalletChainType =>
  ethereum && solana ? "ethereum-and-solana" : ethereum ? "ethereum-only" : "solana-only";

const connectOnlyConfig = (chains: OtherWalletChains): PrivyClientConfig => ({
  loginMethods: ["wallet"],
  appearance: { theme: "dark", walletChainType: walletChainTypeOf(chains) },
  embeddedWallets: { ethereum: { createOnLogin: "off" }, solana: { createOnLogin: "off" } },
  externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
});

export const PrivyWallets = ({
  appId,
  chains,
  children,
}: {
  readonly appId: string;
  readonly chains: OtherWalletChains;
  readonly children: ReactNode;
}) => {
  const { ethereum, solana } = chains;
  const config = useMemo(() => connectOnlyConfig({ ethereum, solana }), [ethereum, solana]);
  return (
    <PrivyProvider appId={appId} config={config}>
      {children}
    </PrivyProvider>
  );
};

export const useOtherWallet = (chains: OtherWalletChains, onClosed?: () => void) => {
  const [wallet, setWallet] = useState<OtherWallet | null>(null);
  const { ready } = usePrivy();
  const { connectWallet } = useConnectWallet({
    onSuccess: ({ wallet: connected }) => setWallet(connected),
    onError: () => onClosed?.(),
  });
  const walletChainType = walletChainTypeOf(chains);
  const opened = useRef(false);
  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    connectWallet({ walletChainType });
  }, [ready, connectWallet, walletChainType]);
  return { wallet, connect: () => connectWallet({ walletChainType }) };
};
