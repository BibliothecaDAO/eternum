import { loadingRows } from "@/three/ui/ui-kit";

import { smallWindow } from "../../windows/small-window";
import { useSmallWindow } from "../../windows/window-slot";
import { shopBanner } from "../shop-banner";

export const WaitingWindow = ({ title, line, onClose }: { title: string; line: string; onClose: () => void }) => {
  useSmallWindow(smallWindow({ banner: shopBanner(), title, close: onClose, body: () => [loadingRows(line, 2)] }));
  return null;
};
