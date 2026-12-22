import { button, read } from "@/three/ui/ui-kit";
import { image, row } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { StandingPopup } from "@/ui/features/frontier/popups/standing-popup-screen";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

const MEDAL = 76;

export const PartnerWindow = ({ title, medal, lines, action, dismiss = words.notNow, close }: StandingPopup) => {
  useSmallWindow(
    smallWindow({
      title,
      close,
      body: () => [
        row([image(iconUrl(medal, 128), MEDAL)], { justify: "center" }),
        ...lines.map((line) => read(line.text)),
        action &&
          button(action.label, action.press, {
            kind: "primary",
            busy: action.busy,
            iconUrl: action.icon && iconUrl(action.icon),
          }),
        button(dismiss, close, { kind: "quiet" }),
      ],
    }),
  );
  return null;
};
