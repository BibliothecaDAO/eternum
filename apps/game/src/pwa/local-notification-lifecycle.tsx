import { reconcilePushAccount } from "./push-notification-client";
import { useEffect, useState } from "react";
import { notificationOwnerOf, useIdentitySession, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { runsServiceWorker } from "./browser-capabilities";
import { notificationWorkerRequest, reportNotificationDeliveryError } from "./local-notification-client";
import { iosAppBridge } from "./ios-app-bridge";
import { listenForIosAppPushTaps, reconcileIosAppPush } from "./ios-app-push";
import { useAlertsAttention } from "./alerts-attention";

export function LocalNotificationLifecycle() {
  const identity = useIdentitySession();
  const ready = identity.status !== "loading";
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const [detachOwner, setDetachOwner] = useState<string | null>(null);
  const detach = async (owner: string) => {
    try {
      if (
        (await navigator.serviceWorker.getRegistration("/"))?.active &&
        notificationOwnerOf(useIdentitySessionStore.getState().session) !== owner
      )
        await notificationWorkerRequest(owner, "disable");
      await reconcilePushAccount();
      setDetachOwner((pending) => (pending === owner ? null : pending));
    } catch (error) {
      setDetachOwner(owner);
      reportNotificationDeliveryError(error);
    }
  };
  useEffect(() => {
    return useIdentitySessionStore.subscribe((next, previous) => {
      const oldOwner = notificationOwnerOf(previous.session);
      if (!oldOwner || oldOwner === notificationOwnerOf(next.session) || !runsServiceWorker()) return;
      void detach(oldOwner);
    });
  }, []);
  useEffect(() => {
    if (!ready) return;
    void reconcilePushAccount().catch((error) => {
      setDetachOwner(owner ?? "0x0");
      reportNotificationDeliveryError(error);
    });
  }, [ready, owner]);
  useEffect(() => {
    if (!detachOwner) return;
    const retry = () =>
      void reconcilePushAccount()
        .then(() => detach(detachOwner))
        .catch(reportNotificationDeliveryError);
    useAlertsAttention.setState({ retry });
    return () => useAlertsAttention.setState({ retry: null });
  }, [detachOwner]);
  useEffect(() => {
    const app = iosAppBridge();
    if (!app || !ready) return;
    void reconcileIosAppPush(app, owner ?? null).catch(reportNotificationDeliveryError);
    const taps = listenForIosAppPushTaps(app);
    return () => void taps.remove();
  }, [ready, owner]);
  return null;
}
