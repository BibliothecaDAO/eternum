import { button, loadingRows, paneLine, read, TONE, TYPE } from "@/three/ui/ui-kit";
import { text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { serviceFailure } from "./service-failure";
import type { DevicesView, DeviceView } from "./use-devices";

export const deviceLines = (
  { devices, removing, retry }: DevicesView,
  ask: (device: DeviceView) => void,
): UiChildren => [
  devices &&
    !devices.some(({ isThis }) => isThis) &&
    paneLine({
      lead: iconUrl("monitor"),
      title: words.profile.thisDevice,
      detail: words.settings.deviceAddedLater,
    }),
  ...(devices ?? []).map((device) => deviceLine(device, removing, ask)),
  retry && serviceFailure("devices", retry),
  !devices && !retry && loadingRows(words.profile.devices, 1),
  read(words.settings.deviceAdded),
];

const deviceLine = (device: DeviceView, removing: string | null, ask: (device: DeviceView) => void): UiBox => {
  const line = { key: device.key, lead: iconUrl("monitor"), title: device.name } as const;
  if (device.isThis) return paneLine({ ...line, end: [text(words.settings.deviceInUse, TYPE.labelStrong, TONE.good)] });
  const remove = button(words.profile.remove, () => ask(device), {
    size: "small",
    disabled: removing !== null,
    busy: removing === device.key ? words.profile.removing : undefined,
  });
  return paneLine({ ...line, end: [remove] });
};
