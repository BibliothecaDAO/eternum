import { ControllerConnector } from "@cartridge/connector";
import {
  StarknetConfig,
  braavos,
  injected,
  jsonRpcProvider,
  ready,
  voyager,
  type Connector,
} from "@starknet-react/core";
import { WebWalletConnector } from "starknetkit/webwallet";
import { QueryClient } from "@tanstack/react-query";
import type React from "react";
import { useCallback } from "react";
import { opensThirdPartySignIn } from "@/runtime/distribution-channel";
import { L2_CHAIN, L2_RPC_URL } from "@/runtime/l2-rpc";
import { L2_WALLET_CHAIN } from "@/ui/modules/identity/l2-wallet";
import { STARKNET_WALLETS, type StarknetWalletId } from "@/ui/modules/identity/starknet-wallets";

// Controller is a wallet a player links to their Realms account from the account page: it signs
// the one SIWS message on the build's L2. No session policies, no paymaster, no game-transaction signing.
// The connector package keeps the first instance and ignores later options — own exactly one.
// `lazyload`: the keychain iframe (Cartridge's hosted keychain, an authed gRPC client of its own) is created on the first
// wallet action, not at module load — an anonymous spectator never starts a vendor client that needs a session.
const IDENTITY_CONNECTORS = {
  controller: () =>
    new ControllerConnector({
      errorDisplayMode: "notification",
      webauthnPopup: true,
      lazyload: true,
      chains: [{ rpcUrl: L2_RPC_URL, chainId: L2_CHAIN.id }],
      defaultChainId: L2_CHAIN.id,
    }),
  argentX: () => ready(),
  // Ready's email wallet: Ready's own page holds the keys, shown over ours; a phone browser has no wallet extension.
  argentWebWallet: () => new WebWalletConnector({ url: "https://web.ready.co" }),
  braavos: () => braavos(),
  bramble: () => injected({ id: "bramble" }),
} satisfies Record<StarknetWalletId, () => Connector>;
const createIdentityConnectors = () => STARKNET_WALLETS.map(({ id }) => IDENTITY_CONNECTORS[id]());
// Where no wallet can open (the iOS app), there is none to list or to prompt.
const identityConnectors = opensThirdPartySignIn() ? createIdentityConnectors() : [];

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: 1,
      staleTime: 5000,
    },
  },
});

export function StarknetProvider({ children }: { children: React.ReactNode }) {
  const rpc = useCallback(() => ({ nodeUrl: L2_RPC_URL }), []);

  return (
    <StarknetConfig
      chains={[L2_WALLET_CHAIN]}
      provider={jsonRpcProvider({ rpc })}
      connectors={identityConnectors}
      explorer={voyager}
      queryClient={queryClient}
    >
      {children}
    </StarknetConfig>
  );
}
