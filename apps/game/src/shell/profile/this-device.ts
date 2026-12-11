import { useCallback, useEffect, useState } from "react";

import { identityClient } from "@/hooks/context/identity-session";
import { isAppleMobile, isBravePushOff, isInstalledApp, runsServiceWorker } from "@/pwa/browser-capabilities";
import { notificationWorkerRequest, readLocalNotificationDevice } from "@/pwa/local-notification-client";
import { disablePushNotifications, enablePushNotifications, readPushDevice } from "@/pwa/push-notification-client";
import { iosAppBridge } from "@/pwa/ios-app-bridge";
import { disableIosAppPush, enableIosAppPush, iosAppPushState } from "@/pwa/ios-app-push";
import type { PushConfiguration } from "@bibliothecadao/notifications";

/**
 * Whether this phone or browser gets the account's alerts, as one switch: on, off, saving, or what stands in its way
 * (an iPhone browser needs the installed app; a browser that blocks alerts; one that cannot show them).
 */
export type ThisDeviceState = "on" | "off" | "saving" | "install" | "blocked" | "unavailable";

type DeviceFailure = "brave-push-off" | "failed";

const blockerOf = (): ThisDeviceState | null => {
  if (isAppleMobile() && !isInstalledApp()) return "install";
  if (!window.isSecureContext || typeof Notification === "undefined" || !runsServiceWorker()) return "unavailable";
  if (Notification.permission === "denied") return "blocked";
  return null;
};

/** Delivered here when the background registration or the running-page delivery holds this account. */
const readOn = async (owner: string): Promise<boolean> => {
  const [push, local] = await Promise.all([readPushDevice(), readLocalNotificationDevice(owner)]);
  return (push?.state === "active" && push.owner === owner) || local !== null;
};

/**
 * The device switch over the two deliveries: background alerts when the server sends them, else alerts while a game
 * page runs. Turning it on asks the browser's permission inside the tap; turning it off stops both. A failure turns
 * the switch back and is returned as the reason. In the iOS app the switch is the app's own push (ios-app-push.ts).
 */
export const useThisDevice = (owner: string | null) => {
  const [state, setState] = useState<ThisDeviceState>(() => (iosAppBridge() ? "off" : (blockerOf() ?? "off")));
  const [config, setConfig] = useState<PushConfiguration | null>(null);
  const [failure, setFailure] = useState<DeviceFailure | null>(null);

  /** Reads what this device does now, shows it and returns it. */
  const refresh = useCallback(async (): Promise<ThisDeviceState> => {
    const app = iosAppBridge();
    const next: ThisDeviceState = app
      ? owner
        ? await iosAppPushState(app, owner)
        : "off"
      : (blockerOf() ?? (owner && (await readOn(owner)) ? "on" : "off"));
    setState(next);
    return next;
  }, [owner]);

  useEffect(() => {
    void refresh().catch(() => setState("off"));
    void identityClient.getPushConfiguration().then(setConfig, () => setConfig(null));
    const onFocus = () => void refresh().catch(() => setState("off"));
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  /** Turns this device on or off and returns where it stands once that settled: "on" only when it is delivering. */
  const toggle = async (): Promise<ThisDeviceState> => {
    if (!owner || (state !== "on" && state !== "off")) return state;
    const turningOn = state === "off";
    setState("saving");
    setFailure(null);
    try {
      const app = iosAppBridge();
      if (app && turningOn) await enableIosAppPush(app, owner, config);
      else if (app) await disableIosAppPush();
      else if (turningOn && config?.enabled)
        await enablePushNotifications(owner, config.publicKey, config.gameAlerts, config.directMessages);
      else if (turningOn) {
        if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted")
          throw new Error("permission_refused");
        await notificationWorkerRequest(owner, "enable");
      } else {
        await disablePushNotifications(owner);
        await notificationWorkerRequest(owner, "disable");
      }
    } catch (cause) {
      console.error("notification_device_failed", { error: cause instanceof Error ? cause.message : cause });
      setFailure(turningOn && isBravePushOff(cause) ? "brave-push-off" : "failed");
    }
    return refresh().catch(() => {
      const fallback = turningOn ? "off" : "on";
      setState(fallback);
      return fallback;
    });
  };

  return { state, toggle, failure };
};
