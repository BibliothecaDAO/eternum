import { useState } from "react";

import { DEVICE_LIMIT_REACHED, isAccountStatePrompt } from "@/hooks/context/gameplay-account-sync";
import { signOutIdentitySession } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { forgetDeviceKey } from "@bibliothecadao/eternum";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { DEVICES_PATH } from "./profile/settings-route";
import { useRequestSignIn } from "./sign-in/connect";

const buttonClass =
  "rounded-thumb border border-kit-gold/40 px-3 py-2 font-body text-sm text-kit-gold hover:bg-kit-gold/10 disabled:opacity-50";

export interface AccountStatePromptView {
  line: string;
  pending: boolean;
  error: string | null;
  actions: readonly ({ label: string } & ({ href: string } | { press: () => void }))[];
}

interface RemovedDevice {
  line: string;
  label: string;
  pending: boolean;
  error: string | null;
  signInAgain: () => void;
}

export const useRemovedDevice = (): RemovedDevice | null => {
  const isRemoved = isAccountStatePrompt(useAccountStore((store) => store.provisioningError));
  const requestSignIn = useRequestSignIn();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isRemoved) return null;
  const signInAgain = async () => {
    setPending(true);
    setError(null);
    try {
      forgetDeviceKey(localStorage);
      await signOutIdentitySession();
      requestSignIn();
    } catch (cause) {
      console.error("sign_out_failed", { error: cause });
      setError(failureLine("identity"));
    } finally {
      setPending(false);
    }
  };
  return {
    line: words.profile.deviceRemovedLine,
    label: pending ? words.profile.signingOut : words.profile.signInAgain,
    pending,
    error,
    signInAgain: () => void signInAgain(),
  };
};

export const useAccountStatePrompt = (onRetry?: () => void): AccountStatePromptView | null => {
  const isAtDeviceLimit = useAccountStore((store) => store.provisioningError === DEVICE_LIMIT_REACHED);
  const removed = useRemovedDevice();
  if (isAtDeviceLimit)
    return {
      line: words.doorway.deviceLimit,
      pending: false,
      error: null,
      actions: [
        { label: words.doorway.removeDevice, href: DEVICES_PATH },
        ...(onRetry ? [{ label: words.tryAgain, press: onRetry }] : []),
      ],
    };
  if (!removed) return null;
  const { line, label, pending, error, signInAgain } = removed;
  return { line, pending, error, actions: [{ label, press: signInAgain }] };
};

export const AccountStatePrompt = ({ onRetry }: { onRetry?: () => void }) => {
  const prompt = useAccountStatePrompt(onRetry);
  if (!prompt) return null;
  return (
    <div className="flex flex-col gap-1.5 rounded-thumb border border-kit-gold/40 p-3 text-sm text-kit-gold/80">
      <span>{prompt.line}</span>
      {prompt.actions.map((action) =>
        "href" in action ? (
          <a key={action.label} href={action.href} target="_blank" rel="noopener noreferrer" className={buttonClass}>
            {action.label}
          </a>
        ) : (
          <button
            key={action.label}
            type="button"
            disabled={prompt.pending}
            onClick={action.press}
            className={buttonClass}
          >
            {action.label}
          </button>
        ),
      )}
      {prompt.error ? <span className="text-sm text-danger">{prompt.error}</span> : null}
    </div>
  );
};
