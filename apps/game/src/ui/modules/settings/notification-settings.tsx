import { sharedWords } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { useAlertSettings } from "@/shell/profile/alert-settings";
import type { ThisDeviceState } from "@/shell/profile/this-device";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { HudChip, HudLoading, HudNotice, HudPanel, HudSetting, HudSwitch } from "@/ui/design-system/kit/hud-elements";

export const NotificationSettings = () => {
  const settings = useAlertSettings();
  const { device } = settings;
  const deviceOn = device.state === "on";
  return (
    <>
      <HudSetting name={words.profile.thisDevice}>
        <DeviceEnd state={device.state} onToggle={device.toggle} />
      </HudSetting>
      {settings.notices.map((notice) => (
        <AlertNoticeLine key={notice.kind} notice={notice} />
      ))}
      <HudPanel
        key={deviceOn ? "on" : "off"}
        kind="section"
        title={words.alertSettings.fold}
        defaultCollapsed={!deviceOn}
      >
        <AlertSwitches settings={settings} />
      </HudPanel>
    </>
  );
};

const AlertNoticeLine = ({ notice }: { notice: ReturnType<typeof useAlertSettings>["notices"][number] }) => {
  if (notice.kind === "blocked") return <HudNotice tone="warn" line={words.profile.blockedLine} />;
  if (notice.kind === "brave-push-off") return <HudNotice tone="warn" line={words.profile.bravePushOff} />;
  if (notice.kind === "remind")
    return <HudNotice tone="warn" icon="notifications" line={words.alertSettings.reminder} />;
  return <HudNotice tone="bad" line={failureLine("notifications")} retry={notice.retry} />;
};

const AlertSwitches = ({ settings }: { settings: ReturnType<typeof useAlertSettings> }) => (
  <>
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
