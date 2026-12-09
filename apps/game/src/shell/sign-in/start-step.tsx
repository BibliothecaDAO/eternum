import { words } from "@/ui/design-system/kit/words";
import type { SocialProvider } from "@realms-world/identity";
import { useState, type FormEvent } from "react";

import { AppButton, AppField } from "@/ui/design-system/kit/app-elements";

import { FailureLine } from "./failure-line";
import { SIGN_IN_PROVIDER_MARKS } from "./provider-marks";

export const StartStep = ({
  sending,
  preparing,
  opening,
  error,
  providers,
  onProvider,
  onEmail,
}: {
  sending: boolean;
  preparing: SocialProvider | null;
  opening: SocialProvider | null;
  error: string | null;
  providers: readonly SocialProvider[];
  onProvider: (provider: SocialProvider) => void;
  onEmail: (email: string) => void;
}) => {
  const [email, setEmail] = useState("");
  const busyWord = (provider: SocialProvider) => {
    if (provider === opening) return words.signIn.opening(provider);
    if (provider === preparing) return words.signIn.preparing;
    return undefined;
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onEmail(email.trim());
  };
  return (
    <div className="flex flex-col gap-3.5">
      {providers.length > 0 && (
        <div className="signin-providers">
          {providers.map((provider) => (
            <AppButton
              key={provider}
              kind="secondary"
              size="lg"
              icon={SIGN_IN_PROVIDER_MARKS[provider]}
              className="w-full"
              onClick={() => onProvider(provider)}
              disabled={sending}
              busy={busyWord(provider)}
            >
              {words.signIn.continueWith(provider)}
            </AppButton>
          ))}
          <div className="signin-divider">{words.signIn.or}</div>
        </div>
      )}
      <form onSubmit={submit} className="flex flex-col gap-2.5">
        <AppField
          label={words.signIn.email}
          icon="mail"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={words.signIn.emailExample}
        />
        <AppButton
          kind={providers.length > 0 ? "secondary" : "primary"}
          size="lg"
          type="submit"
          icon="mail"
          className="w-full"
          busy={sending ? words.signIn.sending : undefined}
        >
          {words.signIn.sendCode}
        </AppButton>
      </form>
      <p className="text-app-label text-app-muted">{words.signIn.firstSignIn}</p>
      <FailureLine line={error} />
    </div>
  );
};
