import { useState } from "react";

import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useWalletStanding } from "@/hooks/context/wallet-standing";
import { usePartners } from "@/shell/partners/partner-check";
import { isTurnFree, useAccountOpening, useStandingPrompt } from "@/shell/standing-prompts";

const PROMPT = "backup-offer";

export const useBackupOffer = (
  paidFromEthereum: boolean,
): { privyAppId: string | null; open: boolean; ask: () => boolean } => {
  const identity = useIdentitySession();
  const { standing } = useWalletStanding();
  const { privyAppId } = usePartners(identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null);
  const isNew = useAccountOpening()?.seen.has(PROMPT) === false;
  const [asked, setAsked] = useState(false);
  const canAdd = Boolean(standing && standing.backup === null && standing.backupPage !== null && !standing.takenOver);
  const { open } = useStandingPrompt(PROMPT, asked);
  const ask = () => {
    const isDue = paidFromEthereum && canAdd && privyAppId !== null && isNew && isTurnFree();
    setAsked(isDue);
    return isDue;
  };
  return { privyAppId, open, ask };
};
