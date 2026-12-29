import { useState } from "react";

import { words } from "@/ui/design-system/kit/words";

import { deviceLines } from "./device-lines";
import { windowBanner, questionWindow, smallWindow } from "./small-window";
import type { DevicesView, DeviceView } from "./use-devices";
import { useSmallWindow } from "./window-slot";

export const DevicesWindow = ({ view, onClose }: { view: DevicesView; onClose: () => void }) => {
  const [asked, setAsked] = useState<DeviceView | null>(null);
  useSmallWindow(
    asked
      ? removalQuestion(asked, view.remove, () => setAsked(null))
      : smallWindow({
          banner: windowBanner("dawn-gate", "lock", words.profile.settings),
          title: words.profile.devices,
          close: onClose,
          body: () => deviceLines(view, setAsked),
        }),
  );
  return null;
};

export const removalQuestion = ({ key, name }: DeviceView, remove: (key: string) => void, answered: () => void) =>
  questionWindow({
    banner: windowBanner("dawn-gate", "lock", words.profile.settings),
    title: words.profile.removeAsk(name),
    line: words.profile.removeCost,
    verb: words.profile.remove,
    kind: "danger",
    keep: answered,
    act: () => {
      answered();
      remove(key);
    },
  });
