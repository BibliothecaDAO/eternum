import { type Session, SOCIAL_PROVIDERS } from "@realms-world/identity";
import { useEffect, useState } from "react";

import { identityClient } from "@/hooks/context/identity-session";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { SIGN_IN_PROVIDER_MARKS } from "@/shell/sign-in/provider-marks";

export interface SignInMethod {
  icon: IconMeaning;
  name: string;
}

export const useSignInMethods = (user: Session["user"] | null): readonly SignInMethod[] => {
  const id = user?.id;
  const [providers, setProviders] = useState<readonly string[] | null>(null);
  useEffect(() => {
    if (id === undefined) return;
    let active = true;
    setProviders(null);
    identityClient.listSignInProviders().then(
      (listed) => active && setProviders(listed),
      (cause: unknown) => {
        console.error("identity_sign_in_methods_failed", cause);
        if (active) setProviders([]);
      },
    );
    return () => {
      active = false;
    };
  }, [id]);
  if (!user || providers === null) return [];
  const linked = SOCIAL_PROVIDERS.filter((provider) => providers.includes(provider)).map((provider) => ({
    icon: SIGN_IN_PROVIDER_MARKS[provider],
    name: words.signInProviderNames[provider],
  }));
  return user.emailVerified ? [...linked, { icon: "mail", name: words.signIn.email }] : linked;
};
