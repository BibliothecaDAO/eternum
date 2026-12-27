import { useEffect } from "react";

import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useNotificationPreferences } from "@/hooks/use-notification-preferences";

import { startPushForegroundLifecycle } from "./push-foreground-lifecycle";

export const MatchAlerts = () => {
  const identity = useIdentitySession();
  if (identity.status === "loading") return null;
  const owner = notificationOwnerOf(identity.session);
  return <AlertsOf key={owner ?? "anonymous"} owner={owner} />;
};

const AlertsOf = ({ owner }: { owner: string | null }) => {
  useNotificationPreferences(owner);
  useEffect(() => {
    if (owner) return startPushForegroundLifecycle(owner);
  }, [owner]);
  return null;
};
