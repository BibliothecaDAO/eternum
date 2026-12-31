import { loadingRows } from "@/three/ui/ui-kit";

import { shopWindow } from "../shop-window";

export const WaitingWindow = ({ title, line, onClose }: { title: string; line: string; onClose: () => void }) => {
  return shopWindow({ title, close: onClose, body: () => [loadingRows(line, 2)] });
};
