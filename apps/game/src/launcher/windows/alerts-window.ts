import { chip, read, TONE, TYPE, notice, switchNode } from "@/three/ui/ui-kit";
import { column, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { ALERT_ICONS, type AlertSettings } from "@/shell/profile/alert-settings";
import { serviceFailure } from "./service-failure";
import { settingRow } from "./setting-row";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const NOTICE_LINES = {
  blocked: words.profile.blockedLine,
  install: words.alertSettings.installFirst,
  "brave-push-off": words.profile.bravePushOff,
  remind: words.alertSettings.reminder,
};

export const AlertsWindow = ({ alerts, onClose }: { alerts: AlertSettings; onClose: () => void }) => {
  useSmallWindow(
    smallWindow({
      title: words.profile.notifications,
      close: onClose,
      body: () => [
        read(words.alertSettings.line),
        settingRow({
          lead: "monitor",
          title: words.profile.thisDevice,
          controls: [deviceBarrier(alerts.device) ?? deviceSwitch(alerts.device, words.profile.thisDevice)],
        }),
        ...alerts.notices.map(alertNotice),
        ...alerts.groups.map((group) => alertGroup(group, alerts)),
      ],
    }),
  );
  return null;
};

const alertGroup = ({ group, label, rows }: AlertSettings["groups"][number], alerts: AlertSettings): UiBox =>
  column(
    [
      text(label, TYPE.label, TONE.muted, { element: { tag: "h2" } }),
      ...rows.map(({ kind, label: title, on }) =>
        settingRow({
          key: kind,
          lead: ALERT_ICONS[kind],
          title,
          controls: [switchNode({ label: title, on, disabled: !alerts.ready, change: () => alerts.toggle(kind) })],
        }),
      ),
    ],
    { key: group, gap: 6, element: { tag: "section", label } },
  );

export const deviceBarrier = ({ state }: AlertSettings["device"]): UiNode | undefined => {
  if (state === "install") return chip(words.profile.install, { iconUrl: iconUrl("monitor") });
  if (state === "blocked") return chip(words.profile.blocked, { iconUrl: iconUrl("lock"), tint: "warn" });
  return undefined;
};

export const deviceSwitch = ({ state, toggle }: AlertSettings["device"], label: string): UiNode =>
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
