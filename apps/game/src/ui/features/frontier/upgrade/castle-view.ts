import { words } from "@/ui/design-system/kit/words";

import { useFrameSheet } from "../use-frame-sheet";
import { type CastleScreen, castleScreen } from "./castle-screen";

export const CastleView = (view: CastleScreen) => {
  useFrameSheet({ label: words.castle, close: view.onClose, build: (space) => castleScreen(view, space) });
  return null;
};
