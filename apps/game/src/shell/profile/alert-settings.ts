import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useNotificationPreferences } from "@/hooks/use-notification-preferences";
import {
  groupOf,
  listedKinds,
  pushesKind,
  type NotificationChoices,
  type NotificationGroup,
  type NotificationKind,
} from "@bibliothecadao/notifications";
import { sharedWords } from "@bibliothecadao/types";
import type { IconMeaning } from "@/ui/design-system/icon";
import { type ThisDeviceState, useThisDevice } from "./this-device";

interface AlertRow {
  kind: NotificationKind;
  label: string;
  on: boolean;
}

interface AlertGroup {
  group: NotificationGroup;
  label: string;
  rows: AlertRow[];
}

export const alertGroups = (choices: NotificationChoices): AlertGroup[] =>
  (Object.keys(sharedWords.alerts.groups) as NotificationGroup[])
    .map((group) => ({
      group,
      label: sharedWords.alerts.groups[group],
      rows: listedKinds()
        .filter((kind) => groupOf(kind) === group)
        .map((kind) => ({ kind, label: sharedWords.alerts.settings[kind], on: pushesKind(choices, kind) })),
    }))
    .filter((group) => group.rows.length > 0);

const wantsAnyAlert = (choices: NotificationChoices): boolean =>
  listedKinds().some((kind) => pushesKind(choices, kind));

const canStillAlert = (state: ThisDeviceState): boolean => state === "off" || state === "install";

type AlertNotice =
  | { kind: "blocked" }
  | { kind: "install" }
  | { kind: "brave-push-off" }
  | { kind: "failed"; error: unknown; retry: (() => void) | undefined }
  | { kind: "remind" };

const deviceNoticeOf = (device: ReturnType<typeof useThisDevice>, remind: boolean): AlertNotice | null => {
  if (device.state === "blocked") return { kind: "blocked" };
  if (device.state === "install") return { kind: "install" };
  if (device.failure === "brave-push-off") return { kind: "brave-push-off" };
  if (device.failure === "failed") return { kind: "failed", error: null, retry: undefined };
  return remind ? { kind: "remind" } : null;
};

const alertNoticesOf = (
  device: ReturnType<typeof useThisDevice>,
  preferences: ReturnType<typeof useNotificationPreferences>,
  remind: boolean,
): AlertNotice[] => {
  const deviceNotice = deviceNoticeOf(device, remind);
  if (preferences.status !== "error") return deviceNotice ? [deviceNotice] : [];
  const readFailed: AlertNotice = { kind: "failed", error: preferences.error, retry: () => void preferences.reload() };
  return deviceNotice?.kind === "blocked" || deviceNotice?.kind === "install"
    ? [deviceNotice, readFailed]
    : [readFailed];
};

export const useAlertSettings = () => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const preferences = useNotificationPreferences(owner);
  const device = useThisDevice(owner);
  const choices = preferences.saved?.choices ?? {};
  const remind = owner !== null && preferences.saved !== null && canStillAlert(device.state) && wantsAnyAlert(choices);
  return {
    groups: alertGroups(choices),
    ready: identity.status !== "loading" && preferences.status === "ready",
    toggle: (kind: NotificationKind) => void preferences.save({ ...choices, [kind]: !pushesKind(choices, kind) }),
    owner,
    device,
    preferences,
    remind,
    notices: alertNoticesOf(device, preferences, remind),
  };
};

export type AlertSettings = ReturnType<typeof useAlertSettings>;

export const ALERT_ICONS = {
  "guard-attacked": "defend",
  "guard-fell": "skull",
  "aspect-site-attacked": "attack",
  "site-lost": "flag",
  "day-open": "sun",
  "army-rested": "stamina",
  "site-vulnerable": "deep-crystal",
  deliveries: "transfer",
  "season-results": "crown",
  "direct-message": "chat",
  mention: "chat",
} as const satisfies Record<NotificationKind, IconMeaning>;
