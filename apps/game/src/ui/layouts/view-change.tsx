import { useEffect, useState } from "react";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { useGameView } from "@/hooks/use-game-view";
import { kitOf } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import type { HudMode } from "@/tokens";
import { words } from "@/ui/design-system/kit/words";

export const CHANGE_FELT_MS = 500;

export const ViewChange = ({ mode }: { mode: HudMode }) => {
  const isChanging = useUIStore((state) => state.isLoadingScreenEnabled && !state.showBlankOverlay);
  return isChanging ? <ChangingView mode={mode} /> : null;
};

const ChangingView = ({ mode }: { mode: HudMode }) => (useIsFelt() ? <ChangeRing mode={mode} /> : null);

const useIsFelt = (): boolean => {
  const [isFelt, setIsFelt] = useState(false);
  useEffect(() => {
    const felt = setTimeout(() => setIsFelt(true), CHANGE_FELT_MS);
    return () => clearTimeout(felt);
  }, []);
  return isFelt;
};

const ABOVE_FOOT = { phone: 124, desktop: 184 };

const ChangeRing = ({ mode }: { mode: HudMode }) => {
  useGameView("notice", mode, (look, { width, height }) =>
    column([kitOf(look).loadingRows(words.changingView, "ring")], {
      width,
      height,
      pad: [0, 0, look.phone ? ABOVE_FOOT.phone : ABOVE_FOOT.desktop, 0],
      align: "center",
      justify: "end",
    }),
  );
  return null;
};
