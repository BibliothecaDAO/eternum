import type { SocialProvider } from "@realms-world/identity";
import { useState } from "react";

import { SIGN_IN_PROVIDER_MARKS } from "@/shell/sign-in/provider-marks";
import { windowKit } from "@/three/game-ui/window-kit";
import { text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "./failure-text";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

interface StartWindowProps {
  sending: boolean;
  preparing: SocialProvider | null;
  opening: SocialProvider | null;
  error: string | null;
  providers: readonly SocialProvider[] | null;
  onProvider: (provider: SocialProvider) => void;
  onEmail: (email: string) => void;
  onClose: () => void;
}

export const StartWindow = (props: StartWindowProps) => {
  const { sending, providers, onEmail, onClose } = props;
  const email = useTypedEmail(sending, onEmail);
  useSmallWindow(
    smallWindow({
      title: words.app.signIn,
      close: onClose,
      body: () =>
        providers === null
          ? [windowKit().loadingRows(words.homeStep.loading), failureText(props.error)]
          : startLines(props, providers, email),
    }),
  );
  return null;
};

const startLines = (
  props: StartWindowProps,
  providers: readonly SocialProvider[],
  email: ReturnType<typeof useTypedEmail>,
): UiChildren => [
  ...providers.map((provider, index) => providerButton(props, provider, index === 0)),
  providers.length > 0 && windowKit().rule({ word: words.signIn.or }),
  windowKit().typingField({
    label: words.signIn.email,
    iconUrl: courtIcon("mail"),
    keyboard: "email",
    autofill: "email",
    value: email.typed,
    placeholder: words.signIn.emailExample,
    error: email.refusal?.line,
    focusWhen: email.refusal ? `refused-${email.refusal.times}` : undefined,
    onType: email.type,
    onKey: (key) => {
      if (key !== "Enter") return false;
      email.send();
      return true;
    },
  }),
  windowKit().button(words.signIn.sendCode, email.send, {
    kind: providers.length > 0 ? "secondary" : "primary",
    size: "largeOnPhone",
    busy: props.sending ? words.signIn.sending : undefined,
  }),
  text(words.signIn.firstSignIn, windowKit().look.type.label, windowKit().look.tone.muted, {
    align: "center",
    element: { tag: "p" },
  }),
  failureText(props.error),
];

const useTypedEmail = (sending: boolean, onEmail: (email: string) => void) => {
  const [typed, setTyped] = useState("");
  const [refusal, setRefusal] = useState<{ line: string; times: number } | null>(null);
  const send = () => {
    if (sending) return;
    const line = emailRefusal(typed.trim());
    if (line === null) onEmail(typed.trim());
    else setRefusal((last) => ({ line, times: (last?.times ?? 0) + 1 }));
  };
  const type = (next: string) => {
    setRefusal(null);
    setTyped(next);
  };
  return { typed, refusal, type, send };
};

const emailRefusal = (email: string): string | null => {
  const field = Object.assign(document.createElement("input"), { type: "email", required: true, value: email });
  return field.checkValidity() ? null : field.validationMessage;
};

const providerButton = (
  { sending, preparing, opening, onProvider }: StartWindowProps,
  provider: SocialProvider,
  first: boolean,
): UiBox => ({
  ...windowKit().button(words.signIn.continueWith(provider), () => onProvider(provider), {
    kind: first ? "primary" : "secondary",
    iconUrl: courtIcon(SIGN_IN_PROVIDER_MARKS[provider]),
    size: "largeOnPhone",
    disabled: sending,
    busy: busyWord(provider, preparing, opening),
  }),
  key: provider,
});

const busyWord = (provider: SocialProvider, preparing: SocialProvider | null, opening: SocialProvider | null) => {
  if (provider === opening) return words.signIn.opening(provider);
  if (provider === preparing) return words.signIn.preparing;
  return undefined;
};
