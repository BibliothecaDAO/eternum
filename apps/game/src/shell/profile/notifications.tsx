import { words } from "@/ui/design-system/kit/words";
import { Icon as SemanticIcon } from "@/ui/design-system/icon";
import { cn } from "@/ui/design-system/atoms/lib/utils";

import { AppChip, AppSetting, AppSwitch } from "@/ui/design-system/kit/app-elements";

import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { ALERT_ICONS, useAlertSettings } from "./alert-settings";
import type { ThisDeviceState } from "./this-device";

export const NotificationsCard = () => {
  const settings = useAlertSettings();
  const { device } = settings;
  return (
    <section className="flex flex-col gap-3">
      <p className="text-app-body text-app-muted">{words.alertSettings.line}</p>
      <div className="-mx-5">
        <AppSetting
          icon="monitor"
          name={words.profile.thisDevice}
          control={<DeviceEnd state={device.state} onToggle={device.toggle} />}
        />
      </div>
      {settings.notices.map((notice) => (
        <AlertNoticeLine key={notice.kind} notice={notice} />
      ))}
      {settings.groups.map((group) => (
        <section key={group.group} aria-label={group.label} className={cn(!settings.ready && "opacity-50")}>
          <h3 className="text-app-label uppercase tracking-wide text-app-muted">{group.label}</h3>
          <div className="-mx-5">
            {group.rows.map((row) => (
              <AppSetting
                key={row.kind}
                icon={ALERT_ICONS[row.kind]}
                name={row.label}
                control={
                  <AppSwitch
                    label={row.label}
                    checked={row.on}
                    disabled={!settings.ready}
                    onChange={() => settings.toggle(row.kind)}
                  />
                }
              />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
};

const DeviceEnd = ({ state, onToggle }: { state: ThisDeviceState; onToggle: () => Promise<unknown> }) => {
  switch (state) {
    case "install":
      return <AppChip icon="monitor">{words.profile.install}</AppChip>;
    case "blocked":
      return (
        <AppChip tone="warn" icon="lock">
          {words.profile.blocked}
        </AppChip>
      );
    case "unavailable":
      return <AppSwitch label={words.profile.thisDevice} checked={false} disabled />;
    case "saving":
      return <SemanticIcon name="refresh" size={24} className="animate-spin" />;
    default:
      return <AppSwitch label={words.profile.thisDevice} checked={state === "on"} onChange={() => void onToggle()} />;
  }
};

const noticeLines = {
  blocked: words.profile.blockedLine,
  "brave-push-off": words.profile.bravePushOff,
  remind: words.alertSettings.reminder,
};

const AlertNoticeLine = ({ notice }: { notice: ReturnType<typeof useAlertSettings>["notices"][number] }) => {
  if (notice.kind === "failed")
    return <ServiceFailure service="notifications" error={notice.error} retry={notice.retry} />;
  const line = noticeLines[notice.kind];
  return <p className="text-app-body text-app-warn">{line}</p>;
};
