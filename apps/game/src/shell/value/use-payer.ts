import { useState } from "react";
import { isSameStarknetAddress } from "@realms-world/identity";

import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";

export type PayerKey = "realms" | "payout";

export interface PayerSource {
  readonly key: PayerKey;
  readonly address: string;
}

export const usePayer = () => {
  const identity = useIdentitySession();
  const { wallet, failed, retry } = useDefaultWallet();
  const [chosen, choose] = useState<PayerKey>("realms");
  const payout = identity.status === "signed-in" ? payoutAddressOf(identity.session.user) : null;
  const sources = wallet === undefined ? [] : payerSourcesOf(wallet?.address ?? null, payout);
  const source = sources.find(({ key }) => key === chosen) ?? sources[0] ?? null;
  return {
    payer: wallet === undefined ? undefined : (source?.address ?? null),
    passkey: source?.key === "realms",
    sources,
    chosen: source?.key ?? null,
    choose,
    failed,
    retry,
  };
};

const payerSourcesOf = (realms: string | null, payout: string | null): PayerSource[] => [
  ...(realms ? [{ key: "realms" as const, address: realms }] : []),
  ...(payout && !(realms && isSameStarknetAddress(realms, payout))
    ? [{ key: "payout" as const, address: payout }]
    : []),
];
