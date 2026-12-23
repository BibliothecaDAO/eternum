import type { HallVisitor } from "@/launcher/hall/use-hall-visitor";
import { button, loadingRows, read } from "@/three/ui/ui-kit";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

interface StrangerWindowProps {
  visitor: Exclude<HallVisitor, { state: "player" }>;
  onClose: () => void;
}

export const StrangerWindow = ({ visitor, onClose }: StrangerWindowProps) => {
  useSmallWindow(
    smallWindow({
      title: words.app.shop,
      close: onClose,
      body: () =>
        visitor.state === "loading"
          ? [loadingRows(words.homeStep.loading, 1)]
          : [
              visitor.line !== null && read(visitor.line),
              button(visitor.verb, visitor.signIn, { kind: "primary", size: "large", iconUrl: iconUrl("person") }),
            ],
    }),
  );
  return null;
};
