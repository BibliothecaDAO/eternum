import { words } from "@/ui/design-system/kit/words";
import type { NewPasskey } from "@realms-world/identity";
import { isRecoveryStanding } from "@realms-world/identity/wallet";
import { useState } from "react";

import { useWalletEscape } from "@/hooks/context/wallet-escape";
import { identityUsername, useIdentitySession } from "@/hooks/context/identity-session";
import { AppButton } from "@/ui/design-system/kit/app-elements";
import { failureSentence } from "@/ui/modules/identity/identity-failures";
import { createPasskey } from "@/ui/modules/identity/passkey";

export const RealmsWalletRecovery = ({ address, onRecover }: { address: string; onRecover: () => void }) => {
  const escape = useWalletEscape(address);
  if (!escape || isRecoveryStanding(escape)) return null;
  return (
    <span>
      <AppButton kind="quiet" icon="help" onClick={onRecover}>
        {words.wallet.lostPasskey}
      </AppButton>
    </span>
  );
};

/**
 * Recover your wallet: what happens, then a new passkey made on this device; the emailed code follows (`onPasskey`). A
 * device that still holds the wallet's passkey is told so rather than made to overwrite it.
 */
export const RecoverStart = ({
  replacing,
  onPasskey,
  onCancel,
}: {
  /** The passkey that owns the wallet now. */
  replacing: string;
  onPasskey: (passkey: NewPasskey) => void;
  onCancel: () => void;
}) => {
  const identity = useIdentitySession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (identity.status !== "signed-in") return null;
  const { session } = identity;
  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      const { realmsId, email } = session.user;
      onPasskey(await createPasskey({ realmsId, email, name: identityUsername(session) ?? email }, replacing));
    } catch (cause) {
      setError(failureSentence("recover", cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p className="text-app-heading text-app-ink">{words.wallet.recoverTitle}</p>
      <p className="text-app-body text-app-muted">{words.wallet.recoverLine}</p>
      <AppButton kind="primary" icon="lock" busy={busy ? words.wallet.confirmPasskey : undefined} onClick={make}>
        {words.wallet.makeNewPasskey}
      </AppButton>
      {error && <p className="text-app-body text-app-bad">{error}</p>}
      <span>
        <AppButton kind="quiet" onClick={onCancel}>
          {words.cancel}
        </AppButton>
      </span>
    </>
  );
};
