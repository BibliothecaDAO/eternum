import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { forgetRememberedWallet, useDefaultWallet } from "@/hooks/context/default-wallet";
import { deleteIdentityAccount } from "@/hooks/context/identity-session";
import { useWalletStanding } from "@/hooks/context/wallet-standing";
import { failureSentence } from "@/ui/modules/identity/identity-failures";

import { useEmailCode } from "@/shell/profile/email-code";
import { WALLET_PATH } from "@/shell/profile/settings-route";
import { type Holding, useHoldings } from "@/shell/profile/wallet-holdings";

export interface LeftInWallet {
  held: readonly Holding[];
  reading: boolean;
  retry: (() => void) | null;
}

const useLeftInWallet = (isOpen: boolean): LeftInWallet => {
  const { wallet, failed, retry: readWallet } = useDefaultWallet();
  const address = (isOpen && wallet?.address) || null;
  const { holdings, pending, unread, retry: readBalances } = useHoldings(address);
  if (failed) return { held: [], reading: false, retry: readWallet };
  if (wallet === null) return { held: [], reading: false, retry: null };
  if (wallet === undefined || pending.length > 0) return { held: [], reading: true, retry: null };
  return {
    held: holdings.filter(({ balance }) => balance > 0n),
    reading: false,
    retry: unread ? readBalances : null,
  };
};

export const useAccountDeletion = (email: string, isOpen: boolean) => {
  const navigate = useNavigate();
  const [asked, setConfirming] = useState(false);
  const confirming = asked && isOpen;
  if (asked && !isOpen) setConfirming(false);
  const left = useLeftInWallet(isOpen);
  const { standing } = useWalletStanding();
  const entry = useEmailCode(
    confirming ? email : null,
    async (code) => {
      await deleteIdentityAccount(code);
      forgetRememberedWallet();
      navigate("/", { replace: true });
    },
    (cause) => failureSentence("delete", cause),
  );
  return {
    left,
    hasBackup: Boolean(standing?.backup),
    entry,
    confirming,
    confirm: () => setConfirming(true),
    openWallet: () => navigate(WALLET_PATH),
  };
};

export type AccountDeletion = ReturnType<typeof useAccountDeletion>;
