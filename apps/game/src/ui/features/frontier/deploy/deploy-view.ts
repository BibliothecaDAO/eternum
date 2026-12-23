import { words } from "@/ui/design-system/kit/words";

import { useFrameSheet } from "../use-frame-sheet";
import { type DeployScreen, deployScreen } from "./deploy-screen";

export const DeployView = (view: DeployScreen) => {
  useFrameSheet({ label: words.deployWord, close: view.onClose, build: (space) => deployScreen(view, space) });
  return null;
};
