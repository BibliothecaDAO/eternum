import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";

export const usePayer = () => {
  const identity = useIdentitySession();
  const { wallet, failed, retry } = useDefaultWallet();
  const payer =
    wallet === undefined
      ? undefined
      : (wallet?.address ?? (identity.status === "signed-in" ? payoutAddressOf(identity.session.user) : null));
  return { payer, passkey: Boolean(wallet), failed, retry };
};
