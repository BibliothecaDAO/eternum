import { useState } from "react";

import { button, icon, loadingRows } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { serviceFailure } from "./service-failure";
import { settingRow } from "./setting-row";
import { questionWindow, smallWindow } from "./small-window";
import type { DevicesView, DeviceView } from "./use-devices";
import { useSmallWindow } from "./window-slot";

export const DevicesWindow = ({ view, onClose }: { view: DevicesView; onClose: () => void }) => {
  const [asked, setAsked] = useState<DeviceView | null>(null);
  const keep = () => setAsked(null);
  useSmallWindow(
    asked
      ? questionWindow({
          title: words.profile.removeAsk(asked.name),
          line: words.profile.removeCost,
          verb: words.profile.remove,
          kind: "danger",
          keep,
          act: () => {
            keep();
            view.remove(asked.key);
          },
        })
      : smallWindow({ title: words.profile.devices, close: onClose, gap: 6, body: () => deviceRows(view, setAsked) }),
  );
  return null;
};

const deviceRows = ({ devices, removing, retry }: DevicesView, ask: (device: DeviceView) => void) => [
  devices &&
    !devices.some(({ isThis }) => isThis) &&
    settingRow({ lead: "monitor", title: words.profile.thisDevice, detail: words.profile.notAdded }),
  ...(devices ?? []).map((device) => deviceRow(device, removing, ask)),
  retry && serviceFailure("devices", retry),
  !devices && !retry && loadingRows(words.profile.devices, 2),
];

const deviceRow = (device: DeviceView, removing: string | null, ask: (device: DeviceView) => void): UiBox => {
  const row = { key: device.key, lead: "monitor", title: device.name } as const;
  if (device.isThis) return settingRow({ ...row, mark: icon(iconUrl("check"), 24) });
  const remove = button(words.profile.remove, () => ask(device), {
    kind: "danger",
    size: "small",
    disabled: removing !== null,
    busy: removing === device.key ? words.profile.removing : undefined,
  });
  return settingRow({ ...row, controls: [remove] });
};
