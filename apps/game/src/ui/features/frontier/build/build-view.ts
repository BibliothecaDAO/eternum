import { words } from "@/ui/design-system/kit/words";

import { useBaneCut } from "../day/bane-mark";
import { useFrameSheet } from "../use-frame-sheet";
import { type BuildScreen, buildScreen } from "./build-screen";

export const BuildView = (view: Omit<BuildScreen, "bane">) => {
  const bane = useBaneCut("Worker");
  useFrameSheet({
    label: words.build,
    closesOutside: !view.folded || view.sending,
    close: view.onClose,
    build: (space) => buildScreen({ ...view, bane }, space),
  });
  return null;
};
