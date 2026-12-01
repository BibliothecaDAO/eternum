import { useEffect, useState } from "react";

import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { loadOpening, seeLine, useOpeningStore } from "@/ui/features/frontier/opening/opening-store";
import type { ACCOUNT_OPENING_MOMENTS } from "@realms-world/identity";

type StandingPrompt = (typeof ACCOUNT_OPENING_MOMENTS)[number];

const useUnanswered = (prompt: StandingPrompt): boolean => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  useEffect(() => {
    if (identity.status === "loading") return;
    void loadOpening(owner);
  }, [identity.status, owner]);
  return useOpeningStore(
    (opening) =>
      identity.status === "signed-in" &&
      owner !== null &&
      opening.owner === owner &&
      opening.status === "ready" &&
      !opening.seen.has(prompt),
  );
};

export const useStandingPrompt = (prompt: StandingPrompt, due: boolean): { open: boolean; close: () => void } => {
  const unanswered = useUnanswered(prompt);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!due) return setOpen(false);
    if (!unanswered) return;
    setOpen(true);
    void seeLine(prompt);
  }, [due, prompt, unanswered]);
  return { open: open && due, close: () => setOpen(false) };
};
