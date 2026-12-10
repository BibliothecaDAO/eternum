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
import { useThisDevice } from "./this-device";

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

type AlertNotice =
  | { kind: "blocked" }
  | { kind: "failed"; error: unknown; retry: (() => void) | undefined }
  | { kind: "remind" }
  | null;

const alertNoticeOf = (
  device: ReturnType<typeof useThisDevice>,
  preferences: ReturnType<typeof useNotificationPreferences>,
  remind: boolean,
): AlertNotice => {
  if (device.state === "blocked") return { kind: "blocked" };
  if (preferences.status === "error")
    return { kind: "failed", error: preferences.error, retry: () => void preferences.reload() };
  if (device.failed) return { kind: "failed", error: null, retry: undefined };
  return remind ? { kind: "remind" } : null;
};

export const useAlertSettings = () => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const preferences = useNotificationPreferences(owner);
  const device = useThisDevice(owner);
  const choices = preferences.saved?.choices ?? {};
  const remind = owner !== null && preferences.saved !== null && device.state === "off" && wantsAnyAlert(choices);
  return {
    groups: alertGroups(choices),
    ready: identity.status !== "loading" && preferences.status === "ready",
    toggle: (kind: NotificationKind) => void preferences.save({ ...choices, [kind]: !pushesKind(choices, kind) }),
    turnOn: (kinds: readonly NotificationKind[]) => {
      if (kinds.every((kind) => pushesKind(choices, kind))) return;
      void preferences.save({ ...choices, ...Object.fromEntries(kinds.map((kind) => [kind, true])) });
    },
    owner,
    device,
    preferences,
    remind,
    notice: alertNoticeOf(device, preferences, remind),
  };
};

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
