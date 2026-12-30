import {
  StarknetConfig,
  braavos,
  injected,
  jsonRpcProvider,
  ready,
  voyager,
  type Connector,
} from "@starknet-react/core";
import { QueryClient } from "@tanstack/react-query";
import type React from "react";
import { useCallback } from "react";
import { opensThirdPartySignIn } from "@/runtime/distribution-channel";
import { L2_RPC_URL } from "@/runtime/l2-rpc";
import { L2_WALLET_CHAIN } from "@/ui/modules/identity/l2-wallet";
import { STARKNET_WALLETS, type StarknetWalletId } from "@/ui/modules/identity/starknet-wallets";

const IDENTITY_CONNECTORS = {
  argentX: () => ready(),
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
