import { Suspense } from "react";
import { useNavigate } from "react-router-dom";

import { useHowToPlay } from "@/ui/modules/leave-game-links";
import { lazyComponent } from "@/utils/lazy-component";

const SettingsWindow = lazyComponent(() => import("./settings-window"), "SettingsWindow");

export const MatchSettingsWindow = ({
  leavesByTheMenu = false,
  onClose,
}: {
  leavesByTheMenu?: boolean;
  onClose: () => void;
}) => {
  const guide = useHowToPlay();
  const navigate = useNavigate();
  return (
    <Suspense fallback={null}>
      <SettingsWindow match={{ guide, leave: leavesByTheMenu ? undefined : () => navigate("/") }} onClose={onClose} />
    </Suspense>
  );
};
