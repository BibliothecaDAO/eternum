import { chip, notice, paneGroup, paneLine, switchNode } from "@/three/ui/ui-kit";
import type { UiBox, UiChildren, UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { ALERT_ICONS, type AlertSettings } from "@/shell/profile/alert-settings";
import { serviceFailure } from "./service-failure";

const NOTICE_LINES = {
  get blocked() {
    return words.profile.blockedLine;
  },
  get install() {
    return words.alertSettings.installFirst;
  },
  get "brave-push-off"() {
    return words.profile.bravePushOff;
  },
  get remind() {
    return words.alertSettings.reminder;
  },
};

export const alertLines = (alerts: AlertSettings): UiChildren => [
  ...alerts.notices.map(alertNotice),
  ...alerts.groups.map((group) => alertGroup(group, alerts)),
];

const alertGroup = ({ label, rows }: AlertSettings["groups"][number], alerts: AlertSettings): UiBox | null =>
  paneGroup(
    label,
    rows.map(({ kind, label: title, on }) =>
      paneLine({
        key: kind,
        lead: iconUrl(ALERT_ICONS[kind]),
        title,
        faint: alerts.device.state !== "on",
        end: [switchNode({ label: title, on, disabled: !alerts.ready, change: () => alerts.toggle(kind) })],
      }),
    ),
  );

const deviceBarrier = ({ state }: AlertSettings["device"]): UiNode | undefined => {
  if (state === "install") return chip(words.profile.install, { iconUrl: iconUrl("monitor") });
  if (state === "blocked") return chip(words.profile.blocked, { iconUrl: iconUrl("lock"), tint: "warn" });
  return undefined;
};

export const deviceControl = (device: AlertSettings["device"], label: string): UiNode =>
  deviceBarrier(device) ?? deviceSwitch(device, label);

const deviceSwitch = ({ state, toggle }: AlertSettings["device"], label: string): UiNode =>
  switchNode({
    label,
    on: state === "on",
    disabled: state === "saving" || state === "unavailable",
    change: () => void toggle(),
  });

const alertNotice = (given: AlertSettings["notices"][number]): UiNode =>
  given.kind === "failed"
    ? serviceFailure("notifications", given.retry)
    : notice({ tint: "warn", line: NOTICE_LINES[given.kind] });
