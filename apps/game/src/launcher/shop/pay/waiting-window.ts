import { windowKit } from "@/three/game-ui/window-kit";

import { shopWindow } from "../shop-window";

export const WaitingWindow = ({ title, line, onClose }: { title: string; line: string; onClose: () => void }) => {
  return shopWindow({ title, close: onClose, body: () => [windowKit().loadingRows(line, 2)] });
};
