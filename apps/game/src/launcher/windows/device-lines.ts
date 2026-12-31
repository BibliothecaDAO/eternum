import { windowKit } from "@/three/game-ui/window-kit";
import { text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { serviceFailure } from "./service-failure";
import type { DevicesView, DeviceView } from "./use-devices";

export const deviceLines = (
  { devices, removing, retry }: DevicesView,
  ask: (device: DeviceView) => void,
): UiChildren => [
  devices &&
    !devices.some(({ isThis }) => isThis) &&
    windowKit().paneLine({
      lead: courtIcon("monitor"),
      title: words.profile.thisDevice,
      detail: words.settings.deviceAddedLater,
    }),
  ...(devices ?? []).map((device) => deviceLine(device, removing, ask)),
  retry && serviceFailure("devices", retry),
  !devices && !retry && windowKit().loadingRows(words.profile.devices, 1),
  windowKit().read(words.settings.deviceAdded),
];

const deviceLine = (device: DeviceView, removing: string | null, ask: (device: DeviceView) => void): UiBox => {
  const line = { key: device.key, lead: courtIcon("monitor"), title: device.name } as const;
  if (device.isThis)
    return windowKit().paneLine({
      ...line,
      end: [text(words.settings.deviceInUse, windowKit().look.type.labelStrong, windowKit().look.tone.good)],
    });
  const remove = windowKit().button(words.profile.remove, () => ask(device), {
    size: "small",
    disabled: removing !== null,
    busy: removing === device.key ? words.profile.removing : undefined,
  });
  return windowKit().paneLine({ ...line, end: [remove] });
};
