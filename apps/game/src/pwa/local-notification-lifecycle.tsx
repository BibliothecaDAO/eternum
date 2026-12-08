import { reconcilePushAccount } from "./push-notification-client";
import { useEffect, useState } from "react";
import { notificationOwnerOf, useIdentitySession, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useNotificationPreferences } from "@/hooks/use-notification-preferences";
import { runsServiceWorker } from "./browser-capabilities";
import { notificationWorkerRequest, reportNotificationDeliveryError } from "./local-notification-client";
import { startPushForegroundLifecycle } from "./push-foreground-lifecycle";
import { iosAppBridge } from "./ios-app-bridge";
import { listenForIosAppPushTaps, reconcileIosAppPush } from "./ios-app-push";
import { NOTIFICATION_ATTENTION, RETRY } from "@/ui/design-system/kit/words";

/**
 * Keeps account preferences available outside Settings and revokes local device delivery on logout/account switch. In
 * the iOS app it also keeps the app's push registration to the signed-in account and opens the alerts the player taps,
 * once the session is known: a tap from a cold start waits for it.
 */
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
    if (!owner) return;
    return startPushForegroundLifecycle(owner);
  }, [owner]);
  useEffect(() => {
    const app = iosAppBridge();
    if (!app || !ready) return;
    void reconcileIosAppPush(app, owner ?? null).catch(reportNotificationDeliveryError);
    const taps = listenForIosAppPushTaps(app);
    return () => void taps.remove();
  }, [ready, owner]);
  return (
    <>
      {ready && <LoadPreferences key={owner ?? "anonymous"} owner={owner} />}
      {detachOwner && (
        <aside
          role="alert"
          className="fixed bottom-4 left-4 z-[200] max-w-sm rounded border border-kit-gold/40 bg-kit-shade p-3 text-sm text-kit-gold"
        >
          {NOTIFICATION_ATTENTION}
          <button
            type="button"
            className="ml-2 underline"
            onClick={() => {
              void reconcilePushAccount()
                .then(() => detach(detachOwner))
                .catch(reportNotificationDeliveryError);
            }}
          >
            {RETRY}
          </button>
        </aside>
      )}
    </>
  );
}

function LoadPreferences({ owner }: { owner: string | null }) {
  useNotificationPreferences(owner);
  return null;
}
