import { sharedWords } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { useAlertSettings } from "@/shell/profile/alert-settings";
import type { ThisDeviceState } from "@/shell/profile/this-device";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { HudChip, HudLoading, HudNotice, HudSetting, HudSwitch } from "@/ui/design-system/kit/hud-elements";

export const NotificationSettings = () => {
  const settings = useAlertSettings();
  const { device, preferences } = settings;
  return (
    <>
      <p className="text-hud-label text-hud-muted">{words.alertSettings.line}</p>
      <HudSetting name={words.profile.thisDevice}>
        <DeviceEnd state={device.state} onToggle={device.toggle} />
      </HudSetting>
      {settings.remind && <HudNotice tone="warn" icon="notifications" line={words.alertSettings.reminder} />}
      {device.state === "blocked" && <HudNotice tone="warn" line={words.profile.blockedLine} />}
      {preferences.status === "error" && (
        <HudNotice tone="bad" line={failureLine("notifications")} retry={() => preferences.reload()} />
      )}
      {device.failed && <HudNotice tone="bad" line={failureLine("notifications")} />}
      {settings.groups.map((group) => (
        <section key={group.group} aria-label={group.label} className="flex flex-col">
          <h3 className="pt-2 text-hud-label text-hud-muted">{group.label}</h3>
          {group.rows.map((row) => (
            <HudSetting key={row.kind} name={row.label}>
              <HudSwitch
                on={row.on}
                label={row.label}
                disabled={!settings.ready}
                onChange={() => settings.toggle(row.kind)}
              />
            </HudSetting>
          ))}
        </section>
      ))}
    </>
  );
};

const DeviceEnd = ({ state, onToggle }: { state: ThisDeviceState; onToggle: () => Promise<unknown> }) => {
  switch (state) {
    case "install":
      return <HudChip>{words.profile.install}</HudChip>;
    case "blocked":
      return <HudChip tone="warn">{words.profile.blocked}</HudChip>;
    case "unavailable":
      return <HudChip>{sharedWords.unknown}</HudChip>;
    case "saving":
      return <HudLoading line="" />;
    default:
      return <HudSwitch on={state === "on"} label={words.profile.thisDevice} onChange={() => void onToggle()} />;
  }
};
