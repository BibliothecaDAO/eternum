import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  PrivyProvider,
  useActiveWallet,
  useConnectWallet,
  useModalStatus,
  usePrivy,
  useWallets,
  type BaseConnectedEthereumWallet,
  type BaseConnectedSolanaWallet,
  type PrivyClientConfig,
} from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";

export type OtherWallet = BaseConnectedEthereumWallet | BaseConnectedSolanaWallet;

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

export const usePickedWallet = (chains: OtherWalletChains, onClosed: () => void) => {
  const [wallet, setWallet] = useState<OtherWallet | null>(null);
  const { ready } = usePrivy();
  const pick = useWalletPicker(chains, { onSuccess: ({ wallet: picked }) => setWallet(picked), onError: onClosed });
  useOnceReady(ready, pick);
  return wallet;
};

const remembersAWallet = (appId: string) => localStorage.getItem(`privy:${appId}:active-wallet-connection`) !== null;

const ETHEREUM_ONLY: OtherWalletChains = { ethereum: true, solana: false };

export const useConnectedEthereum = () => {
  const { ready } = useWallets();
  const { wallet } = useActiveWallet();
  const pick = useWalletPicker(ETHEREUM_ONLY);
  return { wallet: wallet?.type === "ethereum" ? wallet : null, ready, pick };
};

export const usePayingWallet = (appId: string, chains: OtherWalletChains) => {
  const { ready } = usePrivy();
  const { isOpen: picking } = useModalStatus();
  const { ready: approvedAreBack } = useWallets();
  const { wallet: connected } = useActiveWallet();
  const wallet = connected && chains[connected.type] ? connected : null;
  const pick = useWalletPicker(chains);
  useOnceReady(ready && (approvedAreBack || !remembersAWallet(appId)), () => {
    if (!wallet) pick();
  });
  return { wallet, pick, picking };
};

const useWalletPicker = (chains: OtherWalletChains, callbacks?: Parameters<typeof useConnectWallet>[0]) => {
  const { connectWallet } = useConnectWallet(callbacks);
  return () => connectWallet({ walletChainType: walletChainTypeOf(chains) });
};

const useOnceReady = (ready: boolean, act: () => void) => {
  const acted = useRef(false);
  useEffect(() => {
    if (!ready || acted.current) return;
    acted.current = true;
    act();
  });
};
