import { windowKit } from "@/three/game-ui/window-kit";

import { words } from "@/ui/design-system/kit/words";

import { shopWindow } from "../shop-window";

interface RefusedWindowProps {
  title: string;
  line: string;
  again?: () => void;
  other?: { word: string; press: () => void };
  onClose: () => void;
}

export const RefusedWindow = ({ title, line, again, other, onClose }: RefusedWindowProps) => {
  return shopWindow({
    title,
    close: onClose,
    body: () => [
      windowKit().read(line, { align: "center", element: { tag: "p", attributes: { role: "alert" } } }),
      again && windowKit().button(words.wallet.tryAgain, again, { kind: "send", size: "large" }),
      other && windowKit().button(other.word, other.press, { tint: again ? "ink" : "gold", size: "large" }),
    ],
  });
};
