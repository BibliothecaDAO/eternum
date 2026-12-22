import { isAccountStatePrompt } from "@/hooks/context/gameplay-account-sync";
import { identityUsername, signOutIdentitySession, useIdentitySession } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useRealmsPlayer } from "@/shell/herald";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { words } from "@/ui/design-system/kit/words";
import { forgetDeviceKey } from "@bibliothecadao/eternum";

export type HallVisitor =
  | { state: "loading" }
  | { state: "stranger"; line: string | null; verb: string; signIn: () => void; signOut: (() => void) | null }
  | { state: "player"; account: string; owner: string };

export const useHallVisitor = (): HallVisitor => {
  const identity = useIdentitySession();
  const { data: account } = useRealmsPlayer();
  const isRemoved = isAccountStatePrompt(useAccountStore((store) => store.provisioningError));
  const requestSignIn = useRequestSignIn();
  if (identity.status === "loading") return { state: "loading" };
  const signIn = () => requestSignIn();
  if (identity.status !== "signed-in")
    return { state: "stranger", line: null, verb: words.app.signIn, signIn, signOut: null };
  if (isRemoved) {
    const signInAgain = () => {
      forgetDeviceKey(localStorage);
      void signOutIdentitySession().then(signIn);
    };
    return {
      state: "stranger",
      line: words.profile.deviceRemoved,
      verb: words.app.signIn,
      signIn: signInAgain,
      signOut: null,
    };
  }
  if (identityUsername(identity.session) === null)
    return {
      state: "stranger",
      line: null,
      verb: words.signIn.claimName,
      signIn,
      signOut: () => void signOutIdentitySession(),
    };
  return account ? { state: "player", account, owner: identity.session.user.realmsId } : { state: "loading" };
};
