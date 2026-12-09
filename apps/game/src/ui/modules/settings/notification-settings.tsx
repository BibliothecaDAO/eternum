import { sharedWords } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useNotificationPreferences } from "@/hooks/use-notification-preferences";
import { useThisDevice, type ThisDeviceState } from "@/shell/profile/this-device";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { HudChip, HudLoading, HudNotice, HudSelect, HudSetting, HudSwitch } from "@/ui/design-system/kit/hud-elements";
import { NOTIFICATION_LEVELS, type NotificationLevel } from "@bibliothecadao/notifications";

/**
 * Notifications in the game's Settings, on the HUD sheet: the same three levels and This device as the profile's
 * card, read and saved through the same hooks.
 */
export const NotificationSettings = () => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const preferences = useNotificationPreferences(owner);
  const device = useThisDevice(owner);
  const level = preferences.saved?.level;
  return (
    <>
      <HudSetting name={words.profile.notifications}>
        <HudSelect<NotificationLevel | "">
          label={words.profile.notifications}
          value={level ?? ""}
          options={[
            ...(level ? [] : [{ value: "" as const, label: sharedWords.unknown, disabled: true }]),
            ...NOTIFICATION_LEVELS.map((id) => ({ value: id, label: words.level[id] })),
          ]}
          disabled={identity.status === "loading" || preferences.status !== "ready"}
          onChange={(next) => next && void preferences.save(next)}
        />
      </HudSetting>
      <HudSetting name={words.profile.thisDevice}>
        <DeviceEnd state={device.state} onToggle={device.toggle} />
      </HudSetting>
      {device.state === "blocked" && <HudNotice tone="warn" line={words.profile.blockedLine} />}
      {preferences.status === "error" && (
        <HudNotice tone="bad" line={failureLine("notifications")} retry={() => preferences.reload()} />
      )}
      {device.failed && <HudNotice tone="bad" line={failureLine("notifications")} />}
    </>
  );
};

/** The device row's end: the switch, its step while it saves, or what stands in its way. */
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
