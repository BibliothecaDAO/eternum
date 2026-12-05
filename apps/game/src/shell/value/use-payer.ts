import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";

export const usePayingWallets = () => {
  const identity = useIdentitySession();
  const { wallet, failed, retry } = useDefaultWallet();
  return {
    realms: wallet === undefined ? undefined : (wallet?.address ?? null),
    starknet: identity.status === "signed-in" ? (identity.session.user.starknetWallet ?? null) : null,
    failed,
    retry,
  };
};

export type PayingWallets = ReturnType<typeof usePayingWallets>;

export const payerOf = ({ realms, starknet }: PayingWallets) =>
  realms === undefined ? undefined : (realms ?? starknet);
