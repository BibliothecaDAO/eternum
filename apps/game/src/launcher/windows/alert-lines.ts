import { windowKit } from "@/three/game-ui/window-kit";
import type { UiBox, UiChildren, UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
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
  windowKit().paneGroup(
    label,
    rows.map(({ kind, label: title, on }) =>
      windowKit().paneLine({
        key: kind,
        lead: courtIcon(ALERT_ICONS[kind]),
        title,
        faint: alerts.device.state !== "on",
        end: [windowKit().switch({ label: title, on, disabled: !alerts.ready, change: () => alerts.toggle(kind) })],
      }),
    ),
  );

const deviceBarrier = ({ state }: AlertSettings["device"]): UiNode | undefined => {
  if (state === "install") return windowKit().chip(words.profile.install, { iconUrl: courtIcon("monitor") });
  if (state === "blocked") return windowKit().chip(words.profile.blocked, { iconUrl: courtIcon("lock"), tint: "warn" });
  return undefined;
};

export const deviceControl = (device: AlertSettings["device"], label: string): UiNode =>
  deviceBarrier(device) ?? deviceSwitch(device, label);

const deviceSwitch = ({ state, toggle }: AlertSettings["device"], label: string): UiNode =>
  windowKit().switch({
    label,
    on: state === "on",
    disabled: state === "saving" || state === "unavailable",
    change: () => void toggle(),
  });

const alertNotice = (given: AlertSettings["notices"][number]): UiNode =>
  given.kind === "failed"
    ? serviceFailure("notifications", given.retry)
    : windowKit().notice({ tint: "warn", line: NOTICE_LINES[given.kind] });
