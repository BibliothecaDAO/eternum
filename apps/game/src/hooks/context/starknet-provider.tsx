import {
  StarknetConfig,
  braavos,
  injected,
  jsonRpcProvider,
  ready,
  voyager,
  type Connector,
} from "@starknet-react/core";
import type React from "react";
import { useCallback } from "react";
import { opensThirdPartySignIn } from "@/runtime/distribution-channel";
import { L2_RPC_URL } from "@/runtime/l2-rpc";
import { appQueryClient } from "@/runtime/query-client";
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

export function StarknetProvider({ children }: { children: React.ReactNode }) {
  const rpc = useCallback(() => ({ nodeUrl: L2_RPC_URL }), []);

  return (
    <StarknetConfig
      chains={[L2_WALLET_CHAIN]}
      provider={jsonRpcProvider({ rpc })}
      connectors={identityConnectors}
      explorer={voyager}
      queryClient={appQueryClient}
    >
      {children}
    </StarknetConfig>
  );
}
