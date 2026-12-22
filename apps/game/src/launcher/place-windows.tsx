import { type ReactNode, useState } from "react";

import { usePlaceWindow } from "./use-place-view";
import type { SmallWindow } from "./windows/small-window";
import { WindowSlot } from "./windows/window-slot";

export const PlaceWindows = ({ children }: { children: ReactNode }) => {
  const [shown, show] = useState<SmallWindow | null>(null);
  return (
    <WindowSlot value={show}>
      {children}
      {shown && <OpenWindow {...shown} />}
    </WindowSlot>
  );
};

const OpenWindow = ({ dialog, close }: SmallWindow) => {
  usePlaceWindow(dialog, close);
  return null;
};
