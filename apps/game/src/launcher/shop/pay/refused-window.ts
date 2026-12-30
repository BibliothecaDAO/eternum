import { button, read } from "@/three/ui/ui-kit";

import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../../windows/small-window";
import { useSmallWindow } from "../../windows/window-slot";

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
        read(line, { align: "center", element: { tag: "p", attributes: { role: "alert" } } }),
        again && button(words.wallet.tryAgain, again, { kind: "send", size: "large" }),
        other && button(other.word, other.press, { tint: again ? "ink" : "gold", size: "large" }),
      ],
    }),
  );
  return null;
};
