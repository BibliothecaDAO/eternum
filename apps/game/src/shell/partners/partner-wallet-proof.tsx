import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PARTNER_CHAIN_IDS, partnerCheckMessage, type Partner, type PartnerCheck } from "@realms-world/identity";

import { identityClient, useIdentitySession } from "@/hooks/context/identity-session";

import { PrivyWallets, useOtherWallet } from "../shop/privy-wallet";
import { partnersKey, type PartnerCheckStep } from "./partner-check";

const EVM_ONLY = { ethereum: true, solana: false } as const;

const STEP_OF_VERDICT = {
  verified: "verified",
  not_listed: "notListed",
  wallet_taken: "taken",
  unproven: "unproven",
} as const satisfies Record<PartnerCheck["verdict"], PartnerCheckStep>;

const WalletProof = ({ partner, onStep }: { partner: Partner; onStep: (step: PartnerCheckStep) => void }) => {
  const identity = useIdentitySession();
  const queryClient = useQueryClient();
  const { wallet } = useOtherWallet(EVM_ONLY, () => onStep("declined"));
  const proving = useRef(false);
  useEffect(() => {
    if (!wallet || wallet.type !== "ethereum" || identity.status !== "signed-in" || proving.current) return;
    proving.current = true;
    const { name, realmsId } = identity.session.user;
    onStep("signing");
    void wallet
      .switchChain(PARTNER_CHAIN_IDS[partner])
      .catch(() => undefined)
      .then(() => wallet.sign(partnerCheckMessage({ partner, name, wallet: wallet.address })))
      .then(
        async (signature) => {
          onStep("checking");
          const check = await identityClient.checkPartnerWallet(partner, { wallet: wallet.address, signature });
          await queryClient.invalidateQueries({ queryKey: partnersKey(realmsId) });
          onStep(STEP_OF_VERDICT[check.verdict]);
        },
        () => onStep("declined"),
      )
      .catch(() => onStep("failed"));
  }, [identity, onStep, partner, queryClient, wallet]);
  return null;
};

const PartnerWalletProof = ({
  partner,
  privyAppId,
  onStep,
}: {
  partner: Partner;
  privyAppId: string;
  onStep: (step: PartnerCheckStep) => void;
}) => (
  <PrivyWallets appId={privyAppId} chains={EVM_ONLY}>
    <WalletProof partner={partner} onStep={onStep} />
  </PrivyWallets>
);

export default PartnerWalletProof;
