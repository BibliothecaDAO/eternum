import { Suspense } from "react";
import { useNavigate } from "react-router-dom";

import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { lazyComponent } from "@/utils/lazy-component";

const SettingsWindow = lazyComponent(() => import("./settings-window"), "SettingsWindow");

export const MatchSettingsWindow = ({ onClose }: { onClose: () => void }) => {
  const guide = HOW_TO_PLAY_BY_MODE[useGameModeConfig().id];
  const navigate = useNavigate();
  return (
    <Suspense fallback={null}>
      <SettingsWindow match={{ guide, leave: () => navigate("/") }} onClose={onClose} />
    </Suspense>
  );
};
