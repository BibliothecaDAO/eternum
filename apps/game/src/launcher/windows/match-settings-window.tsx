import { useNavigate } from "react-router-dom";

import { useHowToPlay } from "@/ui/modules/leave-game-links";

import { SettingsWindow } from "./settings-window";

export const MatchSettingsWindow = ({ onClose }: { onClose: () => void }) => {
  const guide = useHowToPlay();
  const navigate = useNavigate();
  return <SettingsWindow match={{ guide, leave: () => navigate("/") }} onClose={onClose} />;
};
