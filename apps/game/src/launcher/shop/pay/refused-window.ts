import { button, read } from "@/three/ui/ui-kit";
import { image, row } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../../windows/small-window";
import { useSmallWindow } from "../../windows/window-slot";

const SIGN = 58;

interface RefusedWindowProps {
  title: string;
  line: string;
  again?: () => void;
  other?: { word: string; press: () => void };
  onClose: () => void;
}

export const RefusedWindow = ({ title, line, again, other, onClose }: RefusedWindowProps) => {
  useSmallWindow(
    smallWindow({
      title,
      close: onClose,
      body: () => [
        row([image(iconUrl("warning"), SIGN)], { justify: "center" }),
        read(line, { align: "center", element: { tag: "p", attributes: { role: "alert" } } }),
        again && button(words.wallet.tryAgain, again, { kind: "primary", size: "large" }),
        other && button(other.word, other.press, { kind: again ? "secondary" : "primary", size: "large" }),
      ],
    }),
  );
  return null;
};
